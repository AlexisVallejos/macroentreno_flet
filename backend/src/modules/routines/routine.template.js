/**
 * Plan base "Forma": la rutina inicial que el atleta puede crear con un toque y después editar.
 * Las comidas son opciones de partida, no porciones máximas ni obligaciones: todo se ajusta
 * por hambre, saciedad, disponibilidad y actividad.
 *
 * Los ingredientes nombran alimentos de database/seeds/routine-foods.json por su `key`.
 * Las carnes, el arroz, los fideos y las papas se indican COCIDOS.
 * `range: [min, max]` = porción estimada (viandas que no se pueden pesar).
 */

export const SLOTS = ['desayuno', 'colacion', 'almuerzo', 'merienda', 'cena'];

export const SLOT_LABELS = {
  desayuno: 'Desayuno',
  colacion: 'Colación',
  almuerzo: 'Almuerzo',
  merienda: 'Merienda',
  cena: 'Cena',
};

/** En el diario la colación se guarda como snack (es la comida equivalente que ya existe). */
export const SLOT_TO_DIARY = { desayuno: 'desayuno', colacion: 'snack', almuerzo: 'almuerzo', merienda: 'merienda', cena: 'cena' };

export const DEFAULT_PROFILE = {
  age: 18,
  heightCm: 177,
  startWeightKg: 75.5,
  referenceWeightKg: 67,
  referenceNote: 'Peso de referencia sujeto a evaluación nutricional individual. Sin fecha ni déficit obligatorios.',
  goal: 'Reducir grasa corporal de forma progresiva, mantener el músculo y mejorar la condición física.',
  work: '08:00 a 17:00',
  transport: 'Bicicleta, unos 3 km por trayecto',
  training: 'Bicicleta en diciembre y gimnasio desde enero',
  lunch: 'Viandas de La Cocina de Alicia (no se pueden pesar)',
  timezone: 'America/Argentina/Buenos_Aires',
};

export const DEFAULT_SCHEDULE = [
  { key: 'despertar', time: '06:40', label: 'Despertar', kind: 'habit' },
  { key: 'desayuno', time: '07:00', label: 'Desayuno', kind: 'meal' },
  { key: 'lectura', time: '07:15', label: 'Lectura bíblica', kind: 'reading' },
  { key: 'trabajo', time: '08:00', end: '17:00', label: 'Trabajo', kind: 'habit' },
  { key: 'colacion', time: '10:30', label: 'Colación', kind: 'meal' },
  { key: 'almuerzo', time: '13:00', end: '14:00', label: 'Almuerzo', kind: 'meal' },
  { key: 'merienda', time: '16:30', label: 'Merienda', kind: 'meal' },
  { key: 'bici', time: '17:00', label: 'Bicicleta', kind: 'activity' },
  { key: 'cena', time: '20:30', label: 'Cena', kind: 'meal' },
  { key: 'dormir', time: '22:30', label: 'Prepararse para dormir', kind: 'habit' },
];

/** Progresión orientativa de bicicleta (1 = lunes … 7 = domingo). No es una carga obligatoria. */
export const DEFAULT_ACTIVITIES = [
  { dow: 1, label: 'Salida suave', kmMin: 6, kmMax: 6, intensity: 'suave', optional: false },
  { dow: 2, label: 'Salida moderada', kmMin: 8, kmMax: 8, intensity: 'moderada', optional: false },
  { dow: 3, label: 'Recuperación', kmMin: 3, kmMax: 6, intensity: 'recuperacion', optional: false },
  { dow: 4, label: 'Salida moderada', kmMin: 8, kmMax: 10, intensity: 'moderada', optional: false },
  { dow: 5, label: 'Salida suave', kmMin: 6, kmMax: 6, intensity: 'suave', optional: false },
  { dow: 6, label: 'Salida larga opcional', kmMin: 10, kmMax: 12, intensity: 'moderada', optional: true },
  { dow: 7, label: 'Descanso o paseo tranquilo', kmMin: 0, kmMax: 0, intensity: 'descanso', optional: true },
];

/**
 * Para quien lleva meses sin entrenar: las dos primeras semanas son 3-4 salidas suaves.
 * Se usa mientras settings.bikeStartGentle esté activo y la rutina tenga menos de GENTLE_WEEKS semanas.
 */
export const GENTLE_WEEKS = 2;
export const GENTLE_ACTIVITIES = [
  { dow: 1, label: 'Salida suave', kmMin: 4, kmMax: 6, intensity: 'suave', optional: false },
  { dow: 2, label: 'Descanso (solo traslado)', kmMin: 0, kmMax: 0, intensity: 'descanso', optional: true },
  { dow: 3, label: 'Salida suave', kmMin: 4, kmMax: 6, intensity: 'suave', optional: false },
  { dow: 4, label: 'Descanso (solo traslado)', kmMin: 0, kmMax: 0, intensity: 'descanso', optional: true },
  { dow: 5, label: 'Salida suave', kmMin: 4, kmMax: 6, intensity: 'suave', optional: false },
  { dow: 6, label: 'Salida suave opcional', kmMin: 6, kmMax: 8, intensity: 'suave', optional: true },
  { dow: 7, label: 'Descanso', kmMin: 0, kmMax: 0, intensity: 'descanso', optional: true },
];

const jw = (book, chapter) => `https://www.jw.org/es/biblioteca/biblia/biblia-estudio/libros/${book}/${chapter}/`;

export const DEFAULT_READINGS = [
  {
    dow: 1,
    ref: 'Lucas 10:38-42',
    url: jw('lucas', 10),
    reflection: 'Marta estaba ocupada con mil cosas y María eligió escuchar. Antes de arrancar la semana, ¿qué es lo más importante hoy?',
  },
  {
    dow: 2,
    ref: 'Proverbios 3:1-12',
    url: jw('proverbios', 3),
    reflection: 'Confiar en Jehová y no apoyarse solo en el propio entendimiento. Pensá en una decisión de hoy en la que puedas aplicarlo.',
  },
  {
    dow: 3,
    ref: 'Daniel 1',
    url: jw('daniel', 1),
    reflection: 'Daniel cuidó lo que comía sin dejar de lado sus principios, y le fue bien. La constancia en lo pequeño también cuenta.',
  },
  {
    dow: 4,
    ref: 'Mateo 6:25-34',
    url: jw('mateo', 6),
    reflection: 'No angustiarse por el mañana: cada día tiene lo suyo. Enfocate en las tareas de hoy sin cargarte las de toda la semana.',
  },
  {
    dow: 5,
    ref: 'Salmo 73',
    url: jw('salmos', 73),
    reflection: 'El salmista casi pierde el equilibrio comparándose con otros. Compararte con tu propio progreso es más justo y más sano.',
  },
  {
    dow: 6,
    ref: 'Proverbios 4',
    url: jw('proverbios', 4),
    reflection: 'Guardar el corazón y mirar derecho hacia adelante. ¿Qué hábito te ayuda a mantener el rumbo?',
  },
  {
    dow: 7,
    ref: 'Filipenses 4',
    url: jw('filipenses', 4),
    reflection: 'Llevar las inquietudes en oración y pensar en lo que es bueno. Un buen cierre para repasar la semana con gratitud.',
  },
];

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

export const DEFAULT_REMINDERS = [
  { key: 'desayuno', label: 'Desayuno', time: '07:00', days: EVERY_DAY, enabled: true },
  { key: 'lectura', label: 'Lectura bíblica', time: '07:15', days: EVERY_DAY, enabled: true },
  { key: 'almuerzo', label: 'Almuerzo', time: '13:30', days: EVERY_DAY, enabled: true },
  { key: 'merienda', label: 'Merienda', time: '16:30', days: EVERY_DAY, enabled: true },
  { key: 'cena', label: 'Cena', time: '20:30', days: EVERY_DAY, enabled: true },
  { key: 'revision', label: 'Revisión semanal', time: '19:00', days: [7], enabled: true },
];

export const DEFAULT_SETTINGS = {
  waterGoalMl: 2500,
  sleepGoalHours: 8,
  fiberGoal: 30,
  commuteKm: 3,
  workDays: [1, 2, 3, 4, 5],
  bikeStartGentle: true,
  strength: { from: '2027-01-01', days: [1, 3, 5] },
  notifications: true,
};

/* ------------------------------- Comidas del plan ------------------------------- */

const i = (food, grams, extra = {}) => ({ food, grams, ...extra });
const range = (food, min, max, extra = {}) => ({ food, grams: (min + max) / 2, range: [min, max], estimated: true, ...extra });
const fruit = (grams = 150) => i('manzana', grams, { name: 'Fruta (a elección)', estimated: true, note: 'Valores de manzana: cambiala por la fruta que comas para recalcular' });
const fruitRange = (min, max) => range('manzana', min, max, { name: 'Fruta (a elección)', note: 'Valores de manzana: cambiala por la fruta que comas para recalcular' });

const ALICIA = 'Vianda de La Cocina de Alicia: no se puede pesar. Registrala con una foto y elegí el tamaño de la porción; los valores son un rango estimado.';

// Componentes estimados de cada vianda (gramos cocidos).
const milanesa = (opt) => [
  range('pollo', 120, 160, { name: 'Milanesa de pollo: pechuga', option: opt }),
  range('panRallado', 20, 30, { name: 'Milanesa: pan rallado', option: opt }),
  range('aceite', 5, 15, { name: 'Aceite de cocción', option: opt }),
];

const breakfastEggs = (carb) => [
  i('huevo', 150, { name: '3 huevos' }),
  carb,
  i('pastaMani', 15),
];

/** day: 1 = lunes … 7 = domingo. */
export const DEFAULT_MEALS = [
  // ---------------------------------- Lunes ----------------------------------
  { day: 1, slot: 'desayuno', title: 'Huevos, tostadas de arroz y banana', items: [...breakfastEggs(i('tostadaArroz', 22.5, { name: '3 tostadas de arroz' })), i('banana', 120)] },
  { day: 1, slot: 'colacion', title: 'Yogur natural y manzana', items: [i('yogurNatural', 200), i('manzana', 150)] },
  {
    day: 1, slot: 'almuerzo', source: 'vianda', title: 'Vianda de Alicia', notes: ALICIA,
    options: [{ key: 'A', label: 'Pechuga con risotto' }, { key: 'B', label: 'Carne con papas' }],
    items: [
      range('pollo', 130, 180, { option: 'A' }),
      range('arroz', 200, 300, { name: 'Risotto: arroz cocido', option: 'A' }),
      range('aceite', 5, 15, { name: 'Aceite / manteca del risotto', option: 'A' }),
      range('carneMagra', 130, 180, { option: 'B' }),
      range('papa', 150, 250, { option: 'B' }),
      range('aceite', 5, 10, { name: 'Aceite de cocción', option: 'B' }),
    ],
  },
  { day: 1, slot: 'merienda', title: 'Yogur proteico y fruta', items: [i('yogurProteico', 200), fruitRange(120, 150)] },
  { day: 1, slot: 'cena', title: 'Pollo con papa y verduras', items: [i('pollo', 170), i('papa', 200), i('verduras', 200), i('aceite', 10)] },

  // ---------------------------------- Martes ----------------------------------
  { day: 2, slot: 'desayuno', title: 'Yogur proteico con avena, banana y huevos', items: [i('yogurProteico', 200), i('avena', 50), i('banana', 120), i('huevo', 100, { name: '2 huevos' })] },
  { day: 2, slot: 'colacion', title: 'Manzana y queso fresco', items: [i('manzana', 150), i('quesoFresco', 30)] },
  {
    day: 2, slot: 'almuerzo', source: 'vianda', title: 'Vianda de Alicia: milanesa de pollo con puré', notes: ALICIA,
    items: [...milanesa(null), range('pure', 200, 300)],
  },
  { day: 2, slot: 'merienda', title: 'Pan integral con queso y fruta', items: [i('panIntegral', 60), i('quesoFresco', 40), fruit()] },
  { day: 2, slot: 'cena', title: 'Carne magra con arroz y ensalada', items: [i('carneMagra', 170), i('arroz', 160), i('ensalada', 200), i('aceite', 10)] },

  // --------------------------------- Miércoles ---------------------------------
  { day: 3, slot: 'desayuno', title: 'Huevos, pan integral y manzana', items: [...breakfastEggs(i('panIntegral', 60)), i('manzana', 150)] },
  { day: 3, slot: 'colacion', title: 'Yogur natural', items: [i('yogurNatural', 200)] },
  {
    day: 3, slot: 'almuerzo', source: 'vianda', title: 'Vianda de Alicia', notes: ALICIA,
    options: [{ key: 'A', label: 'Albóndigas con puré' }, { key: 'B', label: 'Tortilla de papas con ensalada' }],
    items: [
      range('hamburguesa', 120, 160, { name: 'Albóndigas de carne', option: 'A' }),
      range('salsaTomate', 80, 120, { option: 'A' }),
      range('pure', 200, 300, { option: 'A' }),
      range('huevo', 100, 150, { name: 'Tortilla: huevo', option: 'B' }),
      range('papa', 150, 250, { name: 'Tortilla: papa', option: 'B' }),
      range('aceite', 10, 20, { name: 'Tortilla: aceite', option: 'B' }),
      range('ensalada', 100, 150, { option: 'B' }),
    ],
  },
  { day: 3, slot: 'merienda', title: 'Yogur proteico con avena y fruta', items: [i('yogurProteico', 200), i('avena', 30), fruit()] },
  { day: 3, slot: 'cena', title: 'Pescado con batata y verduras', items: [i('pescado', 170), i('batata', 220), i('verduras', 200), i('aceite', 10)] },

  // ---------------------------------- Jueves ----------------------------------
  { day: 4, slot: 'desayuno', title: 'Huevos, tostadas de arroz y manzana', items: [...breakfastEggs(i('tostadaArroz', 22.5, { name: '3 tostadas de arroz' })), i('manzana', 150)] },
  { day: 4, slot: 'colacion', title: 'Yogur y fruta', items: [i('yogurNatural', 200), fruit()] },
  {
    day: 4, slot: 'almuerzo', source: 'vianda', title: 'Vianda de Alicia: carne al horno con vegetales y papas', notes: ALICIA,
    items: [range('carneMagra', 130, 180), range('papaHorno', 150, 250), range('verduras', 100, 150), range('aceite', 5, 15, { name: 'Aceite de cocción' })],
  },
  { day: 4, slot: 'merienda', title: 'Sándwich de pan integral con queso y fruta', items: [i('panIntegral', 60), i('quesoFresco', 40), fruit()] },
  { day: 4, slot: 'cena', title: 'Pollo con fideos, salsa y verduras', items: [i('pollo', 170), i('fideos', 180), i('salsaTomate', 100), i('verduras', 150)] },

  // ---------------------------------- Viernes ----------------------------------
  { day: 5, slot: 'desayuno', title: 'Yogur proteico con avena, banana y huevos', items: [i('yogurProteico', 200), i('avena', 50), i('banana', 120), i('huevo', 100, { name: '2 huevos' })] },
  { day: 5, slot: 'colacion', title: 'Manzana y maní', items: [i('manzana', 150), i('mani', 25)] },
  {
    day: 5, slot: 'almuerzo', source: 'vianda', title: 'Vianda de Alicia', notes: ALICIA,
    options: [{ key: 'A', label: 'Matambre de pollo con papas' }, { key: 'B', label: 'Milanesa con ensalada' }],
    items: [
      range('muslo', 130, 180, { name: 'Matambre de pollo', option: 'A' }),
      range('papaHorno', 150, 250, { option: 'A' }),
      range('aceite', 5, 15, { name: 'Aceite de cocción', option: 'A' }),
      ...milanesa('B'),
      range('ensalada', 150, 200, { option: 'B' }),
    ],
  },
  { day: 5, slot: 'merienda', title: 'Yogur y fruta', items: [i('yogurNatural', 200), fruit()] },
  { day: 5, slot: 'cena', title: 'Carne magra con puré y verduras', items: [i('carneMagra', 170), i('pure', 200), i('verduras', 200), i('aceite', 10)] },

  // ---------------------------------- Sábado ----------------------------------
  { day: 6, slot: 'desayuno', title: 'Huevos, pan integral y fruta', items: [...breakfastEggs(i('panIntegral', 60)), fruit()] },
  { day: 6, slot: 'colacion', title: 'Yogur natural', items: [i('yogurNatural', 200)] },
  { day: 6, slot: 'almuerzo', title: 'Pollo con arroz y ensalada', items: [i('pollo', 170), i('arroz', 180), i('ensalada', 200), i('aceite', 10)] },
  { day: 6, slot: 'merienda', title: 'Yogur proteico con avena y fruta', items: [i('yogurProteico', 200), i('avena', 40), fruit()] },
  { day: 6, slot: 'cena', title: 'Hamburguesas caseras con papas al horno', items: [i('hamburguesa', 180), i('papaHorno', 200), i('ensalada', 200)] },

  // ---------------------------------- Domingo ----------------------------------
  { day: 7, slot: 'desayuno', title: 'Huevos, tostadas de arroz y banana', items: [...breakfastEggs(i('tostadaArroz', 22.5, { name: '3 tostadas de arroz' })), i('banana', 120)] },
  {
    day: 7, slot: 'colacion', title: 'Fruta y yogur, según el hambre', notes: 'Opcional: comé lo que pida el hambre (de nada hasta la porción completa).',
    items: [range('yogurNatural', 0, 200), fruitRange(0, 150)],
  },
  {
    day: 7, slot: 'almuerzo', source: 'vianda', title: 'Asado familiar',
    notes: 'Registrá los cortes y las porciones aproximadas. Acompañá con ensalada y papa o pan según prefieras.',
    items: [range('asado', 150, 300), range('ensalada', 150, 250), range('papa', 0, 200, { name: 'Papa o pan (opcional)' })],
  },
  { day: 7, slot: 'merienda', title: 'Yogur y fruta', items: [i('yogurNatural', 200), i('manzana', 150, { name: 'Fruta (150 g)', estimated: true, note: 'Valores de manzana: cambiala por la fruta que comas para recalcular' })] },
  { day: 7, slot: 'cena', title: 'Tortilla de 3 huevos con papa, verduras y queso', items: [i('huevo', 150, { name: 'Tortilla de 3 huevos', note: 'Si usás aceite para la sartén, sumalo' }), i('papa', 200), i('verduras', 150), i('quesoFresco', 40)] },
];
