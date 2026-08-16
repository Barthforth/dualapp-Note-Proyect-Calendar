import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

// Recordatorios locales (no son push reales, no necesitan servidor).
// Si algo aqui falla lo ignoramos en silencio para que nunca tumbe la app.

const AGENDA_SOURCE = 'agenda';
const PROJECT_SOURCE = 'project';

// Los canales de Android no se pueden modificar despues de creados: si hay
// que cambiar sonido o importancia, se crea uno nuevo con otro id.
const CHANNEL_ID = 'dualapp-avisos-v2';

// Antelaciones automaticas (en dias) para toda fecha importante de la Agenda,
// y hora a la que se envian.
const PROXIMITY_DAYS = [7, 1];
const PROXIMITY_HOUR = 9;
const PROXIMITY_MINUTE = 0;

// Cuantos dias hacia adelante dejamos programado el aviso nocturno de Proyecto.
const PROJECT_DAYS_AHEAD = 14;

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
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Avisos de la app',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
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

function isoFromDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Convierte el indice usado en la app (lunes=0 ... domingo=6) al que espera
// expo-notifications (domingo=1 ... sabado=7).
function toExpoWeekday(mondayFirstIdx) {
  return ((mondayFirstIdx + 1) % 7) + 1;
}

function weekdayMonFirst(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const js = new Date(y, m - 1, d).getDay();
  return (js + 6) % 7;
}

// Cancela solo las notificaciones de un origen concreto, para que Agenda y
// Proyecto no se borren entre si. Con includeUntagged tambien limpia las que
// no llevan origen, que son las que dejaron versiones anteriores de la app.
async function cancelBySource(source, includeUntagged = false) {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      const data = (item.content && item.content.data) || {};
      if (data.source === source || (includeUntagged && !data.source)) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
    return true;
  } catch (e) {
    return false;
  }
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
  // Diario/dias: hora absoluta a la que se quiere el aviso, se repite sola.
  if (task.type === 'daily' || task.type === 'weekly') {
    const [hour, minute] = task.reminderTime.split(':').map(Number);
    if (task.type === 'daily') {
      await Notifications.scheduleNotificationAsync({
        content: { title: task.title, body: 'Tarea diaria en tu agenda', data: { source: AGENDA_SOURCE } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: CHANNEL_ID,
        },
      });
      return;
    }
    for (const d of task.days || []) {
      await Notifications.scheduleNotificationAsync({
        content: { title: task.title, body: 'Tarea de hoy en tu agenda', data: { source: AGENDA_SOURCE } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: toExpoWeekday(d),
          hour,
          minute,
          channelId: CHANNEL_ID,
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
        content: {
          title: task.title,
          body: offsetLabel(task.reminderOffsetMinutes),
          data: { source: AGENDA_SOURCE },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          channelId: CHANNEL_ID,
        },
      });
    }
  }
}

// Avisos automaticos de proximidad: toda fecha importante o anual avisa una
// semana y un dia antes por la mañana, aunque no tenga recordatorio propio.
async function scheduleProximity(task, nextOccurrenceIso) {
  if (!nextOccurrenceIso) return;
  const [y, m, d] = nextOccurrenceIso.split('-').map(Number);
  for (const daysBefore of PROXIMITY_DAYS) {
    const when = new Date(y, m - 1, d - daysBefore, PROXIMITY_HOUR, PROXIMITY_MINUTE, 0);
    if (when.getTime() <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: task.title,
        body: daysBefore === 1 ? 'Es mañana' : `Faltan ${daysBefore} días`,
        data: { source: AGENDA_SOURCE },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: CHANNEL_ID,
      },
    });
  }
}

// Reprograma los recordatorios de Agenda desde cero cada vez que cambian las
// tareas. Asi nunca quedan duplicados y las fechas anuales saltan solas al
// siguiente año la proxima vez que se sincroniza.
export async function syncAllReminders(tasks, nextOccurrenceFn) {
  const ok = await cancelBySource(AGENDA_SOURCE, true);
  if (!ok) return false;

  const withReminder = tasks.filter((t) => t.reminder && (t.reminderTime || t.reminderOffsetMinutes));
  const dated = tasks.filter((t) => t.type === 'date' || t.type === 'yearly');
  if (withReminder.length === 0 && dated.length === 0) return true;

  const granted = await ensureNotificationPermission();
  if (!granted) return false;

  for (const task of withReminder) {
    const nextIso = task.type === 'yearly' ? nextOccurrenceFn(task.date) : task.date;
    try {
      await scheduleOne(task, nextIso);
    } catch (e) {
      // seguir con las demas aunque una falle
    }
  }

  for (const task of dated) {
    const nextIso = task.type === 'yearly' ? nextOccurrenceFn(task.date) : task.date;
    try {
      await scheduleProximity(task, nextIso);
    } catch (e) {
      // seguir con las demas aunque una falle
    }
  }
  return true;
}

// --- Aviso nocturno de tareas pendientes (Proyecto) ---

function activityAppliesOn(activity, iso) {
  if (iso < activity.startDate) return false;
  if (activity.frequency === 'daily') return true;
  return (activity.days || []).includes(weekdayMonFirst(iso));
}

function isDoneOn(activity, iso) {
  const rec = activity.completions ? activity.completions[iso] : null;
  return rec === true || rec === 'done';
}

function countPending(activities, iso) {
  return activities.filter((a) => activityAppliesOn(a, iso) && !isDoneOn(a, iso)).length;
}

// Las notificaciones locales no pueden "decidir" al dispararse, asi que
// dejamos programados los proximos dias por adelantado y recalculamos todo
// cada vez que cambian las actividades o los ajustes del perfil.
export async function syncProjectReminders(activities, profile) {
  const ok = await cancelBySource(PROJECT_SOURCE);
  if (!ok) return false;
  if (!profile || !profile.projectReminderEnabled || !profile.projectReminderTime) return true;

  const active = (activities || []).filter((a) => !a.finished);
  if (active.length === 0) return true;

  const [hour, minute] = profile.projectReminderTime.split(':').map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return false;

  const granted = await ensureNotificationPermission();
  if (!granted) return false;

  const base = new Date();
  for (let i = 0; i < PROJECT_DAYS_AHEAD; i++) {
    const when = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, hour, minute, 0);
    if (when.getTime() <= Date.now()) continue;
    const pending = countPending(active, isoFromDate(when));
    if (pending === 0) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Tareas pendientes',
          body: pending === 1 ? 'Te falta 1 tarea por marcar hoy' : `Te faltan ${pending} tareas por marcar hoy`,
          data: { source: PROJECT_SOURCE },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          channelId: CHANNEL_ID,
        },
      });
    } catch (e) {
      // seguir con los demas dias aunque uno falle
    }
  }
  return true;
}

// Utilidad de depuracion: lista lo que hay programado ahora mismo.
export async function debugListScheduled() {
  try {
    const list = await Notifications.getAllScheduledNotificationsAsync();
    console.log('NOTIFICACIONES PROGRAMADAS >>>', list.length);
    list.forEach((n) => {
      const t = n.trigger || {};
      const when = t.date ? new Date(t.date).toLocaleString() : JSON.stringify(t);
      const src = (n.content.data || {}).source || 'sin-origen';
      console.log(` - [${src}] ${n.content.title} | ${n.content.body} | ${when}`);
    });
    return list;
  } catch (e) {
    console.log('NO SE PUDO LEER >>>', e.message);
    return [];
  }
}