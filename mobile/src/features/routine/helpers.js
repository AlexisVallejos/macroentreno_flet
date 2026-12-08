import { addDays, parseIsoDate, today } from '../../utils/dates';

export const DOW_SHORT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
export const DOW_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const SLOTS = [
  { key: 'desayuno', label: 'Desayuno', icon: 'cafe-outline' },
  { key: 'colacion', label: 'Colación', icon: 'nutrition-outline' },
  { key: 'almuerzo', label: 'Almuerzo', icon: 'restaurant-outline' },
  { key: 'merienda', label: 'Merienda', icon: 'ice-cream-outline' },
  { key: 'cena', label: 'Cena', icon: 'moon-outline' },
];
export const slotInfo = (key) => SLOTS.find((s) => s.key === key) ?? { key, label: key, icon: 'ellipse-outline' };

export const KIND_ICONS = { meal: 'restaurant-outline', reading: 'book-outline', activity: 'bicycle-outline', habit: 'time-outline' };
export const keyIcon = (entry) =>
  ({ despertar: 'sunny-outline', trabajo: 'briefcase-outline', dormir: 'bed-outline', bici: 'bicycle-outline', fuerza: 'barbell-outline', lectura: 'book-outline' })[entry.key] ??
  (entry.kind === 'meal' ? slotInfo(entry.key).icon : KIND_ICONS[entry.kind] ?? 'ellipse-outline');

export const INTENSITY = {
  descanso: 'Descanso',
  recuperacion: 'Recuperación',
  suave: 'Suave',
  moderada: 'Moderada',
  intensa: 'Intensa',
};

/** 1 = lunes … 7 = domingo. */
export function isoDow(iso) {
  const d = parseIsoDate(iso).getDay();
  return d === 0 ? 7 : d;
}

export const mondayOfIso = (iso) => addDays(iso, 1 - isoDow(iso));

/** "Martes 8 de diciembre". */
export function longDate(iso) {
  const d = parseIsoDate(iso);
  return `${DOW_NAMES[isoDow(iso) - 1]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}

export const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * Lo más relevante ahora: lo pendiente cuyo horario ya llegó (lo atrasado más reciente)
 * o, si no hay, lo próximo del día. Solo tiene sentido para hoy.
 */
export function pickNow(timeline, date) {
  if (date !== today() || !timeline?.length) return null;
  const now = nowHHMM();
  const pending = timeline.filter((t) => !t.done && t.planned !== false && t.key !== 'trabajo');
  const due = pending.filter((t) => t.time <= now);
  const upcoming = pending.filter((t) => t.time > now);
  // Lo atrasado de hace menos de 2 h va primero; si no, lo que viene.
  const [h, m] = now.split(':').map(Number);
  const twoHoursAgo = `${String(Math.max(0, h - 2)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const recent = due.filter((t) => t.time >= twoHoursAgo).at(-1);
  return recent ?? upcoming[0] ?? due.at(-1) ?? null;
}

/** Escala los valores calculados para `fromGrams` a `toGrams` (la relación es lineal). */
export function scaleValues(values, fromGrams, toGrams) {
  if (!values || !(fromGrams > 0)) return null;
  const f = toGrams / fromGrams;
  return {
    kcal: Math.round(values.kcal * f),
    protein: Math.round(values.protein * f * 10) / 10,
    carbs: Math.round(values.carbs * f * 10) / 10,
    fat: Math.round(values.fat * f * 10) / 10,
    fiber: values.fiber === null ? null : Math.round(values.fiber * f * 10) / 10,
  };
}

/** Suma valores (la fibra queda null si ninguno la tiene; parcial si falta en alguno). */
export function addValues(list) {
  const out = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  let fiberKnown = 0;
  for (const v of list.filter(Boolean)) {
    out.kcal += v.kcal;
    out.protein += v.protein;
    out.carbs += v.carbs;
    out.fat += v.fat;
    if (v.fiber !== null) {
      out.fiber += v.fiber;
      fiberKnown += 1;
    }
  }
  const r = (n) => Math.round(n * 10) / 10;
  return {
    values: { kcal: Math.round(out.kcal), protein: r(out.protein), carbs: r(out.carbs), fat: r(out.fat), fiber: fiberKnown ? r(out.fiber) : null },
    fiberPartial: fiberKnown > 0 && fiberKnown < list.filter(Boolean).length,
  };
}

export const gramsLabel = (item) =>
  item.gramsMin !== null && item.gramsMin !== undefined ? `${fmtG(item.gramsMin)}–${fmtG(item.gramsMax)} g` : `${fmtG(item.grams)} g`;
const fmtG = (n) => (Math.round(Number(n) * 10) / 10).toLocaleString('es-AR');

/** Vuelve a la pantalla anterior; si se abrió directo (recarga o enlace en la web), va a Rutina. */
export function goBack(router) {
  if (router.canGoBack()) router.back();
  else router.replace('/routine');
}
