import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

// Recordatorios locales (no son push reales, no necesitan servidor).
// Si algo aquí falla (por ejemplo en el preview Web de Snack, que no
// soporta notificaciones nativas), lo ignoramos en silencio para que
// nunca tumbe el resto de la app.

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch (e) {
  // no soportado en esta plataforma (ej. Web) - seguimos sin recordatorios
}

let channelReady = false;

async function ensureChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  try {
    await Notifications.setNotificationChannelAsync('agenda', {
      name: 'Agenda',
      importance: Notifications.AndroidImportance.HIGH,
    });
    channelReady = true;
  } catch (e) {
    // ignorar
  }
}

export async function ensureNotificationPermission() {
  try {
    await ensureChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    const req = await Notifications.requestPermissionsAsync();
    return req.status === 'granted';
  } catch (e) {
    return false;
  }
}

function pad(n) {
  return String(n).padStart(2, '0');
}

// Convierte el índice usado en la app (lunes=0 ... domingo=6) al que espera
// expo-notifications (domingo=1 ... sábado=7).
function toExpoWeekday(mondayFirstIdx) {
  return ((mondayFirstIdx + 1) % 7) + 1;
}

function offsetLabel(minutes) {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const d = minutes / 1440;
    return d === 1 ? 'Falta 1 día' : `Faltan ${d} días`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    const h = minutes / 60;
    return h === 1 ? 'Falta 1 hora' : `Faltan ${h} horas`;
  }
  return `Faltan ${minutes} min`;
}

async function scheduleOne(task, nextOccurrenceIso) {
  // Diario/días: hora absoluta a la que se quiere el aviso, se repite sola.
  if (task.type === 'daily' || task.type === 'weekly') {
    const [hour, minute] = task.reminderTime.split(':').map(Number);
    if (task.type === 'daily') {
      await Notifications.scheduleNotificationAsync({
        content: { title: task.title, body: 'Tarea diaria en tu agenda' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute },
      });
      return;
    }
    for (const d of task.days || []) {
      await Notifications.scheduleNotificationAsync({
        content: { title: task.title, body: 'Tarea de hoy en tu agenda' },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: toExpoWeekday(d),
          hour,
          minute,
        },
      });
    }
    return;
  }

  // Fecha/cada año: el recordatorio es relativo, X minutos ANTES del
  // momento exacto del evento (que ya trae su propia hora).
  if ((task.type === 'date' || task.type === 'yearly') && nextOccurrenceIso && task.time && task.reminderOffsetMinutes) {
    const [eh, em] = task.time.split(':').map(Number);
    const [y, m, d] = nextOccurrenceIso.split('-').map(Number);
    const eventWhen = new Date(y, m - 1, d, eh, em, 0);
    const when = new Date(eventWhen.getTime() - task.reminderOffsetMinutes * 60000);
    if (when.getTime() > Date.now()) {
      await Notifications.scheduleNotificationAsync({
        content: { title: task.title, body: offsetLabel(task.reminderOffsetMinutes) },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
    }
  }
}

// Reprograma TODOS los recordatorios desde cero cada vez que cambian las
// tareas: se borra lo que había agendado y se vuelve a calcular con los
// datos actuales. Así nunca quedan duplicados y las fechas anuales saltan
// solas al siguiente año la próxima vez que se sincroniza.
export async function syncAllReminders(tasks, nextOccurrenceFn) {
  const withReminder = tasks.filter((t) => t.reminder && (t.reminderTime || t.reminderOffsetMinutes));
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch (e) {
    return false;
  }
  if (withReminder.length === 0) return true;

  const granted = await ensureNotificationPermission();
  if (!granted) return false;

  for (const task of withReminder) {
    const nextIso = task.type === 'yearly' ? nextOccurrenceFn(task.date) : task.date;
    try {
      await scheduleOne(task, nextIso);
    } catch (e) {
      // seguir con las demás aunque una falle
    }
  }
  return true;
}
