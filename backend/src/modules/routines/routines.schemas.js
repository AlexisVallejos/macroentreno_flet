import { z } from 'zod';
import { isoDate } from '../../utils/validation.js';
import { SLOTS } from './routine.template.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora esperada en formato HH:MM');
const dow = z.coerce.number().int().min(1).max(7);
const days = z.array(dow).max(7);
const text = (max) => z.string().trim().max(max);
const optionalNumber = (min, max) => z.coerce.number().min(min).max(max).nullable().optional();
const scale5 = z.coerce.number().int().min(1, 'De 1 a 5').max(5, 'De 1 a 5').nullable().optional();

export const userQuery = z.object({ userId: z.coerce.number().int().positive().optional() });
export const dayQuery = userQuery.extend({ date: isoDate });
export const weekQuery = userQuery.extend({ start: isoDate });
export const trackingQuery = userQuery.extend({ days: z.coerce.number().int().min(7).max(365).default(30), to: isoDate.optional() });
export const exportQuery = z.object({ from: isoDate, to: isoDate }).refine((v) => v.from <= v.to, { message: 'La fecha inicial debe ser anterior a la final', path: ['from'] });

export const createRoutineSchema = z.object({
  template: z.enum(['forma', 'vacia']).default('forma'),
  title: text(120).min(2).optional(),
  startDate: isoDate,
});

const profileSchema = z
  .object({
    age: optionalNumber(10, 100),
    heightCm: optionalNumber(100, 250),
    startWeightKg: optionalNumber(30, 300),
    referenceWeightKg: optionalNumber(30, 300),
    referenceNote: text(300).nullable().optional(),
    goal: text(300).nullable().optional(),
    work: text(80).nullable().optional(),
    transport: text(120).nullable().optional(),
    training: text(120).nullable().optional(),
    lunch: text(160).nullable().optional(),
    timezone: text(60).optional(),
  })
  .strict();

const scheduleItem = z.object({
  key: z.string().trim().regex(/^[a-z0-9_-]{2,30}$/, 'Clave inválida'),
  time,
  end: time.nullable().optional(),
  label: text(60).min(2),
  kind: z.enum(['meal', 'reading', 'activity', 'habit']),
});

const activityItem = z.object({
  dow,
  label: text(60).min(2),
  kmMin: z.coerce.number().min(0).max(300),
  kmMax: z.coerce.number().min(0).max(300),
  intensity: z.enum(['descanso', 'recuperacion', 'suave', 'moderada', 'intensa']),
  optional: z.boolean().default(false),
});

const readingItem = z.object({
  dow,
  ref: text(80).min(2),
  url: z.url('URL inválida').max(300).refine((u) => u.startsWith('https://'), 'El enlace debe empezar con https://'),
  reflection: text(400).default(''),
});

const reminderItem = z.object({
  key: z.string().trim().regex(/^[a-z0-9_-]{2,30}$/, 'Clave inválida'),
  label: text(60).min(2),
  time,
  days: days.min(1, 'Elegí al menos un día'),
  enabled: z.boolean(),
});

const settingsSchema = z
  .object({
    waterGoalMl: z.coerce.number().int().min(500).max(6000),
    sleepGoalHours: z.coerce.number().min(4).max(12),
    fiberGoal: z.coerce.number().int().min(5).max(80),
    commuteKm: z.coerce.number().min(0).max(100),
    workDays: days,
    bikeStartGentle: z.boolean(),
    strength: z.object({ from: isoDate, days }),
    notifications: z.boolean(),
  })
  .partial()
  .strict();

const specialDay = z.object({
  date: isoDate,
  label: text(60).min(2),
  note: text(300).nullable().optional(),
  skip: z.array(z.string().max(30)).max(20).default([]),
});

export const updateConfigSchema = z
  .object({
    title: text(120).min(2),
    startDate: isoDate,
    profile: profileSchema,
    schedule: z.array(scheduleItem).min(1).max(30),
    activities: z.array(activityItem).max(7),
    readings: z.array(readingItem).max(7),
    reminders: z.array(reminderItem).max(20),
    settings: settingsSchema,
    specialDays: z.array(specialDay).max(120),
  })
  .partial();

const mealItem = z
  .object({
    foodId: z.coerce.number().int().positive().nullable().optional(),
    name: text(150).min(2).optional(),
    grams: z.coerce.number().min(0).max(3000).optional(),
    gramsMin: z.coerce.number().min(0).max(3000).nullable().optional(),
    gramsMax: z.coerce.number().min(0).max(3000).nullable().optional(),
    option: z.string().trim().max(20).nullable().optional(),
    estimated: z.boolean().optional(),
    note: text(255).nullable().optional(),
  })
  .refine((v) => v.foodId || v.name, { message: 'Elegí un alimento o escribí un nombre', path: ['foodId'] })
  .refine((v) => (v.gramsMin ?? null) === null || (v.gramsMax ?? null) !== null, { message: 'Indicá el máximo del rango', path: ['gramsMax'] })
  .refine((v) => v.gramsMin == null || v.gramsMax == null || v.gramsMin <= v.gramsMax, { message: 'El mínimo no puede superar al máximo', path: ['gramsMin'] })
  .refine((v) => v.grams !== undefined || (v.gramsMin != null && v.gramsMax != null), { message: 'Indicá los gramos', path: ['grams'] });

const option = z.object({ key: z.string().trim().min(1).max(20), label: text(80).min(2) });

export const mealSchema = z.object({
  dayOfWeek: dow,
  slot: z.enum(SLOTS),
  title: text(150).min(2),
  source: z.enum(['casero', 'vianda']).default('casero'),
  notes: text(500).nullable().optional(),
  options: z.array(option).max(4).nullable().optional(),
  items: z.array(mealItem).max(30),
});

export const fitGoalSchema = z.object({ kcal: z.coerce.number().int().min(800).max(6000).optional() });

export const copyMealSchema = z.object({ days: days.min(1) });

export const logMealSchema = z.object({
  date: isoDate,
  option: z.string().trim().max(20).nullable().optional(),
  // Gramos reales de cada ingrediente; si no se mandan, se usan los del plan.
  items: z.array(z.object({ itemId: z.coerce.number().int().positive(), grams: z.coerce.number().min(0).max(3000) })).max(30).optional(),
  // Tamaño de las porciones estimadas (viandas): mínimo, medio o máximo del rango.
  portion: z.enum(['min', 'mid', 'max']).default('mid'),
  // Ya se cargó al diario con la foto (estimación de la IA): solo se marca como hecha.
  viaPhoto: z.boolean().default(false),
});

export const previewSchema = z.object({ items: z.array(mealItem).max(30) });

export const unlogMealSchema = z.object({ date: isoDate, slot: z.enum(SLOTS) });

export const checkSchema = z.object({
  date: isoDate,
  key: z.string().trim().regex(/^[a-z0-9_:-]{2,40}$/, 'Clave inválida'),
  done: z.boolean(),
});

export const rideSchema = z.object({
  date: isoDate,
  kind: z.enum(['salida', 'traslado']).default('salida'),
  km: z.coerce.number().positive('Los km deben ser mayores a 0').max(300),
  minutes: z.coerce.number().int().min(1).max(1440).nullable().optional(),
  rpe: z.coerce.number().int().min(1, 'De 1 a 10').max(10, 'De 1 a 10').nullable().optional(),
  recovery: scale5,
  notes: text(500).nullable().optional(),
});

export const habitsSchema = z.object({
  date: isoDate,
  waterMl: z.coerce.number().int().min(0).max(10000).nullable().optional(),
  sleepHours: z.coerce.number().min(0).max(24).nullable().optional(),
  energy: scale5,
  hunger: scale5,
  performance: scale5,
  notes: text(500).nullable().optional(),
});

export const measurementSchema = z
  .object({
    date: isoDate,
    weightKg: z.coerce.number().min(30).max(300).nullable().optional(),
    waistCm: z.coerce.number().min(40).max(250).nullable().optional(),
    notes: text(500).nullable().optional(),
  })
  .refine((v) => v.weightKg != null || v.waistCm != null, { message: 'Indicá el peso o la cintura', path: ['weightKg'] });

export const photoSchema = z.object({
  date: isoDate,
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  image: z.string().min(100, 'Imagen vacía').max(5_600_000, 'La foto es demasiado grande (máx. 4 MB)'),
  note: text(255).nullable().optional(),
});
