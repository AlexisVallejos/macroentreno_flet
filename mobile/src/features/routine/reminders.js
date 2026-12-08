import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { reminderBody } from './reminderTexts';

/**
 * Recordatorios en el teléfono (Android/iOS): notificaciones locales semanales, una por día y
 * horario habilitado. No dependen del servidor ni de otra app: se reprograman cada vez que cambia
 * la configuración. (En la web se usa reminders.web.js.)
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const SOURCE = 'macroentreno-rutina';
let lastSignature = null;

export async function permissionStatus() {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'default';
}

export async function requestPermission() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('rutina', { name: 'Rutina', importance: 3 }); // AndroidImportance.DEFAULT
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted' ? 'granted' : 'denied';
}

/** 1 = lunes … 7 = domingo → el formato de Expo (1 = domingo … 7 = sábado). */
const expoWeekday = (dow) => (dow === 7 ? 1 : dow + 1);

export async function syncReminders(reminders, enabled) {
  const signature = JSON.stringify({ reminders, enabled });
  if (signature === lastSignature) return;
  lastSignature = signature;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.content.data?.source === SOURCE).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!enabled || (await permissionStatus()) !== 'granted') return;
  for (const r of reminders.filter((x) => x.enabled)) {
    const [hour, minute] = r.time.split(':').map(Number);
    for (const dow of r.days) {
      await Notifications.scheduleNotificationAsync({
        content: { title: r.label, body: reminderBody(r.key), data: { source: SOURCE, key: r.key } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: expoWeekday(dow), hour, minute, channelId: 'rutina' },
      });
    }
  }
}

export async function testNotification() {
  if ((await permissionStatus()) !== 'granted' && (await requestPermission()) !== 'granted') return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'MacroEntreno', body: 'Así se ven tus recordatorios de la rutina.', data: { source: 'test' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 2 },
  });
  return true;
}

/** Mantiene programados los recordatorios de la rutina activa. */
export function useReminders(day) {
  const reminders = day?.routine?.reminders;
  const enabled = day?.routine?.settings?.notifications;
  const signature = JSON.stringify({ reminders, enabled });
  useEffect(() => {
    if (!reminders) return;
    syncReminders(reminders, enabled).catch(() => {});
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps
}
