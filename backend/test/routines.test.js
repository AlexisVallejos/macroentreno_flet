/**
 * Rutina semanal: plan base, motor nutricional, registro de comidas en el diario,
 * bicicleta, hábitos, seguimiento físico, fotos privadas y exportación.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createDB } from 'mysql-memory-server';
import request from 'supertest';

let db;
let app;
let pool;
const tokens = {};
const auth = (who) => ({ Authorization: `Bearer ${tokens[who].accessToken}` });

// Un lunes fijo para que el día de la semana no dependa de cuándo se corre la prueba.
const MONDAY = '2025-06-02';
const SUNDAY = '2025-06-08';

before(async () => {
  db = await createDB({ version: '8.4.x' });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DB_HOST: '127.0.0.1',
    DB_PORT: String(db.port),
    DB_USER: db.username,
    DB_PASSWORD: '',
    DB_NAME: 'macroentreno_routines_test',
  });
  const { initDatabase } = await import('../scripts/db-init.js');
  const { env } = await import('../src/config/env.js');
  await initDatabase({ config: env.db });
  ({ pool } = await import('../src/config/db.js'));
  app = (await import('../src/app.js')).createApp();
  for (const [who, email] of [['athlete', 'atleta@macroentreno.com'], ['coach', 'coach@macroentreno.com'], ['other', 'martina@macroentreno.com']]) {
    const res = await request(app).post('/api/auth/login').send({ email, password: 'Demo1234' });
    assert.equal(res.status, 200, res.text);
    tokens[who] = res.body.data.tokens;
  }
});

after(async () => {
  await pool?.end();
  await db?.stop();
});

let routine;

describe('plan semanal', () => {
  test('sin rutina devuelve null', async () => {
    const res = await request(app).get('/api/routines/current').set(auth('athlete'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data, null);
  });

  test('crear la rutina con el plan base arma los 7 días con 5 comidas', async () => {
    const res = await request(app).post('/api/routines').set(auth('athlete')).send({ template: 'forma', startDate: MONDAY });
    assert.equal(res.status, 201, res.text);
    routine = res.body.data;
    assert.equal(routine.week.length, 7);
    for (const day of routine.week) assert.equal(day.meals.length, 5, `día ${day.dayOfWeek}`);
    assert.equal(routine.profile.heightCm, 177);
    assert.equal(routine.readings[0].url, 'https://www.jw.org/es/biblioteca/biblia/biblia-estudio/libros/lucas/10/');
  });

  test('cada ingrediente, comida y día trae kcal, proteínas, carbohidratos, grasas y fibra', async () => {
    const monday = routine.week[0];
    const breakfast = monday.meals.find((m) => m.slot === 'desayuno');
    for (const item of breakfast.items) {
      assert.equal(item.available, true, item.name);
      for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber']) assert.equal(typeof item.values[k], 'number', `${item.name} ${k}`);
    }
    // 3 huevos (150 g de huevo: 143 kcal / 100 g) → 215 kcal y 18,9 g de proteína
    const eggs = breakfast.items.find((it) => it.name === '3 huevos');
    assert.equal(eggs.values.kcal, 215);
    assert.equal(eggs.values.protein, 18.9);
    // El total de la comida es la suma de sus ingredientes
    const sum = breakfast.items.reduce((a, it) => a + it.values.kcal, 0);
    assert.ok(Math.abs(breakfast.totals.values.kcal - sum) <= 2);
    assert.equal(typeof monday.totals.values.fiber, 'number');
  });

  test('las viandas de Alicia muestran un rango estimado y sus alternativas', async () => {
    const lunch = routine.week[0].meals.find((m) => m.slot === 'almuerzo');
    assert.equal(lunch.source, 'vianda');
    assert.equal(lunch.options.length, 2);
    assert.equal(lunch.totals.estimated, true);
    assert.ok(lunch.totals.min.kcal < lunch.totals.values.kcal);
    assert.ok(lunch.totals.max.kcal > lunch.totals.values.kcal);
    // Cada alternativa suma solo sus ingredientes
    const [a, b] = lunch.options;
    assert.notEqual(a.totals.values.kcal, b.totals.values.kcal);
  });

  test('editar una comida (cambiar alimento y gramos) recalcula los valores', async () => {
    const monday = routine.week[0];
    const snack = monday.meals.find((m) => m.slot === 'colacion');
    const [banana] = await pool.query("SELECT id FROM foods WHERE name = 'Banana (pulpa)'").then(([r]) => r);
    const res = await request(app)
      .put(`/api/routines/meals/${snack.id}`)
      .set(auth('athlete'))
      .send({ dayOfWeek: 1, slot: 'colacion', title: 'Banana', items: [{ foodId: banana.id, grams: 200 }] });
    assert.equal(res.status, 200, res.text);
    const updated = res.body.data.week[0].meals.find((m) => m.slot === 'colacion');
    assert.equal(updated.items[0].values.kcal, 178); // 89 kcal / 100 g
    assert.equal(updated.items[0].values.fiber, 5.2);
  });

  test('un ingrediente sin alimento del catálogo queda como "dato no disponible"', async () => {
    const res = await request(app)
      .post(`/api/routines/${routine.id}/meals`)
      .set(auth('athlete'))
      .send({ dayOfWeek: 2, slot: 'colacion', title: 'Algo casero', items: [{ name: 'Budín de la abuela', grams: 80 }] });
    assert.equal(res.status, 201, res.text);
    const meal = res.body.data.week[1].meals.find((m) => m.slot === 'colacion');
    assert.equal(meal.items[0].available, false);
    assert.equal(meal.items[0].values, null);
    assert.equal(meal.totals.unavailable, 1);
  });

  test('otro atleta no puede editar la rutina ajena; el entrenador la puede ver', async () => {
    const meal = routine.week[0].meals[0];
    const res = await request(app).delete(`/api/routines/meals/${meal.id}`).set(auth('other'));
    assert.equal(res.status, 403);
    const view = await request(app).get('/api/routines/current').query({ userId: 3 }).set(auth('coach'));
    assert.equal(view.status, 200);
    assert.equal(view.body.data.id, routine.id);
    const blocked = await request(app).get('/api/routines/current').query({ userId: 3 }).set(auth('other'));
    assert.equal(blocked.status, 403);
  });

  test('configurar horarios, recordatorios y metas', async () => {
    const schedule = routine.schedule.map((s) => (s.key === 'cena' ? { ...s, time: '21:00' } : s));
    const reminders = routine.reminders.map((r) => (r.key === 'merienda' ? { ...r, enabled: false } : r));
    const res = await request(app)
      .put(`/api/routines/${routine.id}/config`)
      .set(auth('athlete'))
      .send({ schedule, reminders, settings: { waterGoalMl: 3000 }, specialDays: [{ date: SUNDAY, label: 'Cumpleaños', skip: ['merienda'] }] });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.data.schedule.find((s) => s.key === 'cena').time, '21:00');
    assert.equal(res.body.data.reminders.find((r) => r.key === 'merienda').enabled, false);
    assert.equal(res.body.data.settings.waterGoalMl, 3000);
    assert.equal(res.body.data.settings.fiberGoal, 30); // el resto de la configuración se conserva
  });
});

describe('registro del día', () => {
  test('el día trae el horario, las comidas, la actividad y la lectura', async () => {
    const res = await request(app).get('/api/routines/day').query({ date: MONDAY }).set(auth('athlete'));
    assert.equal(res.status, 200, res.text);
    const day = res.body.data;
    assert.equal(day.dayOfWeek, 1);
    assert.equal(day.mealsTotal, 5);
    assert.equal(day.timeline[0].key, 'despertar');
    assert.equal(day.reading.ref, 'Lucas 10:38-42');
    assert.equal(day.activity.phase, 'inicio'); // primeras semanas: salidas suaves
    assert.equal(day.activity.commuteKm, 6);
    assert.equal(day.goals.fiber, 30);
  });

  test('registrar el desayuno lo copia al diario con fibra y lo tilda', async () => {
    const meal = routine.week[0].meals.find((m) => m.slot === 'desayuno');
    const eggs = meal.items.find((it) => it.name === '3 huevos');
    const res = await request(app)
      .post(`/api/routines/meals/${meal.id}/log`)
      .set(auth('athlete'))
      .send({ date: MONDAY, items: [{ itemId: eggs.id, grams: 100 }] }); // comió 2 huevos
    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.data.entryIds.length, 4);
    assert.equal(res.body.data.items.find((it) => it.name === '3 huevos').grams, 100);

    const diary = await request(app).get('/api/diary').query({ date: MONDAY }).set(auth('athlete'));
    assert.equal(diary.body.data.entries.filter((e) => e.meal === 'desayuno').length, 4);

    const day = (await request(app).get('/api/routines/day').query({ date: MONDAY }).set(auth('athlete'))).body.data;
    assert.equal(day.mealsDone, 1);
    assert.equal(day.meals.find((m) => m.slot === 'desayuno').done, true);
    assert.ok(day.consumed.values.kcal > 0);
    assert.equal(typeof day.consumed.values.fiber, 'number');
    assert.ok(day.consumed.split.protein > 0);
  });

  test('la vianda se registra con el tamaño de porción y queda marcada como estimación', async () => {
    const lunch = routine.week[0].meals.find((m) => m.slot === 'almuerzo');
    const res = await request(app).post(`/api/routines/meals/${lunch.id}/log`).set(auth('athlete')).send({ date: MONDAY, option: 'B', portion: 'max' });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.data.option, 'B');
    assert.ok(res.body.data.items.every((it) => it.estimated));
    const diary = await request(app).get('/api/diary').query({ date: MONDAY }).set(auth('athlete'));
    assert.ok(diary.body.data.entries.some((e) => e.name.endsWith('(estimación)')));
  });

  test('editar el plan no cambia lo ya registrado', async () => {
    const meal = routine.week[0].meals.find((m) => m.slot === 'desayuno');
    await request(app).delete(`/api/routines/meals/${meal.id}`).set(auth('athlete')).expect(204);
    const diary = await request(app).get('/api/diary').query({ date: MONDAY }).set(auth('athlete'));
    assert.equal(diary.body.data.entries.filter((e) => e.meal === 'desayuno').length, 4);
  });

  test('deshacer una comida registrada borra sus registros del diario', async () => {
    await request(app).post('/api/routines/unlog').set(auth('athlete')).send({ date: MONDAY, slot: 'almuerzo' }).expect(204);
    const diary = await request(app).get('/api/diary').query({ date: MONDAY }).set(auth('athlete'));
    assert.equal(diary.body.data.entries.filter((e) => e.meal === 'almuerzo').length, 0);
  });

  test('lectura, bicicleta y hábitos', async () => {
    await request(app).put('/api/routines/check').set(auth('athlete')).send({ date: MONDAY, key: 'lectura', done: true }).expect(200);
    const ride = await request(app).post('/api/routines/rides').set(auth('athlete')).send({ date: MONDAY, km: 5.5, minutes: 22, rpe: 4, recovery: 4 });
    assert.equal(ride.status, 201, ride.text);
    await request(app).post('/api/routines/rides').set(auth('athlete')).send({ date: MONDAY, kind: 'traslado', km: 6 }).expect(201);
    await request(app).put('/api/routines/habits').set(auth('athlete')).send({ date: MONDAY, waterMl: 750 }).expect(200);
    const habits = await request(app).put('/api/routines/habits').set(auth('athlete')).send({ date: MONDAY, sleepHours: 7.5, energy: 4 });
    assert.equal(habits.body.data.waterMl, 750); // guardar el sueño no borra el agua
    assert.equal(habits.body.data.sleepHours, 7.5);

    const day = (await request(app).get('/api/routines/day').query({ date: MONDAY }).set(auth('athlete'))).body.data;
    assert.equal(day.reading.done, true);
    assert.equal(day.km, 11.5);
    assert.equal(day.activity.done, true);
    assert.equal(day.week.summary.readings, 1);
    assert.equal(day.week.summary.km, 11.5);
  });

  test('las validaciones devuelven errores claros', async () => {
    const res = await request(app).post('/api/routines/rides').set(auth('athlete')).send({ date: MONDAY, km: 0 });
    assert.equal(res.status, 400);
    const bad = await request(app).put('/api/routines/habits').set(auth('athlete')).send({ date: MONDAY, energy: 9 });
    assert.equal(bad.status, 400);
  });

  test('un día especial oculta lo que se indicó', async () => {
    const day = (await request(app).get('/api/routines/day').query({ date: SUNDAY }).set(auth('athlete'))).body.data;
    assert.equal(day.special.label, 'Cumpleaños');
    assert.ok(!day.timeline.some((t) => t.key === 'merienda'));
    assert.ok(!day.timeline.some((t) => t.key === 'trabajo')); // domingo no es día laboral
  });
});

describe('seguimiento físico y exportación', () => {
  test('medidas y evolución con promedio móvil', async () => {
    await request(app).post('/api/routines/measurements').set(auth('athlete')).send({ date: MONDAY, weightKg: 75.5, waistCm: 84 }).expect(201);
    await request(app).post('/api/routines/measurements').set(auth('athlete')).send({ date: '2025-06-03', weightKg: 75.9 }).expect(201);
    const res = await request(app).get('/api/routines/tracking').query({ days: 30, to: '2025-06-03' }).set(auth('athlete'));
    assert.equal(res.status, 200, res.text);
    const last = res.body.data.daily.at(-1);
    assert.equal(last.weightKg, 75.9);
    assert.equal(last.weightTrend, 75.7);
    assert.ok(res.body.data.weekly.length >= 1);
    assert.ok(res.body.data.monthly.length >= 1);
  });

  test('las fotos son privadas: solo las ve su dueño', async () => {
    const image = Buffer.alloc(2000, 7).toString('base64');
    const res = await request(app).post('/api/routines/photos').set(auth('athlete')).send({ date: MONDAY, image, mime: 'image/jpeg' });
    assert.equal(res.status, 201, res.text);
    const own = await request(app).get(`/api/routines/photos/${res.body.data.id}`).set(auth('athlete'));
    assert.equal(own.status, 200);
    assert.equal(own.body.data.base64, image);
    const coach = await request(app).get(`/api/routines/photos/${res.body.data.id}`).set(auth('coach'));
    assert.equal(coach.status, 404);
  });

  test('exportar los registros en CSV', async () => {
    const res = await request(app).get('/api/routines/export').query({ from: MONDAY, to: SUNDAY }).set(auth('athlete'));
    assert.equal(res.status, 200, res.text);
    const { content, filename } = res.body.data;
    assert.match(filename, /\.csv$/);
    assert.match(content, /# Bicicleta/);
    assert.match(content, /fibra_g/);
    assert.match(content, /2025-06-02,salida,5\.5,22,4,4/);
  });
});

describe('ajustar porciones al objetivo', () => {
  test('lleva cada día cerca del objetivo sin tocar las viandas ni bajar mucho la proteína', async () => {
    const before = (await request(app).get('/api/routines/current').set(auth('athlete'))).body.data;
    const res = await request(app).post(`/api/routines/${before.id}/fit-goal`).set(auth('athlete')).send({ kcal: 1500 });
    assert.equal(res.status, 200, res.text);
    const { target, changed, days, routine: after } = res.body.data;
    assert.equal(target, 1500);
    assert.ok(changed > 0);
    assert.equal(days.length, 7);
    for (const d of days) {
      assert.ok(d.after < d.before, `día ${d.dayOfWeek} baja`);
      assert.ok(d.after <= 1700, `día ${d.dayOfWeek}: ${d.after} kcal`);
      assert.ok(d.proteinAfter >= 0.6 * d.proteinBefore, `día ${d.dayOfWeek}: proteína ${d.proteinAfter}`);
      assert.ok(Math.abs(after.week[d.dayOfWeek - 1].totals.values.kcal - d.after) <= 60, JSON.stringify({ d, shown: after.week[d.dayOfWeek - 1].totals.values.kcal, before: before.week[d.dayOfWeek - 1].totals.values.kcal }));
    }
    const viandas = (week) => week.flatMap((d) => d.meals).filter((m) => m.source === 'vianda');
    assert.deepEqual(
      viandas(after.week).map((m) => m.totals.values.kcal),
      viandas(before.week).map((m) => m.totals.values.kcal),
    );
    // Las unidades quedan enteras y el nombre acompaña ("2 huevos" → "1 huevo").
    for (const it of after.week.flatMap((d) => d.meals).flatMap((m) => m.items)) {
      const count = /(^|\s)(\d+)\s+huevos?/.exec(it.name ?? '');
      if (count) assert.equal(Math.round(it.grams / 50), Number(count[2]), it.name);
    }
    // Ya ajustado, volver a ajustar casi no cambia nada.
    const again = await request(app).post(`/api/routines/${before.id}/fit-goal`).set(auth('athlete')).send({ kcal: 1500 });
    for (const d of again.body.data.days) assert.ok(d.before - d.after <= 60);
  });

  test('sin kcal usa el objetivo del perfil; otro atleta no puede ajustar la rutina ajena', async () => {
    const { id } = (await request(app).get('/api/routines/current').set(auth('athlete'))).body.data;
    const own = await request(app).post(`/api/routines/${id}/fit-goal`).set(auth('athlete')).send({});
    assert.equal(own.status, 200, own.text);
    assert.ok(own.body.data.target > 0);
    const other = await request(app).post(`/api/routines/${id}/fit-goal`).set(auth('other')).send({ kcal: 1500 });
    assert.equal(other.status, 403);
    const bad = await request(app).post(`/api/routines/${id}/fit-goal`).set(auth('athlete')).send({ kcal: 100 });
    assert.equal(bad.status, 400);
  });
});
