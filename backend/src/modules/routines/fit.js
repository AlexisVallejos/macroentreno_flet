/**
 * Ajustar las porciones del plan a un objetivo de calorías, cuidando la proteína.
 *
 * Por día:
 *  - Las viandas (source = 'vianda') no se tocan: no se pueden pesar ni elegir el tamaño.
 *  - Cada ingrediente de las comidas caseras cae en un grupo según su alimento:
 *      · verdura (mucha fibra por caloría: verduras, ensalada, salsa de tomate): queda igual.
 *      · proteico (30 % o más de las kcal vienen de proteína, o carnes y quesos con 15 g o más
 *        cada 100 g: pollo, carne, asado, pescado, huevo, queso, yogur proteico): se recorta
 *        poco, como mucho hasta el 75 %.
 *      · energético (pan, arroz, fideos, papa, avena, aceite, maní): absorbe la
 *        mayor parte del recorte, hasta el 30 %.
 *      · liviano (menos de 70 kcal cada 100 g: fruta, yogur natural): se recorta al final,
 *        hasta el 50 %.
 *    El recorte va por etapas: energéticos hasta la mitad → proteicos hasta el 75 % →
 *    energéticos hasta el 30 % → livianos hasta la mitad. Se frena apenas se llega al objetivo.
 *  - Nunca se agranda una porción, y un día que ya está hasta un 10 % por encima del objetivo
 *    queda igual (así, volver a ajustar no sigue achicando).
 *  - Los gramos se redondean a 5 g (1 g para aceites y grasas) y las unidades ("2 huevos",
 *    "Tortilla de 3 huevos") a unidades enteras, actualizando el nombre.
 */
import { scale } from './nutrition.js';

const LIGHT_KCAL_PER_100G = 70;
const VEGETABLE_FIBER_PER_KCAL = 0.055;
const PROTEIN_SHARE = 0.3;
const DENSE_PROTEIN_G = 15;
const TOLERANCE = 0.1; // ±10 %: los valores del plan son estimaciones
const MIN = { energyFirst: 0.5, protein: 0.75, energy: 0.3, light: 0.5 };

/** 'vegetable' | 'protein' | 'energy' | 'light' | 'none' (sin alimento: no se toca). */
export function classify(food) {
  if (!food) return 'none';
  const per100 = scale(food, 100);
  if (per100.kcal <= 0) return 'vegetable';
  if (per100.fiber !== null && per100.fiber / per100.kcal >= VEGETABLE_FIBER_PER_KCAL) return 'vegetable';
  if ((per100.protein * 4) / per100.kcal >= PROTEIN_SHARE) return 'protein';
  // Carnes y quesos grasos (asado, queso fresco): mucha proteína aunque la grasa pese más.
  if (per100.protein >= DENSE_PROTEIN_G && per100.carbs < 5 && per100.kcal < 500) return 'protein';
  return per100.kcal < LIGHT_KCAL_PER_100G ? 'light' : 'energy';
}

const kcalOf = (food, grams) => (food ? scale(food, grams).kcal : 0);
const proteinOf = (food, grams) => (food ? scale(food, grams).protein : 0);

/** Ítems que cuentan para el total del día: sin opción o de la primera opción (la que se muestra). */
function countedItems(meal) {
  const first = Array.isArray(meal.options) && meal.options.length ? meal.options[0].key : null;
  return meal.items.filter((it) => !first || !it.option_key || it.option_key === first);
}

/**
 * Factores por grupo para que protein·p + energy·e + light·l quede en `available` (o lo más
 * cerca posible sin pasar los mínimos). `kcal` = { protein, energy, light }.
 */
export function factorsFor(available, kcal) {
  const f = { protein: 1, energy: 1, light: 1 };
  const total = () => kcal.protein * f.protein + kcal.energy * f.energy + kcal.light * f.light;
  const cut = (group, min) => {
    if (total() <= available || kcal[group] <= 0) return;
    const rest = total() - kcal[group] * f[group];
    f[group] = Math.min(f[group], Math.max(min, (available - rest) / kcal[group]));
  };
  cut('energy', MIN.energyFirst);
  cut('protein', MIN.protein);
  cut('energy', MIN.energy);
  cut('light', MIN.light);
  return f;
}

const isFat = (food) => food && scale(food, 100).kcal >= 700;
const roundGrams = (grams, food) => {
  if (isFat(food)) return Math.max(2, Math.round(grams));
  return Math.max(5, Math.round(grams / 5) * 5);
};

// "2 huevos", "Tortilla de 3 huevos", "3 tostadas de arroz" (no "150 g").
const COUNT = /(^|\s)(\d+)\s+(?!g\b|ml\b|kcal\b)([a-záéíóúñ]+)/i;

/** Escala un ingrediente; devuelve los cambios o null si queda igual. */
export function scaleItem(item, food, factor) {
  if (factor >= 0.999) return null;
  const grams = Number(item.grams);
  const count = COUNT.exec(item.name ?? '');
  let next;
  let name = item.name;
  if (count && Number(count[2]) > 0 && item.grams_min == null) {
    const n = Number(count[2]);
    const unit = grams / n;
    const units = Math.max(1, Math.round(n * factor));
    next = { grams: Math.round(units * unit * 10) / 10, grams_min: null, grams_max: null };
    const word = units === 1 ? count[3].replace(/es$|s$/, '') : count[3];
    name = item.name.replace(COUNT, `${count[1]}${units} ${word}`);
  } else if (item.grams_min != null && item.grams_max != null) {
    const min = roundGrams(Number(item.grams_min) * factor, food);
    const max = Math.max(min, roundGrams(Number(item.grams_max) * factor, food));
    next = { grams: (min + max) / 2, grams_min: min, grams_max: max };
  } else {
    next = { grams: roundGrams(grams * factor, food), grams_min: null, grams_max: null };
  }
  if (name) name = name.replace(/\((\d+) g\)/, () => `(${Math.round(next.grams)} g)`); // "Fruta (150 g)"
  if (next.grams === grams && name === item.name) return null;
  return { id: item.id, name, ...next };
}

/**
 * Calcula los cambios para un día. `meals`: [{ source, options, items: [{ id, name, grams,
 * grams_min, grams_max, option_key, food_id }] }]; `foods`: Map food_id → alimento.
 */
export function fitDay(meals, foods, targetKcal) {
  const sums = { fixed: 0, vegetable: 0, protein: 0, energy: 0, light: 0 };
  let proteinBefore = 0;
  for (const meal of meals) {
    for (const it of countedItems(meal)) {
      const food = foods.get(it.food_id);
      const kcal = kcalOf(food, it.grams);
      proteinBefore += proteinOf(food, it.grams);
      const group = meal.source === 'vianda' ? 'fixed' : classify(food);
      sums[group === 'none' ? 'fixed' : group] += kcal;
    }
  }
  const before = Object.values(sums).reduce((a, b) => a + b, 0);
  const tolerance = targetKcal * TOLERANCE;
  if (before <= targetKcal + tolerance) {
    const summary = { before: Math.round(before), after: Math.round(before), proteinBefore: Math.round(proteinBefore) };
    return { updates: [], summary: { ...summary, proteinAfter: summary.proteinBefore, fixedKcal: Math.round(sums.fixed), reached: true } };
  }
  const available = Math.max(0, targetKcal - sums.fixed - sums.vegetable);
  const factors = factorsFor(available, sums);

  const updates = [];
  for (const meal of meals) {
    if (meal.source === 'vianda') continue;
    for (const it of meal.items) {
      const food = foods.get(it.food_id);
      const change = scaleItem(it, food, factors[classify(food)] ?? 1);
      if (change) updates.push(change);
    }
  }

  // Totales con los gramos ya redondeados.
  const byId = new Map(updates.map((u) => [u.id, u]));
  let after = 0;
  let proteinAfter = 0;
  for (const meal of meals) {
    for (const it of countedItems(meal)) {
      const food = foods.get(it.food_id);
      const grams = byId.get(it.id)?.grams ?? it.grams;
      after += kcalOf(food, grams);
      proteinAfter += proteinOf(food, grams);
    }
  }
  return {
    updates,
    summary: {
      before: Math.round(before),
      after: Math.round(after),
      proteinBefore: Math.round(proteinBefore),
      proteinAfter: Math.round(proteinAfter),
      fixedKcal: Math.round(sums.fixed),
      reached: after <= targetKcal + tolerance,
    },
  };
}
