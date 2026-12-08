import { useEffect } from 'react';
import { reminderBody } from './reminderTexts';

/**
 * Recordatorios en la web / PWA. El navegador muestra la notificación mediante el service worker
 * (/sw.js), que es lo que exige Safari en el iPhone con la app instalada en la pantalla de inicio.
 *
 * Limitación de la web: sin un servidor de notificaciones push, el aviso solo sale mientras la app
 * esté abierta o en segundo plano reciente. Para avisos con la app cerrada usá la app instalada (APK).
 */
let timers = [];
let lastSignature = null;
let resyncTimer = null;

const supported = () => typeof window !== 'undefined' && 'Notification' in window;

export async function permissionStatus() {
  if (!supported()) return 'unsupported';
  return Notification.permission; // 'granted' | 'denied' | 'default'
}

export async function requestPermission() {
  if (!supported()) return 'unsupported';
  return Notification.requestPermission();
}

async function show(title, body, tag) {
  const options = { body, tag, icon: '/icon-192.png', badge: '/icon-192.png' };
  const registration = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
  if (registration) return registration.showNotification(title, options);
  return new Notification(title, options);
}

const isoDow = (d) => (d.getDay() === 0 ? 7 : d.getDay());

/** Programa los avisos de las próximas 24 h y se vuelve a programar cada 6 h. */
export async function syncReminders(reminders, enabled, { force = false } = {}) {
  const signature = JSON.stringify({ reminders, enabled });
  if (!force && signature === lastSignature) return;
  lastSignature = signature;
  timers.forEach(clearTimeout);
  timers = [];
  clearTimeout(resyncTimer);
  if (!enabled || (await permissionStatus()) !== 'granted') return;

  const now = new Date();
  for (const r of reminders.filter((x) => x.enabled)) {
    const [h, m] = r.time.split(':').map(Number);
    for (const offset of [0, 1]) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, h, m, 0);
      const ms = at - now;
      if (ms <= 0 || ms > 24 * 3600 * 1000 || !r.days.includes(isoDow(at))) continue;
      timers.push(setTimeout(() => show(r.label, reminderBody(r.key), `rutina-${r.key}`).catch(() => {}), ms));
    }
  }
  resyncTimer = setTimeout(() => syncReminders(reminders, enabled, { force: true }), 6 * 3600 * 1000);
}

export async function testNotification() {
  if (!supported()) return false;
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return false;
  await show('MacroEntreno', 'Así se ven tus recordatorios de la rutina.', 'rutina-prueba');
  return true;
}

export function useReminders(day) {
  const reminders = day?.routine?.reminders;
  const enabled = day?.routine?.settings?.notifications;
  const signature = JSON.stringify({ reminders, enabled });
  useEffect(() => {
    if (!reminders) return;
    syncReminders(reminders, enabled).catch(() => {});
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps
}
