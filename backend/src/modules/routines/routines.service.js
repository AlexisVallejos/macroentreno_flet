import fs from 'node:fs/promises';
import { query, transaction } from '../../config/db.js';
import { addDays, dateRange } from '../../utils/dates.js';
import { badRequest, forbidden, notFound } from '../../utils/httpError.js';
import { MICRO_COLUMNS, scaleMicros } from '../nutrition/micros.js';
import { fitDay } from './fit.js';
import { diaryTotals, itemNutrition, macroSplit, mealNutrition, sumNutrition } from './nutrition.js';
import {
  DEFAULT_ACTIVITIES,
  DEFAULT_MEALS,
  DEFAULT_PROFILE,
  DEFAULT_READINGS,
  DEFAULT_REMINDERS,
  DEFAULT_SCHEDULE,
  DEFAULT_SETTINGS,
  GENTLE_ACTIVITIES,
  GENTLE_WEEKS,
  SLOT_LABELS,
  SLOT_TO_DIARY,
  SLOTS,
} from './routine.template.js';

const JSON_FIELDS = ['profile', 'schedule', 'activities', 'readings', 'reminders', 'settings', 'special_days'];
const DEFAULT_TIMES = { desayuno: '07:00', colacion: '10:30', almuerzo: '13:00', merienda: '16:30', cena: '20:30' };

const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const round1 = (n) => Math.round(Number(n) * 10) / 10;

/** 1 = lunes … 7 = domingo. */
export function isoDow(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 ? 7 : day;
}

export const mondayOf = (date) => addDays(date, 1 - isoDow(date));

const daysBetween = (a, b) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};

/* --------------------------------- Rutina --------------------------------- */

function toRoutine(row) {
  const r = { id: row.id, userId: row.user_id, title: row.title, startDate: row.start_date, createdAt: row.created_at, updatedAt: row.updated_at };
  for (const f of JSON_FIELDS) r[f === 'special_days' ? 'specialDays' : f] = parse(row[f]);
  r.settings = { ...DEFAULT_SETTINGS, ...r.settings };
  return r;
}

export async function getActiveRoutineRow(userId) {
  const [row] = await query('SELECT * FROM routines WHERE user_id = ? AND archived_at IS NULL ORDER BY id DESC LIMIT 1', [userId]);
  return row ?? null;
}

async function getOwnedRoutine(user, id) {
  const [row] = await query('SELECT * FROM routines WHERE id = ?', [id]);
  if (!row || row.archived_at) throw notFound('Rutina no encontrada');
  if (row.user_id !== user.id) throw forbidden('Solo podés modificar tu propia rutina');
  return row;
}

async function foodsMap(foodIds) {
  const ids = [...new Set(foodIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const rows = await query('SELECT * FROM foods WHERE id IN (?)', [ids]);
  return new Map(rows.map((f) => [f.id, f]));
}

async function loadMeals(routineId, { dow } = {}) {
  const meals = await query(
    `SELECT * FROM routine_meals WHERE routine_id = ? ${dow ? 'AND day_of_week = ?' : ''}
     ORDER BY day_of_week, FIELD(slot, ${SLOTS.map(() => '?').join(', ')})`,
    dow ? [routineId, dow, ...SLOTS] : [routineId, ...SLOTS],
  );
  if (!meals.length) return [];
  const items = await query('SELECT * FROM routine_meal_items WHERE meal_id IN (?) ORDER BY meal_id, position, id', [meals.map((m) => m.id)]);
  return meals.map((m) => ({ ...m, options: parse(m.options), items: items.filter((it) => it.meal_id === m.id) }));
}

function toMeal(meal, foods, { option } = {}) {
  const n = mealNutrition(meal, meal.items, foods, { option });
  return {
    id: meal.id,
    dayOfWeek: meal.day_of_week,
    slot: meal.slot,
    slotLabel: SLOT_LABELS[meal.slot],
    title: meal.title,
    source: meal.source,
    notes: meal.notes,
    ...n,
  };
}

/** Rutina activa completa: configuración + plan semanal con valores por ingrediente, comida y día. */
export async function getCurrent(userId) {
  const row = await getActiveRoutineRow(userId);
  if (!row) return null;
  const routine = toRoutine(row);
  const meals = await loadMeals(row.id);
  const foods = await foodsMap(meals.flatMap((m) => m.items.map((it) => it.food_id)));
  const all = meals.map((m) => toMeal(m, foods));
  routine.week = [1, 2, 3, 4, 5, 6, 7].map((day) => {
    const dayMeals = all.filter((m) => m.dayOfWeek === day);
    return { dayOfWeek: day, meals: dayMeals, totals: sumNutrition(dayMeals.map((m) => m.totals)) };
  });
  return routine;
}

/**
 * Ajusta las porciones del plan semanal a un objetivo de calorías (por defecto, el del perfil).
 * Las viandas quedan igual; ver fit.js. Devuelve el resumen por día y la rutina actualizada.
 */
export async function fitToGoal(user, routineId, { kcal } = {}) {
  await getOwnedRoutine(user, routineId);
  const target = kcal ?? (await userGoals(user.id, null)).kcal;
  if (!target) throw badRequest('Primero cargá tu objetivo de calorías');
  const meals = await loadMeals(routineId);
  const foods = await foodsMap(meals.flatMap((m) => m.items.map((it) => it.food_id)));
  const days = [];
  const updates = [];
  for (let day = 1; day <= 7; day++) {
    const dayMeals = meals.filter((m) => m.day_of_week === day);
    if (!dayMeals.length) continue;
    const fit = fitDay(dayMeals, foods, target);
    updates.push(...fit.updates);
    days.push({ dayOfWeek: day, ...fit.summary });
  }
  if (updates.length) {
    await transaction(async (conn) => {
      for (const u of updates) {
        await conn.query('UPDATE routine_meal_items SET name = ?, grams = ?, grams_min = ?, grams_max = ? WHERE id = ?', [
          u.name,
          u.grams,
          u.grams_min,
          u.grams_max,
          u.id,
        ]);
      }
    });
  }
  return { target, changed: updates.length, days, routine: await getCurrent(user.id) };
}

/** Crea la rutina (archiva la anterior: sus registros siguen en el historial). */
export async function createRoutine(user, { template, title, startDate }) {
  const routineFoods = JSON.parse(await fs.readFile(new URL('../../../database/seeds/routine-foods.json', import.meta.url), 'utf8'));
  return transaction(async (conn) => {
    await conn.query('UPDATE routines SET archived_at = NOW() WHERE user_id = ? AND archived_at IS NULL', [user.id]);
    const forma = template === 'forma';
    const [res] = await conn.query(
      `INSERT INTO routines (user_id, title, start_date, profile, schedule, activities, readings, reminders, settings, special_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        title || (forma ? 'Plan semanal Forma' : 'Mi rutina'),
        startDate,
        JSON.stringify(forma ? DEFAULT_PROFILE : {}),
        JSON.stringify(DEFAULT_SCHEDULE),
        JSON.stringify(forma ? DEFAULT_ACTIVITIES : []),
        JSON.stringify(forma ? DEFAULT_READINGS : []),
        JSON.stringify(DEFAULT_REMINDERS),
        JSON.stringify(DEFAULT_SETTINGS),
        JSON.stringify([]),
      ],
    );
    const routineId = res.insertId;
    if (forma) {
      const names = routineFoods.map((f) => f.name);
      const [rows] = await conn.query('SELECT id, name FROM foods WHERE owner_id IS NULL AND name IN (?)', [names]);
      const idByName = new Map(rows.map((r) => [r.name, r.id]));
      const foodByKey = new Map(routineFoods.map((f) => [f.key, { ...f, id: idByName.get(f.name) ?? null }]));
      for (const meal of DEFAULT_MEALS) {
        await insertMeal(conn, routineId, {
          dayOfWeek: meal.day,
          slot: meal.slot,
          title: meal.title,
          source: meal.source ?? 'casero',
          notes: meal.notes ?? null,
          options: meal.options ?? null,
          items: meal.items.map((it) => {
            const food = foodByKey.get(it.food);
            return {
              foodId: food?.id ?? null,
              name: it.name ?? food?.name ?? it.food,
              grams: it.grams,
              gramsMin: it.range?.[0] ?? null,
              gramsMax: it.range?.[1] ?? null,
              option: it.option ?? null,
              estimated: Boolean(it.estimated),
              note: it.note ?? null,
            };
          }),
        });
      }
    }
    return routineId;
  }).then(() => getCurrent(user.id));
}

export async function updateConfig(user, id, data) {
  await getOwnedRoutine(user, id);
  const sets = [];
  const values = [];
  if (data.title !== undefined) {
    sets.push('title = ?');
    values.push(data.title);
  }
  if (data.startDate !== undefined) {
    sets.push('start_date = ?');
    values.push(data.startDate);
  }
  const map = { profile: 'profile', schedule: 'schedule', activities: 'activities', readings: 'readings', reminders: 'reminders', settings: 'settings', specialDays: 'special_days' };
  for (const [key, column] of Object.entries(map)) {
    if (data[key] === undefined) continue;
    let value = data[key];
    if (key === 'settings' || key === 'profile') {
      const [row] = await query(`SELECT ${column} FROM routines WHERE id = ?`, [id]);
      value = { ...parse(row[column]), ...value }; // cambios parciales sobre lo guardado
    }
    if (key === 'specialDays') value = [...value].sort((a, b) => a.date.localeCompare(b.date));
    sets.push(`${column} = ?`);
    values.push(JSON.stringify(value));
  }
  if (sets.length) await query(`UPDATE routines SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  return getCurrent(user.id);
}

/* --------------------------------- Comidas --------------------------------- */

async function insertMeal(conn, routineId, meal) {
  const [res] = await conn.query(
    'INSERT INTO routine_meals (routine_id, day_of_week, slot, title, source, notes, options) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [routineId, meal.dayOfWeek, meal.slot, meal.title, meal.source, meal.notes ?? null, meal.options?.length ? JSON.stringify(meal.options) : null],
  );
  await insertItems(conn, res.insertId, meal.items);
  return res.insertId;
}

async function insertItems(conn, mealId, items) {
  if (!items.length) return;
  const foodIds = items.map((it) => it.foodId).filter(Boolean);
  let names = new Map();
  if (foodIds.length) {
    const [rows] = await conn.query('SELECT id, name FROM foods WHERE id IN (?)', [foodIds]);
    names = new Map(rows.map((r) => [r.id, r.name]));
  }
  await conn.query(
    'INSERT INTO routine_meal_items (meal_id, food_id, name, grams, grams_min, grams_max, option_key, estimated, note, position) VALUES ?',
    [
      items.map((it, index) => {
        const ranged = it.gramsMin != null && it.gramsMax != null;
        const grams = it.grams ?? (ranged ? (it.gramsMin + it.gramsMax) / 2 : 0);
        return [
          mealId,
          it.foodId && names.has(it.foodId) ? it.foodId : null,
          it.name || names.get(it.foodId) || 'Ingrediente',
          grams,
          ranged ? it.gramsMin : null,
          ranged ? it.gramsMax : null,
          it.option || null,
          it.estimated || ranged ? 1 : 0,
          it.note ?? null,
          index + 1,
        ];
      }),
    ],
  );
}

async function assertFoodsVisible(user, items) {
  const ids = [...new Set(items.map((it) => it.foodId).filter(Boolean))];
  if (!ids.length) return;
  const rows = await query('SELECT id, owner_id FROM foods WHERE id IN (?)', [ids]);
  for (const id of ids) {
    const food = rows.find((r) => r.id === id);
    if (!food || (food.owner_id !== null && food.owner_id !== user.id)) throw badRequest(`El alimento ${id} no existe en tu catálogo`);
  }
}

function validateOptions(data) {
  const keys = new Set((data.options ?? []).map((o) => o.key));
  for (const it of data.items) {
    if (it.option && !keys.has(it.option)) throw badRequest(`La alternativa "${it.option}" no existe en esta comida`);
  }
}

async function getOwnedMeal(user, mealId) {
  const [meal] = await query(
    'SELECT m.*, r.user_id, r.archived_at FROM routine_meals m JOIN routines r ON r.id = m.routine_id WHERE m.id = ?',
    [mealId],
  );
  if (!meal || meal.archived_at) throw notFound('Comida no encontrada');
  if (meal.user_id !== user.id) throw forbidden('Solo podés modificar tu propia rutina');
  return meal;
}

/** Crea o reemplaza la comida de ese día y momento. El historial ya registrado no cambia. */
export async function saveMeal(user, routineId, data) {
  await getOwnedRoutine(user, routineId);
  await assertFoodsVisible(user, data.items);
  validateOptions(data);
  await transaction(async (conn) => {
    await conn.query('DELETE FROM routine_meals WHERE routine_id = ? AND day_of_week = ? AND slot = ?', [routineId, data.dayOfWeek, data.slot]);
    await insertMeal(conn, routineId, data);
  });
  return getCurrent(user.id);
}

export async function updateMeal(user, mealId, data) {
  const meal = await getOwnedMeal(user, mealId);
  await assertFoodsVisible(user, data.items);
  validateOptions(data);
  await transaction(async (conn) => {
    if (data.dayOfWeek !== meal.day_of_week || data.slot !== meal.slot) {
      // Mover a otro día/momento reemplaza la comida que hubiera ahí.
      await conn.query('DELETE FROM routine_meals WHERE routine_id = ? AND day_of_week = ? AND slot = ? AND id <> ?', [meal.routine_id, data.dayOfWeek, data.slot, mealId]);
    }
    await conn.query('UPDATE routine_meals SET day_of_week = ?, slot = ?, title = ?, source = ?, notes = ?, options = ? WHERE id = ?', [
      data.dayOfWeek,
      data.slot,
      data.title,
      data.source,
      data.notes ?? null,
      data.options?.length ? JSON.stringify(data.options) : null,
      mealId,
    ]);
    await conn.query('DELETE FROM routine_meal_items WHERE meal_id = ?', [mealId]);
    await insertItems(conn, mealId, data.items);
  });
  return getCurrent(user.id);
}

export async function deleteMeal(user, mealId) {
  await getOwnedMeal(user, mealId);
  await query('DELETE FROM routine_meals WHERE id = ?', [mealId]);
}

/** Copia una comida a otros días (reemplaza lo que hubiera en ese momento del día). */
export async function copyMeal(user, mealId, targetDays) {
  const meal = await getOwnedMeal(user, mealId);
  const [full] = await loadMeals(meal.routine_id, { dow: meal.day_of_week }).then((ms) => ms.filter((m) => m.id === meal.id));
  await transaction(async (conn) => {
    for (const day of targetDays.filter((d) => d !== meal.day_of_week)) {
      await conn.query('DELETE FROM routine_meals WHERE routine_id = ? AND day_of_week = ? AND slot = ?', [meal.routine_id, day, meal.slot]);
      await insertMeal(conn, meal.routine_id, {
        dayOfWeek: day,
        slot: meal.slot,
        title: meal.title,
        source: meal.source,
        notes: meal.notes,
        options: full.options,
        items: full.items.map((it) => ({
          foodId: it.food_id,
          name: it.name,
          grams: Number(it.grams),
          gramsMin: it.grams_min === null ? null : Number(it.grams_min),
          gramsMax: it.grams_max === null ? null : Number(it.grams_max),
          option: it.option_key,
          estimated: Boolean(it.estimated),
          note: it.note,
        })),
      });
    }
  });
  return getCurrent(user.id);
}

/** Calcula ingredientes sin guardarlos: lo usa el editor para mostrar los valores mientras se escribe. */
export async function previewItems(user, items) {
  await assertFoodsVisible(user, items);
  const foods = await foodsMap(items.map((it) => it.foodId));
  const rows = items.map((it, index) => {
    const ranged = it.gramsMin != null && it.gramsMax != null;
    return {
      id: index,
      food_id: it.foodId ?? null,
      name: it.name || foods.get(it.foodId)?.name || 'Ingrediente',
      grams: it.grams ?? (ranged ? (it.gramsMin + it.gramsMax) / 2 : 0),
      grams_min: ranged ? it.gramsMin : null,
      grams_max: ranged ? it.gramsMax : null,
      option_key: it.option ?? null,
      estimated: it.estimated ? 1 : 0,
      note: it.note ?? null,
    };
  });
  const detailed = rows.map((r) => itemNutrition(r, foods.get(r.food_id)));
  return { items: detailed, totals: sumNutrition(detailed) };
}

/* ------------------------------ Registro de comidas ------------------------------ */

/**
 * Marca la comida como hecha: copia cada ingrediente al diario con sus gramos reales (o los del
 * plan / el tamaño de porción elegido) y guarda la tilde con el detalle. Si ya estaba registrada,
 * reemplaza lo anterior.
 */
export async function logMeal(user, mealId, { date, option, items: given, portion, viaPhoto }) {
  const meal = await getOwnedMeal(user, mealId);
  if (viaPhoto) {
    const key = `meal:${meal.slot}`;
    return transaction(async (conn) => {
      await removeLoggedMeal(conn, user.id, date, key);
      const data = { mealId: meal.id, title: meal.title, viaPhoto: true, entryIds: [], items: [], totals: null, skipped: [] };
      await conn.query('INSERT INTO routine_checks (user_id, check_date, ref_key, data) VALUES (?, ?, ?, ?)', [user.id, date, key, JSON.stringify(data)]);
      return data;
    });
  }
  const [full] = (await loadMeals(meal.routine_id, { dow: meal.day_of_week })).filter((m) => m.id === meal.id);
  const options = full.options ?? [];
  const selected = options.length ? (options.find((o) => o.key === option) ?? options[0]).key : null;
  const foods = await foodsMap(full.items.map((it) => it.food_id));
  const gramsById = new Map((given ?? []).map((g) => [g.itemId, g.grams]));

  const chosen = full.items.filter((it) => !it.option_key || it.option_key === selected);
  const entries = [];
  const skipped = [];
  for (const it of chosen) {
    const ranged = it.grams_min !== null && it.grams_max !== null;
    let grams = Number(it.grams);
    if (ranged && portion === 'min') grams = Number(it.grams_min);
    if (ranged && portion === 'max') grams = Number(it.grams_max);
    if (gramsById.has(it.id)) grams = gramsById.get(it.id);
    if (!(grams > 0)) continue; // porción opcional que no se comió
    const food = foods.get(it.food_id);
    if (!food) {
      skipped.push(it.name); // sin datos nutricionales: no se inventan valores
      continue;
    }
    const estimated = Boolean(it.estimated) || ranged;
    entries.push({ item: it, food, grams, estimated });
  }
  if (!entries.length) throw badRequest('No hay ingredientes con datos para registrar');

  const diaryMeal = SLOT_TO_DIARY[meal.slot];
  const key = `meal:${meal.slot}`;
  const optionLabel = options.find((o) => o.key === selected)?.label ?? null;
  const result = await transaction(async (conn) => {
    await removeLoggedMeal(conn, user.id, date, key);
    const ids = [];
    const snapshot = [];
    for (const { item, food, grams, estimated } of entries) {
      const factor = grams / Number(food.portion_grams || 100);
      const values = {
        kcal: round1(food.kcal * factor),
        protein: round1(food.protein * factor),
        carbs: round1(food.carbs * factor),
        fat: round1(food.fat * factor),
        ...scaleMicros(food, factor),
      };
      const name = `${item.name}${estimated ? ' (estimación)' : ''}`.slice(0, 150);
      const columns = ['kcal', 'protein', 'carbs', 'fat', ...MICRO_COLUMNS];
      const [res] = await conn.query(
        `INSERT INTO diary_entries (user_id, food_id, entry_date, meal, name, grams, ${columns.join(', ')})
         VALUES (?, ?, ?, ?, ?, ?, ${columns.map(() => '?').join(', ')})`,
        [user.id, food.id, date, diaryMeal, name, grams, ...columns.map((c) => values[c])],
      );
      ids.push(res.insertId);
      snapshot.push({ name: item.name, grams, kcal: values.kcal, protein: values.protein, carbs: values.carbs, fat: values.fat, fiber: values.fiber, estimated });
    }
    const totals = diaryTotals(snapshot).values;
    const data = { mealId: meal.id, title: optionLabel ? `${meal.title} · ${optionLabel}` : meal.title, option: selected, portion, entryIds: ids, items: snapshot, totals, skipped };
    await conn.query('INSERT INTO routine_checks (user_id, check_date, ref_key, data) VALUES (?, ?, ?, ?)', [user.id, date, key, JSON.stringify(data)]);
    return data;
  });
  return result;
}

/** Borra la tilde y los registros del diario que había creado (si el usuario no los borró ya). */
async function removeLoggedMeal(conn, userId, date, key) {
  const [[check]] = await conn.query('SELECT * FROM routine_checks WHERE user_id = ? AND check_date = ? AND ref_key = ?', [userId, date, key]);
  if (!check) return false;
  const ids = parse(check.data)?.entryIds ?? [];
  if (ids.length) await conn.query('DELETE FROM diary_entries WHERE user_id = ? AND id IN (?)', [userId, ids]);
  await conn.query('DELETE FROM routine_checks WHERE id = ?', [check.id]);
  return true;
}

export async function unlogMeal(user, { date, slot }) {
  const removed = await transaction((conn) => removeLoggedMeal(conn, user.id, date, `meal:${slot}`));
  if (!removed) throw notFound('Esa comida no estaba registrada');
}

/** Tildes simples: lectura, hábitos del horario (despertar, trabajo, dormir) o la salida en bici. */
export async function setCheck(user, { date, key, done }) {
  if (key.startsWith('meal:')) throw badRequest('Las comidas se registran con sus gramos');
  if (done) {
    await query('INSERT INTO routine_checks (user_id, check_date, ref_key) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE ref_key = ref_key', [user.id, date, key]);
  } else {
    await query('DELETE FROM routine_checks WHERE user_id = ? AND check_date = ? AND ref_key = ?', [user.id, date, key]);
  }
  return { date, key, done };
}

/* ---------------------------------- El día ---------------------------------- */

function activityFor(routine, date) {
  const dow = isoDow(date);
  const week = Math.floor(daysBetween(routine.startDate, date) / 7) + 1;
  const gentle = routine.settings.bikeStartGentle && week >= 1 && week <= GENTLE_WEEKS;
  const plan = (gentle ? GENTLE_ACTIVITIES : routine.activities).find((a) => a.dow === dow) ?? null;
  return { plan, phase: gentle ? 'inicio' : 'progresion', week: Math.max(week, 0) };
}

const toRide = (r) => ({ id: r.id, date: r.ride_date, kind: r.kind, km: Number(r.km), minutes: r.minutes, rpe: r.rpe, recovery: r.recovery, notes: r.notes });
const toHabits = (h, date) => ({
  date,
  waterMl: h?.water_ml ?? null,
  sleepHours: h?.sleep_hours ?? null,
  energy: h?.energy ?? null,
  hunger: h?.hunger ?? null,
  performance: h?.performance ?? null,
  notes: h?.notes ?? null,
});

async function userGoals(userId, routine) {
  const [g] = await query('SELECT kcal_goal AS kcal, protein_goal AS protein, carbs_goal AS carbs, fat_goal AS fat FROM users WHERE id = ?', [userId]);
  return { ...g, fiber: routine?.settings.fiberGoal ?? DEFAULT_SETTINGS.fiberGoal };
}

/**
 * Todo lo del día en una sola respuesta: horario con lo hecho, comidas con sus valores,
 * lo consumido según el diario, actividad, lectura, fuerza, hábitos y la semana.
 */
export async function getDay(userId, date) {
  const row = await getActiveRoutineRow(userId);
  const [diaryRows, checks, rides, [habitsRow], workouts] = await Promise.all([
    query('SELECT * FROM diary_entries WHERE user_id = ? AND entry_date = ?', [userId, date]),
    query('SELECT ref_key, data, created_at FROM routine_checks WHERE user_id = ? AND check_date = ?', [userId, date]),
    query('SELECT * FROM bike_rides WHERE user_id = ? AND ride_date = ? ORDER BY id', [userId, date]),
    query('SELECT * FROM daily_habits WHERE user_id = ? AND habit_date = ?', [userId, date]),
    query("SELECT id, title, status FROM workouts WHERE user_id = ? AND workout_date = ? ORDER BY id", [userId, date]),
  ]);
  const consumed = diaryTotals(diaryRows);
  const routine = row ? toRoutine(row) : null;
  const goals = await userGoals(userId, routine);
  const base = {
    date,
    dayOfWeek: isoDow(date),
    routine: routine ? { id: routine.id, title: routine.title, startDate: routine.startDate, settings: routine.settings, profile: routine.profile, reminders: routine.reminders } : null,
    consumed: { ...consumed, split: macroSplit(consumed.values) },
    goals,
    rides: rides.map(toRide),
    km: round1(rides.reduce((a, r) => a + Number(r.km), 0)),
    habits: toHabits(habitsRow, date),
    workouts: workouts.map((w) => ({ id: w.id, title: w.title, status: w.status })),
  };
  if (!routine) return base;

  const checkMap = new Map(checks.map((c) => [c.ref_key, { ...c, data: parse(c.data) }]));
  const dow = isoDow(date);
  const special = routine.specialDays.find((d) => d.date === date) ?? null;
  const skip = new Set(special?.skip ?? []);
  if (!routine.settings.workDays.includes(dow)) skip.add('trabajo');

  const meals = await loadMeals(routine.id, { dow });
  const foods = await foodsMap(meals.flatMap((m) => m.items.map((it) => it.food_id)));
  const mealViews = meals.map((m) => {
    const check = checkMap.get(`meal:${m.slot}`);
    const view = toMeal(m, foods, { option: check?.data?.option });
    return { ...view, done: Boolean(check), log: check?.data ?? null, skipped: skip.has(m.slot) };
  });

  const activity = activityFor(routine, date);
  const reading = routine.readings.find((r) => r.dow === dow) ?? null;
  const strength = routine.settings.strength;
  const strengthDay = Boolean(strength?.from && date >= strength.from && strength.days?.includes(dow));
  const commute = routine.settings.workDays.includes(dow) && !skip.has('trabajo') ? round1(routine.settings.commuteKm * 2) : 0;

  // Horario del día: cada entrada con su estado. Las comidas sin horario propio van a su hora por defecto.
  const schedule = [...routine.schedule];
  for (const m of mealViews) if (!schedule.some((s) => s.key === m.slot)) schedule.push({ key: m.slot, time: DEFAULT_TIMES[m.slot], label: m.slotLabel, kind: 'meal' });
  if (strengthDay && !schedule.some((s) => s.key === 'fuerza')) schedule.push({ key: 'fuerza', time: '17:30', label: 'Fuerza (gimnasio)', kind: 'activity' });
  schedule.sort((a, b) => a.time.localeCompare(b.time));

  const timeline = schedule
    .filter((s) => !skip.has(s.key))
    .map((s) => {
      const entry = { key: s.key, time: s.time, end: s.end ?? null, label: s.label, kind: s.kind };
      if (s.kind === 'meal') {
        const meal = mealViews.find((m) => m.slot === s.key);
        return { ...entry, mealId: meal?.id ?? null, title: meal?.title ?? null, done: Boolean(meal?.done), planned: Boolean(meal) };
      }
      if (s.key === 'lectura' || s.kind === 'reading') return { ...entry, title: reading?.ref ?? null, done: checkMap.has('lectura'), planned: Boolean(reading) };
      if (s.key === 'bici') {
        const rest = !activity.plan || activity.plan.intensity === 'descanso';
        return { ...entry, title: activity.plan?.label ?? null, done: checkMap.has('bici') || rides.some((r) => r.kind === 'salida'), planned: !rest, optional: Boolean(activity.plan?.optional) };
      }
      if (s.key === 'fuerza') return { ...entry, done: workouts.some((w) => w.status === 'completed'), planned: strengthDay };
      return { ...entry, done: checkMap.has(s.key), planned: true };
    });

  const active = mealViews.filter((m) => !m.skipped);
  return {
    ...base,
    special,
    timeline,
    meals: mealViews,
    planned: sumNutrition(active.map((m) => m.totals)),
    mealsDone: active.filter((m) => m.done).length,
    mealsTotal: active.length,
    activity: { ...activity, commuteKm: commute, rides: base.rides, km: base.km, done: timeline.find((t) => t.key === 'bici')?.done ?? false },
    reading: reading ? { ...reading, done: checkMap.has('lectura') } : null,
    strength: strengthDay ? { planned: true, done: workouts.some((w) => w.status === 'completed'), workouts: base.workouts } : null,
    week: await getWeek(userId, mondayOf(date), { routineRow: row }),
  };
}

/** Resumen de los 7 días desde `start` (lunes): comidas hechas, km, lectura, agua, sueño y calorías. */
export async function getWeek(userId, start, { routineRow } = {}) {
  const end = addDays(start, 6);
  const row = routineRow === undefined ? await getActiveRoutineRow(userId) : routineRow;
  const routine = row ? toRoutine(row) : null;
  const [checks, rides, habits, diary, workouts, mealsPerDay] = await Promise.all([
    query('SELECT check_date, ref_key FROM routine_checks WHERE user_id = ? AND check_date BETWEEN ? AND ?', [userId, start, end]),
    query('SELECT ride_date, km FROM bike_rides WHERE user_id = ? AND ride_date BETWEEN ? AND ?', [userId, start, end]),
    query('SELECT * FROM daily_habits WHERE user_id = ? AND habit_date BETWEEN ? AND ?', [userId, start, end]),
    query('SELECT entry_date, SUM(kcal) AS kcal FROM diary_entries WHERE user_id = ? AND entry_date BETWEEN ? AND ? GROUP BY entry_date', [userId, start, end]),
    query("SELECT workout_date, COUNT(*) AS n FROM workouts WHERE user_id = ? AND status = 'completed' AND workout_date BETWEEN ? AND ? GROUP BY workout_date", [userId, start, end]),
    routine ? query('SELECT day_of_week, COUNT(*) AS n FROM routine_meals WHERE routine_id = ? GROUP BY day_of_week', [routine.id]) : [],
  ]);
  const days = dateRange(start, end).map((date) => {
    const dow = isoDow(date);
    const dayChecks = checks.filter((c) => c.check_date === date);
    const h = habits.find((x) => x.habit_date === date);
    const activity = routine ? activityFor(routine, date).plan : null;
    return {
      date,
      dayOfWeek: dow,
      mealsDone: dayChecks.filter((c) => c.ref_key.startsWith('meal:')).length,
      mealsPlanned: Number(mealsPerDay.find((m) => m.day_of_week === dow)?.n ?? 0),
      reading: dayChecks.some((c) => c.ref_key === 'lectura'),
      km: round1(rides.filter((r) => r.ride_date === date).reduce((a, r) => a + Number(r.km), 0)),
      kmPlanned: activity && activity.intensity !== 'descanso' ? activity.kmMax : 0,
      workouts: Number(workouts.find((w) => w.workout_date === date)?.n ?? 0),
      waterMl: h?.water_ml ?? null,
      sleepHours: h?.sleep_hours ?? null,
      kcal: Math.round(Number(diary.find((d) => d.entry_date === date)?.kcal ?? 0)),
      special: routine?.specialDays.find((d) => d.date === date)?.label ?? null,
    };
  });
  const sum = (k) => days.reduce((a, d) => a + Number(d[k] || 0), 0);
  return {
    start,
    end,
    days,
    summary: {
      mealsDone: sum('mealsDone'),
      mealsPlanned: sum('mealsPlanned'),
      readings: days.filter((d) => d.reading).length,
      km: round1(sum('km')),
      kmPlanned: round1(sum('kmPlanned')),
      workouts: sum('workouts'),
    },
  };
}

/* ------------------------------ Bici, hábitos y cuerpo ------------------------------ */

export async function createRide(user, data) {
  const res = await query(
    'INSERT INTO bike_rides (user_id, ride_date, kind, km, minutes, rpe, recovery, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [user.id, data.date, data.kind, data.km, data.minutes ?? null, data.rpe ?? null, data.recovery ?? null, data.notes ?? null],
  );
  const [row] = await query('SELECT * FROM bike_rides WHERE id = ?', [res.insertId]);
  return toRide(row);
}

async function getOwned(table, user, id) {
  const [row] = await query(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  if (!row || row.user_id !== user.id) throw notFound('Registro no encontrado');
  return row;
}

export async function updateRide(user, id, data) {
  await getOwned('bike_rides', user, id);
  await query('UPDATE bike_rides SET ride_date = ?, kind = ?, km = ?, minutes = ?, rpe = ?, recovery = ?, notes = ? WHERE id = ?', [
    data.date, data.kind, data.km, data.minutes ?? null, data.rpe ?? null, data.recovery ?? null, data.notes ?? null, id,
  ]);
  const [row] = await query('SELECT * FROM bike_rides WHERE id = ?', [id]);
  return toRide(row);
}

export async function deleteRide(user, id) {
  await getOwned('bike_rides', user, id);
  await query('DELETE FROM bike_rides WHERE id = ?', [id]);
}

/** Guarda solo los campos enviados (sumar un vaso de agua no borra las horas de sueño). */
export async function saveHabits(user, data) {
  const map = { waterMl: 'water_ml', sleepHours: 'sleep_hours', energy: 'energy', hunger: 'hunger', performance: 'performance', notes: 'notes' };
  const keys = Object.keys(map).filter((k) => data[k] !== undefined);
  if (!keys.length) throw badRequest('No hay datos para guardar');
  const cols = keys.map((k) => map[k]);
  await query(
    `INSERT INTO daily_habits (user_id, habit_date, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})
     ON DUPLICATE KEY UPDATE ${cols.map((c) => `${c} = VALUES(${c})`).join(', ')}`,
    [user.id, data.date, ...keys.map((k) => data[k])],
  );
  const [row] = await query('SELECT * FROM daily_habits WHERE user_id = ? AND habit_date = ?', [user.id, data.date]);
  return toHabits(row, data.date);
}

const toMeasurement = (m) => ({ id: m.id, date: m.measured_on, weightKg: m.weight_kg, waistCm: m.waist_cm, notes: m.notes });

export async function createMeasurement(user, data) {
  const res = await query('INSERT INTO body_measurements (user_id, measured_on, weight_kg, waist_cm, notes) VALUES (?, ?, ?, ?, ?)', [
    user.id, data.date, data.weightKg ?? null, data.waistCm ?? null, data.notes ?? null,
  ]);
  const [row] = await query('SELECT * FROM body_measurements WHERE id = ?', [res.insertId]);
  return toMeasurement(row);
}

export async function deleteMeasurement(user, id) {
  await getOwned('body_measurements', user, id);
  await query('DELETE FROM body_measurements WHERE id = ?', [id]);
}

export async function listPhotos(user) {
  const rows = await query('SELECT id, taken_on, note, mime, LENGTH(image) AS bytes FROM progress_photos WHERE user_id = ? ORDER BY taken_on DESC, id DESC', [user.id]);
  return rows.map((r) => ({ id: r.id, date: r.taken_on, note: r.note, mime: r.mime, bytes: Number(r.bytes) }));
}

export async function getPhoto(user, id) {
  const row = await getOwned('progress_photos', user, id);
  return { id: row.id, date: row.taken_on, note: row.note, mime: row.mime, base64: Buffer.from(row.image).toString('base64') };
}

export async function createPhoto(user, { date, mime, image, note }) {
  const base64 = image.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length < 100) throw badRequest('La imagen no es válida');
  if (buffer.length > 4 * 1024 * 1024) throw badRequest('La foto es demasiado grande (máx. 4 MB)');
  const res = await query('INSERT INTO progress_photos (user_id, taken_on, mime, image, note) VALUES (?, ?, ?, ?, ?)', [user.id, date, mime, buffer, note ?? null]);
  return { id: res.insertId, date, note: note ?? null, mime, bytes: buffer.length };
}

export async function deletePhoto(user, id) {
  await getOwned('progress_photos', user, id);
  await query('DELETE FROM progress_photos WHERE id = ?', [id]);
}

/* ------------------------------------ Evolución ------------------------------------ */

/**
 * Series diarias de los últimos `days` días más agregados semanales y mensuales.
 * El peso se acompaña con un promedio móvil de 7 días: la tendencia importa más que un día suelto.
 */
export async function getTracking(userId, days, to) {
  const from = addDays(to, -(days - 1));
  const [measurements, habits, rides, workouts, diary] = await Promise.all([
    query('SELECT * FROM body_measurements WHERE user_id = ? AND measured_on BETWEEN ? AND ? ORDER BY measured_on, id', [userId, from, to]),
    query('SELECT * FROM daily_habits WHERE user_id = ? AND habit_date BETWEEN ? AND ?', [userId, from, to]),
    query('SELECT ride_date, SUM(km) AS km, SUM(minutes) AS minutes, COUNT(*) AS n FROM bike_rides WHERE user_id = ? AND ride_date BETWEEN ? AND ? GROUP BY ride_date', [userId, from, to]),
    query("SELECT workout_date, COUNT(*) AS n FROM workouts WHERE user_id = ? AND status = 'completed' AND workout_date BETWEEN ? AND ? GROUP BY workout_date", [userId, from, to]),
    query('SELECT entry_date, SUM(kcal) AS kcal, SUM(protein) AS protein FROM diary_entries WHERE user_id = ? AND entry_date BETWEEN ? AND ? GROUP BY entry_date', [userId, from, to]),
  ]);
  const daily = dateRange(from, to).map((date) => {
    const dayMeasures = measurements.filter((m) => m.measured_on === date);
    const last = (k) => [...dayMeasures].reverse().find((m) => m[k] !== null)?.[k] ?? null;
    const h = habits.find((x) => x.habit_date === date);
    const r = rides.find((x) => x.ride_date === date);
    const d = diary.find((x) => x.entry_date === date);
    return {
      date,
      weightKg: last('weight_kg'),
      waistCm: last('waist_cm'),
      sleepHours: h?.sleep_hours ?? null,
      energy: h?.energy ?? null,
      hunger: h?.hunger ?? null,
      performance: h?.performance ?? null,
      waterMl: h?.water_ml ?? null,
      km: r ? round1(r.km) : 0,
      rideMinutes: r ? Number(r.minutes ?? 0) : 0,
      workouts: Number(workouts.find((w) => w.workout_date === date)?.n ?? 0),
      kcal: d ? Math.round(Number(d.kcal)) : null,
    };
  });
  // Promedio móvil de 7 días del peso (solo con los días que tienen dato).
  daily.forEach((day, i) => {
    const window = daily.slice(Math.max(0, i - 6), i + 1).map((x) => x.weightKg).filter((v) => v !== null);
    day.weightTrend = window.length ? Math.round((window.reduce((a, b) => a + Number(b), 0) / window.length) * 10) / 10 : null;
  });

  const group = (keyOf) => {
    const map = new Map();
    for (const d of daily) {
      const k = keyOf(d.date);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(d);
    }
    return [...map.entries()].map(([key, ds]) => {
      const avg = (k) => {
        const vals = ds.map((x) => x[k]).filter((v) => v !== null && v !== undefined).map(Number);
        return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
      };
      return {
        key,
        days: ds.length,
        weightKg: avg('weightKg'),
        waistCm: avg('waistCm'),
        sleepHours: avg('sleepHours'),
        energy: avg('energy'),
        hunger: avg('hunger'),
        performance: avg('performance'),
        km: round1(ds.reduce((a, x) => a + x.km, 0)),
        workouts: ds.reduce((a, x) => a + x.workouts, 0),
        kcal: avg('kcal'),
      };
    });
  };

  const [first] = measurements.filter((m) => m.weight_kg !== null);
  const lastWeight = [...measurements].reverse().find((m) => m.weight_kg !== null);
  return {
    from,
    to,
    daily,
    weekly: group(mondayOf),
    monthly: group((date) => date.slice(0, 7)),
    measurements: measurements.map(toMeasurement).reverse(),
    summary: {
      firstWeight: first ? { date: first.measured_on, kg: first.weight_kg } : null,
      lastWeight: lastWeight ? { date: lastWeight.measured_on, kg: lastWeight.weight_kg } : null,
      km: round1(daily.reduce((a, d) => a + d.km, 0)),
      workouts: daily.reduce((a, d) => a + d.workouts, 0),
    },
  };
}

/* ------------------------------------ Exportación ------------------------------------ */

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvTable = (title, header, rows) => [`# ${title}`, header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');

/** Todos los registros del período en un CSV (varias tablas separadas por una línea en blanco). */
export async function exportCsv(user, { from, to }) {
  const [diary, checks, rides, habits, measures, workouts] = await Promise.all([
    query('SELECT * FROM diary_entries WHERE user_id = ? AND entry_date BETWEEN ? AND ? ORDER BY entry_date, id', [user.id, from, to]),
    query('SELECT * FROM routine_checks WHERE user_id = ? AND check_date BETWEEN ? AND ? ORDER BY check_date, ref_key', [user.id, from, to]),
    query('SELECT * FROM bike_rides WHERE user_id = ? AND ride_date BETWEEN ? AND ? ORDER BY ride_date, id', [user.id, from, to]),
    query('SELECT * FROM daily_habits WHERE user_id = ? AND habit_date BETWEEN ? AND ? ORDER BY habit_date', [user.id, from, to]),
    query('SELECT * FROM body_measurements WHERE user_id = ? AND measured_on BETWEEN ? AND ? ORDER BY measured_on, id', [user.id, from, to]),
    query('SELECT workout_date, title, status FROM workouts WHERE user_id = ? AND workout_date BETWEEN ? AND ? ORDER BY workout_date, id', [user.id, from, to]),
  ]);
  const content = [
    csvTable('Comidas (diario)', ['fecha', 'comida', 'alimento', 'gramos', 'kcal', 'proteinas_g', 'carbohidratos_g', 'grasas_g', 'fibra_g'],
      diary.map((d) => [d.entry_date, d.meal, d.name, d.grams, d.kcal, d.protein, d.carbs, d.fat, d.fiber])),
    csvTable('Rutina (tildes del día)', ['fecha', 'item', 'detalle'],
      checks.map((c) => [c.check_date, c.ref_key, parse(c.data)?.title ?? ''])),
    csvTable('Bicicleta', ['fecha', 'tipo', 'km', 'minutos', 'esfuerzo_1a10', 'recuperacion_1a5', 'notas'],
      rides.map((r) => [r.ride_date, r.kind, r.km, r.minutes, r.rpe, r.recovery, r.notes])),
    csvTable('Fuerza (sesiones)', ['fecha', 'titulo', 'estado'], workouts.map((w) => [w.workout_date, w.title, w.status])),
    csvTable('Hábitos', ['fecha', 'agua_ml', 'sueno_h', 'energia_1a5', 'hambre_1a5', 'rendimiento_1a5', 'notas'],
      habits.map((h) => [h.habit_date, h.water_ml, h.sleep_hours, h.energy, h.hunger, h.performance, h.notes])),
    csvTable('Medidas', ['fecha', 'peso_kg', 'cintura_cm', 'notas'], measures.map((m) => [m.measured_on, m.weight_kg, m.waist_cm, m.notes])),
  ].join('\n\n');
  return { filename: `macroentreno-registros-${from}-a-${to}.csv`, mime: 'text/csv', content: `${content}\n` };
}
