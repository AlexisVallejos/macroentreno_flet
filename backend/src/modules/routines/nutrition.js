/**
 * Motor nutricional de la rutina.
 *
 * Cada ingrediente toma los valores del alimento del catálogo (por porción) y los escala a los
 * gramos indicados. Se suman ingredientes → comida → día. Reglas:
 *  - La fibra puede faltar en el alimento: queda como "dato no disponible" (null), nunca 0.
 *    Si algún ingrediente no la tiene, el total de fibra se marca como parcial.
 *  - Un ingrediente sin alimento del catálogo no aporta valores: se informa `available: false`.
 *  - Una porción con rango (grams_min/grams_max) da un mínimo y un máximo además del valor medio,
 *    y marca el resultado como estimación.
 *  - Un alimento cuya descripción empieza con "Estimación" también marca el resultado como estimación.
 */

export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

const round1 = (n) => Math.round(n * 10) / 10;
const roundValues = (v) => ({
  kcal: Math.round(v.kcal),
  protein: round1(v.protein),
  carbs: round1(v.carbs),
  fat: round1(v.fat),
  fiber: v.fiber === null ? null : round1(v.fiber),
});

const zero = () => ({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });

export const isEstimatedFood = (food) => /^estimaci[oó]n/i.test(String(food?.portion_description ?? '').replace(/^por 100 g · /, ''));

/** Valores de `food` para `grams` gramos. */
export function scale(food, grams) {
  const factor = Number(grams) / Number(food.portion_grams || 100);
  const known = food.fiber !== null && food.fiber !== undefined;
  return {
    kcal: Number(food.kcal) * factor,
    protein: Number(food.protein) * factor,
    carbs: Number(food.carbs) * factor,
    fat: Number(food.fat) * factor,
    fiber: known ? Number(food.fiber) * factor : null,
  };
}

/** Ingrediente con sus valores. `food` es la fila de `foods` (o undefined si se borró del catálogo). */
export function itemNutrition(item, food) {
  const hasRange = item.grams_min !== null && item.grams_min !== undefined && item.grams_max !== null && item.grams_max !== undefined;
  const base = {
    id: item.id,
    foodId: item.food_id,
    foodName: food?.name ?? null,
    name: item.name,
    grams: Number(item.grams),
    gramsMin: hasRange ? Number(item.grams_min) : null,
    gramsMax: hasRange ? Number(item.grams_max) : null,
    option: item.option_key ?? null,
    note: item.note ?? null,
    source: food?.portion_description ?? null,
    estimated: Boolean(item.estimated) || hasRange || isEstimatedFood(food),
  };
  if (!food) return { ...base, available: false, values: null, min: null, max: null };
  return {
    ...base,
    available: true,
    values: roundValues(scale(food, item.grams)),
    min: hasRange ? roundValues(scale(food, item.grams_min)) : null,
    max: hasRange ? roundValues(scale(food, item.grams_max)) : null,
  };
}

/** Suma de ingredientes (o comidas): valores, mínimo, máximo, si es estimación y si la fibra está completa. */
export function sumNutrition(parts) {
  const values = zero();
  const min = zero();
  const max = zero();
  let estimated = false;
  let fiberKnown = 0;
  let fiberTotal = 0;
  let unavailable = 0;
  let hasRange = false;

  for (const p of parts) {
    if (p.estimated) estimated = true;
    if (p.unavailable) unavailable += p.unavailable;
    if (p.available === false || !p.values) {
      if (p.available === false) unavailable += 1;
      continue;
    }
    const lo = p.min ?? p.values;
    const hi = p.max ?? p.values;
    if (p.min || p.max) hasRange = true;
    for (const k of ['kcal', 'protein', 'carbs', 'fat']) {
      values[k] += p.values[k];
      min[k] += lo[k];
      max[k] += hi[k];
    }
    // Las partes que ya son sumas traen su propio conteo de fibra.
    const known = p.fiberKnown ?? (p.values.fiber === null ? 0 : 1);
    const total = p.fiberTotal ?? 1;
    fiberKnown += known;
    fiberTotal += total;
    if (p.values.fiber !== null) {
      values.fiber += p.values.fiber;
      min.fiber += lo.fiber ?? 0;
      max.fiber += hi.fiber ?? 0;
    }
  }
  const anyFiber = fiberKnown > 0;
  if (!anyFiber) {
    values.fiber = null;
    min.fiber = null;
    max.fiber = null;
  }
  return {
    values: roundValues(values),
    min: hasRange ? roundValues(min) : null,
    max: hasRange ? roundValues(max) : null,
    estimated,
    fiberPartial: anyFiber && fiberKnown < fiberTotal,
    fiberKnown,
    fiberTotal,
    unavailable,
  };
}

/**
 * Comida con valores por ingrediente y totales. Si tiene alternativas, calcula cada una
 * (los ingredientes sin opción van en todas) y usa `option` o la primera como total de la comida.
 */
export function mealNutrition(meal, items, foodsById, { option } = {}) {
  const detailed = items.map((it) => itemNutrition(it, foodsById.get(it.food_id)));
  const options = Array.isArray(meal.options) && meal.options.length ? meal.options : null;
  const pick = (key) => detailed.filter((d) => !d.option || d.option === key);
  const optionTotals = options ? options.map((o) => ({ ...o, totals: sumNutrition(pick(o.key)) })) : null;
  const selected = options ? (options.find((o) => o.key === option) ?? options[0]).key : null;
  return {
    items: detailed,
    options: optionTotals,
    selectedOption: selected,
    totals: selected ? optionTotals.find((o) => o.key === selected).totals : sumNutrition(detailed),
  };
}

/** Lo consumido en el diario (copias tomadas al registrar). La fibra solo suma lo conocido. */
export function diaryTotals(rows) {
  const values = zero();
  let fiberKnown = 0;
  for (const r of rows) {
    for (const k of ['kcal', 'protein', 'carbs', 'fat']) values[k] += Number(r[k] || 0);
    if (r.fiber !== null && r.fiber !== undefined) {
      values.fiber += Number(r.fiber);
      fiberKnown += 1;
    }
  }
  if (!fiberKnown) values.fiber = null;
  return { values: roundValues(values), fiberPartial: fiberKnown > 0 && fiberKnown < rows.length, entries: rows.length };
}

/** Calorías que aporta cada macro (4/4/9) y su porcentaje del total, para el gráfico de distribución. */
export function macroSplit(values) {
  const p = values.protein * 4;
  const c = values.carbs * 4;
  const f = values.fat * 9;
  const total = p + c + f;
  const pct = (x) => (total > 0 ? Math.round((x / total) * 100) : 0);
  return { proteinKcal: Math.round(p), carbsKcal: Math.round(c), fatKcal: Math.round(f), protein: pct(p), carbs: pct(c), fat: pct(f) };
}
