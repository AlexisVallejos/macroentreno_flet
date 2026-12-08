import express, { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { resolveTargetUser } from '../../utils/access.js';
import { today } from '../../utils/dates.js';
import { idParam } from '../../utils/validation.js';
import * as schemas from './routines.schemas.js';
import * as service from './routines.service.js';

const router = Router();
router.use(authenticate);

// Este router se monta antes del parser general: las fotos necesitan un límite mayor.
const smallJson = express.json({ limit: '100kb' });
const photoJson = express.json({ limit: '6mb' });
router.use((req, res, next) => (req.method === 'POST' && req.path === '/photos' ? photoJson : smallJson)(req, res, next));

// --- Lectura: el propio atleta, su entrenador o un admin (las fotos son solo del dueño) ---

router.get('/current', validate({ query: schemas.userQuery }), async (req, res) => {
  const userId = await resolveTargetUser(req, req.valid.query.userId, { coachCan: true });
  res.json({ data: await service.getCurrent(userId) });
});

router.get('/day', validate({ query: schemas.dayQuery }), async (req, res) => {
  const userId = await resolveTargetUser(req, req.valid.query.userId, { coachCan: true });
  res.json({ data: await service.getDay(userId, req.valid.query.date) });
});

router.get('/week', validate({ query: schemas.weekQuery }), async (req, res) => {
  const userId = await resolveTargetUser(req, req.valid.query.userId, { coachCan: true });
  res.json({ data: await service.getWeek(userId, service.mondayOf(req.valid.query.start)) });
});

router.get('/tracking', validate({ query: schemas.trackingQuery }), async (req, res) => {
  const userId = await resolveTargetUser(req, req.valid.query.userId, { coachCan: true });
  res.json({ data: await service.getTracking(userId, req.valid.query.days, req.valid.query.to ?? today()) });
});

router.get('/export', validate({ query: schemas.exportQuery }), async (req, res) => {
  res.json({ data: await service.exportCsv(req.user, req.valid.query) });
});

// --- Rutina y plan semanal (solo el dueño) ---

router.post('/', validate({ body: schemas.createRoutineSchema }), async (req, res) => {
  res.status(201).json({ data: await service.createRoutine(req.user, req.valid.body) });
});

router.put('/:id/config', validate({ params: idParam, body: schemas.updateConfigSchema }), async (req, res) => {
  res.json({ data: await service.updateConfig(req.user, req.valid.params.id, req.valid.body) });
});

// Ajusta las porciones del plan al objetivo de calorías (las viandas no se tocan).
router.post('/:id/fit-goal', validate({ params: idParam, body: schemas.fitGoalSchema }), async (req, res) => {
  res.json({ data: await service.fitToGoal(req.user, req.valid.params.id, req.valid.body) });
});

router.post('/:id/meals', validate({ params: idParam, body: schemas.mealSchema }), async (req, res) => {
  res.status(201).json({ data: await service.saveMeal(req.user, req.valid.params.id, req.valid.body) });
});

router.put('/meals/:id', validate({ params: idParam, body: schemas.mealSchema }), async (req, res) => {
  res.json({ data: await service.updateMeal(req.user, req.valid.params.id, req.valid.body) });
});

router.delete('/meals/:id', validate({ params: idParam }), async (req, res) => {
  await service.deleteMeal(req.user, req.valid.params.id);
  res.status(204).end();
});

router.post('/meals/:id/copy', validate({ params: idParam, body: schemas.copyMealSchema }), async (req, res) => {
  res.json({ data: await service.copyMeal(req.user, req.valid.params.id, req.valid.body.days) });
});

// Valores de ingredientes sin guardar (vista previa del editor de comidas).
router.post('/preview', validate({ body: schemas.previewSchema }), async (req, res) => {
  res.json({ data: await service.previewItems(req.user, req.valid.body.items) });
});

// --- Registro del día ---

router.post('/meals/:id/log', validate({ params: idParam, body: schemas.logMealSchema }), async (req, res) => {
  res.status(201).json({ data: await service.logMeal(req.user, req.valid.params.id, req.valid.body) });
});

router.post('/unlog', validate({ body: schemas.unlogMealSchema }), async (req, res) => {
  await service.unlogMeal(req.user, req.valid.body);
  res.status(204).end();
});

router.put('/check', validate({ body: schemas.checkSchema }), async (req, res) => {
  res.json({ data: await service.setCheck(req.user, req.valid.body) });
});

router.put('/habits', validate({ body: schemas.habitsSchema }), async (req, res) => {
  res.json({ data: await service.saveHabits(req.user, req.valid.body) });
});

router.post('/rides', validate({ body: schemas.rideSchema }), async (req, res) => {
  res.status(201).json({ data: await service.createRide(req.user, req.valid.body) });
});

router.put('/rides/:id', validate({ params: idParam, body: schemas.rideSchema }), async (req, res) => {
  res.json({ data: await service.updateRide(req.user, req.valid.params.id, req.valid.body) });
});

router.delete('/rides/:id', validate({ params: idParam }), async (req, res) => {
  await service.deleteRide(req.user, req.valid.params.id);
  res.status(204).end();
});

// --- Seguimiento físico ---

router.post('/measurements', validate({ body: schemas.measurementSchema }), async (req, res) => {
  res.status(201).json({ data: await service.createMeasurement(req.user, req.valid.body) });
});

router.delete('/measurements/:id', validate({ params: idParam }), async (req, res) => {
  await service.deleteMeasurement(req.user, req.valid.params.id);
  res.status(204).end();
});

// Fotos privadas: nunca se exponen por URL pública ni a otros usuarios.
router.get('/photos', async (req, res) => {
  res.json({ data: await service.listPhotos(req.user) });
});

router.get('/photos/:id', validate({ params: idParam }), async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json({ data: await service.getPhoto(req.user, req.valid.params.id) });
});

router.post('/photos', validate({ body: schemas.photoSchema }), async (req, res) => {
  res.status(201).json({ data: await service.createPhoto(req.user, req.valid.body) });
});

router.delete('/photos/:id', validate({ params: idParam }), async (req, res) => {
  await service.deletePhoto(req.user, req.valid.params.id);
  res.status(204).end();
});

export default router;
