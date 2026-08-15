import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  SectionList,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, TASK_COLORS, WEEKDAYS, EVENT_ICONS, HOLIDAY_COLOR } from '../theme';
import { loadTasks, saveTasks } from '../storage';
import { getHolidaysForYear } from '../holidays';
import Toast from '../components/Toast';
import AppModal from '../components/AppModal';
import { syncAllReminders } from '../notifications';
import { getValidAccessToken, fetchAllCalendarEvents } from '../googleCalendar';
const TYPES = [
  { key: 'daily', label: 'Diario' },
  { key: 'weekly', label: 'Días' },
  { key: 'date', label: 'Fecha' },
  { key: 'yearly', label: 'Cada año' },
];

// Opciones de "avísame antes" para tareas con fecha/hora concreta.
const OFFSET_PRESETS = [
  { minutes: 10, label: '10 min antes' },
  { minutes: 30, label: '30 min antes' },
  { minutes: 60, label: '1 hora antes' },
  { minutes: 1440, label: '1 día antes' },
];

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const DEFAULT_ICON = EVENT_ICONS[0].icon;

// Color fijo para distinguir a simple vista los eventos que vienen de
// Google Calendar (son de solo lectura, no tareas propias de la app).
const GOOGLE_COLOR = '#4285F4';

function pad(n) {
  return String(n).padStart(2, '0');
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateLabel(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${meses[m - 1]} ${y}`;
}

// Convierte un ISO a índice de día de semana con lunes=0 ... domingo=6,
// que es la misma convención usada por el array WEEKDAYS/days de las tareas.
function weekdayMonFirst(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const js = new Date(y, m - 1, d).getDay(); // 0=domingo
  return (js + 6) % 7;
}

// Compara solo mes y día (para cumpleaños/aniversarios que se repiten cada año).
function sameMonthDay(dateISO, iso) {
  if (!dateISO || !iso) return false;
  return dateISO.slice(5) === iso.slice(5);
}

// Próxima ocurrencia (este año o el siguiente) de una fecha anual, a partir de "today".
function nextOccurrence(dateISO, today) {
  const t = today || todayISO();
  const [, mm, dd] = dateISO.split('-');
  const thisYear = `${t.slice(0, 4)}-${mm}-${dd}`;
  if (thisYear >= t) return thisYear;
  const nextYear = `${Number(t.slice(0, 4)) + 1}-${mm}-${dd}`;
  return nextYear;
}

function itemsForDate(tasks, iso) {
  const wd = weekdayMonFirst(iso);
  return tasks.filter(
    (t) =>
      (t.type === 'date' && t.date === iso) ||
      (t.type === 'weekly' && t.days.includes(wd)) ||
      (t.type === 'yearly' && sameMonthDay(t.date, iso))
  );
}

// --- Eventos sincronizados de Google Calendar ---

// Los eventos de Google traen "start" como { date: 'YYYY-MM-DD' } si son
// de todo el día, o { dateTime: 'YYYY-MM-DDTHH:mm:ssZ' } si tienen hora.
function isoFromGoogleDate(startOrEnd) {
  if (!startOrEnd) return null;
  if (startOrEnd.date) return startOrEnd.date;
  if (startOrEnd.dateTime) return startOrEnd.dateTime.slice(0, 10);
  return null;
}

function timeFromGoogleDateTime(startOrEnd) {
  if (!startOrEnd || !startOrEnd.dateTime) return null;
  const d = new Date(startOrEnd.dateTime);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function normalizeGoogleEvent(ev) {
  const iso = isoFromGoogleDate(ev.start);
  if (!iso) return null;
  return {
    id: `g-${ev.id}`,
    title: ev.summary || '(Sin título)',
    iso,
    time: timeFromGoogleDateTime(ev.start),
    color: ev._calendarColor || GOOGLE_COLOR,
    icon: 'logo-google',
    isGoogleEvent: true,
  };
}

function googleItemsForDate(events, iso) {
  return events.filter((e) => e.iso === iso);
}

// Próximas fechas especiales (Navidad, Día de las madres, etc.) desde hoy
// en adelante, mirando este año y el siguiente para no perder las que
// caen a inicios de enero.
function getUpcomingHolidays(today) {
  const year = Number(today.slice(0, 4));
  const thisYear = getHolidaysForYear(year);
  const nextYear = getHolidaysForYear(year + 1);
  const all = [...Object.entries(thisYear), ...Object.entries(nextYear)].map(([iso, h]) => ({
    id: iso,
    iso,
    name: h.name,
    icon: h.icon,
    isHoliday: true,
  }));
  return all.filter((h) => h.iso >= today).sort((a, b) => (a.iso < b.iso ? -1 : 1));
}

function buildMonthGrid(year, month) {
  const firstOfMonth = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekdayJS = firstOfMonth.getDay();
  const firstWeekdayMon = (firstWeekdayJS + 6) % 7;
  const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstWeekdayMon; i++) {
    cells.push({ key: `p${i}`, day: daysInPrevMonth - firstWeekdayMon + 1 + i, inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ key: `d${d}`, day: d, inMonth: true, iso: `${year}-${pad(month)}-${pad(d)}` });
  }
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ key: `n${nextDay}`, day: nextDay, inMonth: false });
    nextDay++;
  }
  return cells;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// --- Cuenta regresiva ---

function buildTargetDate(iso, time) {
  const [y, m, d] = iso.split('-').map(Number);
  if (time) {
    const [hh, mm] = time.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  }
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

// Diferencia calendario-consciente entre "now" y "target" en años, meses,
// días, horas y minutos (como una calculadora de edad, pero al revés).
function diffBreakdown(now, target) {
  let years = target.getFullYear() - now.getFullYear();
  let months = target.getMonth() - now.getMonth();
  let days = target.getDate() - now.getDate();
  let hours = target.getHours() - now.getHours();
  let minutes = target.getMinutes() - now.getMinutes();

  if (minutes < 0) {
    minutes += 60;
    hours -= 1;
  }
  if (hours < 0) {
    hours += 24;
    days -= 1;
  }
  if (days < 0) {
    const prevMonthLastDay = new Date(target.getFullYear(), target.getMonth(), 0).getDate();
    days += prevMonthLastDay;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }
  return { years, months, days, hours, minutes };
}

function getCountdown(iso, time) {
  const now = new Date();
  const target = buildTargetDate(iso, time);
  if (target <= now) {
    return iso === todayISO() ? { today: true } : { past: true };
  }
  return diffBreakdown(now, target);
}

function Countdown({ iso, time }) {
  const cd = getCountdown(iso, time);
  if (cd.today) return <Text style={styles.countdownToday}>¡Es hoy!</Text>;
  if (cd.past) return <Text style={styles.countdownPast}>Ya pasó</Text>;
  const units = [
    { v: cd.years, l: 'años' },
    { v: cd.months, l: 'meses' },
    { v: cd.days, l: 'días' },
    { v: cd.hours, l: 'h' },
    { v: cd.minutes, l: 'min' },
  ];
  return (
    <View style={styles.countdownRow}>
      {units.map((u, idx) => (
        <View key={idx} style={styles.countdownBox}>
          <Text style={styles.countdownNum}>{u.v}</Text>
          <Text style={styles.countdownLabel}>{u.l}</Text>
        </View>
      ))}
    </View>
  );
}

export default function AgendaScreen() {
  const [tasks, setTasks] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState('daily');
  const [days, setDays] = useState([]);
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [hour, setHour] = useState('');
  const [minute, setMinute] = useState('');
  const [color, setColor] = useState(TASK_COLORS[0].value);
  const [icon, setIcon] = useState(DEFAULT_ICON);
  const [reminder, setReminder] = useState(false);
  const [reminderHour, setReminderHour] = useState(''); // diario/días: hora absoluta
  const [reminderMinute, setReminderMinute] = useState('');
  const [reminderOffset, setReminderOffset] = useState(30); // fecha/cada año: minutos antes del evento

  const [viewMode, setViewMode] = useState('calendar');
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState(todayISO());

  const [, forceTick] = useState(0);
  const [toast, setToast] = useState({ visible: false, message: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alertMsg, setAlertMsg] = useState(null); // { title, message } o null

  const [googleEvents, setGoogleEvents] = useState([]);
  const [googleAvailable, setGoogleAvailable] = useState(false);
  const [googleSyncing, setGoogleSyncing] = useState(false);

  useEffect(() => {
    (async () => {
      const stored = await loadTasks();
      setTasks(stored);
    })();
  }, []);

  // Refresca la cuenta regresiva cada minuto mientras la pantalla está abierta.
  useEffect(() => {
    const id = setInterval(() => forceTick((t) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  // Cada vez que cambian las tareas, reprograma todos los recordatorios
  // locales desde cero (evita duplicados y "salta" las anuales al año que sigue).
  useEffect(() => {
    syncAllReminders(tasks, (dateISO) => nextOccurrence(dateISO, todayISO())).catch(() => {});
  }, [tasks]);

  // Trae los eventos de Google Calendar (si el usuario ya conectó su cuenta
  // desde Perfil). Si no hay conexión, simplemente no muestra nada extra:
  // la agenda local sigue funcionando igual que siempre.
  const syncGoogleEvents = useCallback(async () => {
    const token = await getValidAccessToken();
    if (!token) {
      setGoogleAvailable(false);
      setGoogleEvents([]);
      return;
    }
    setGoogleAvailable(true);
    try {
      const rangeStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const rangeEnd = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();
    const items = await fetchAllCalendarEvents(token, rangeStart, rangeEnd);
      setGoogleEvents(items.map(normalizeGoogleEvent).filter(Boolean));
    } catch (e) {
      // Falla silenciosa: la agenda local no debe romperse por un problema de red o de la API.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Se ejecuta cada vez que se entra a la pestaña de Agenda (el componente
  // se monta de nuevo al cambiar de pestaña), así que si el usuario acaba
  // de conectar su cuenta en Perfil, aquí se refleja sin pasos extra.
  useEffect(() => {
    syncGoogleEvents();
  }, [syncGoogleEvents]);

  async function handleGoogleSyncPress() {
    if (!googleAvailable) {
      showAlert(
        'Google Calendar',
        'Conecta tu cuenta desde Perfil y seguridad (ícono de engranaje) para ver aquí tus eventos.'
      );
      return;
    }
    setGoogleSyncing(true);
    await syncGoogleEvents();
    setGoogleSyncing(false);
    showToast('Sincronizado con Google Calendar');
  }

  const persist = useCallback(async (next) => {
    setTasks(next);
    await saveTasks(next);
  }, []);

  function showToast(message) {
    setToast({ visible: true, message });
    setTimeout(() => setToast({ visible: false, message: '' }), 1800);
  }

  function showAlert(title, message) {
    setAlertMsg({ title, message });
  }

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setType('daily');
    setDays([]);
    const n = new Date();
    setDay(String(n.getDate()));
    setMonth(String(n.getMonth() + 1));
    setYear(String(n.getFullYear()));
    setHour('');
    setMinute('');
    setColor(TASK_COLORS[0].value);
    setIcon(DEFAULT_ICON);
    setReminder(false);
    setReminderHour('');
    setReminderMinute('');
    setReminderOffset(30);
  }

  function openNew(prefillIso) {
    resetForm();
    if (prefillIso) {
      const [y, m, d] = prefillIso.split('-');
      setType('date');
      setYear(y);
      setMonth(String(Number(m)));
      setDay(String(Number(d)));
    }
    setModalVisible(true);
  }

  function openEdit(task) {
    setEditingId(task.id);
    setTitle(task.title);
    setType(task.type);
    setDays(task.days || []);
    if (task.date) {
      const [y, m, d] = task.date.split('-');
      setYear(y);
      setMonth(String(Number(m)));
      setDay(String(Number(d)));
    }
    if (task.time) {
      const [hh, mm] = task.time.split(':');
      setHour(hh);
      setMinute(mm);
    } else {
      setHour('');
      setMinute('');
    }
    setColor(task.color);
    setIcon(task.icon || DEFAULT_ICON);
    setReminder(!!task.reminder);
    if (task.reminderTime) {
      const [rh, rm] = task.reminderTime.split(':');
      setReminderHour(rh);
      setReminderMinute(rm);
    } else {
      setReminderHour('');
      setReminderMinute('');
    }
    setReminderOffset(task.reminderOffsetMinutes || 30);
    setModalVisible(true);
  }

  function toggleDay(idx) {
    setDays((prev) => (prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort((a, b) => a - b)));
  }

  function handleSave() {
    if (!title.trim()) {
      showAlert('Falta el título', 'Escribe un nombre para la tarea.');
      return;
    }
    let dateISO = null;
    let timeStr = null;
    if (type === 'date' || type === 'yearly') {
      const y = Number(year), m = Number(month), d = Number(day);
      if (!y || !m || !d) {
        showAlert('Fecha incompleta', 'Revisa día, mes y año.');
        return;
      }
      dateISO = `${y}-${pad(m)}-${pad(d)}`;

      if (hour.trim() !== '') {
        const hh = Number(hour);
        const mm = minute.trim() === '' ? 0 : Number(minute);
        if (Number.isNaN(hh) || hh < 0 || hh > 23 || Number.isNaN(mm) || mm < 0 || mm > 59) {
          showAlert('Hora inválida', 'La hora debe ser 0-23 y los minutos 0-59.');
          return;
        }
        timeStr = `${pad(hh)}:${pad(mm)}`;
      }
    }
    if (type === 'weekly' && days.length === 0) {
      showAlert('Elige al menos un día', 'Selecciona en qué días se repite.');
      return;
    }

    const needsAbsoluteTime = type === 'daily' || type === 'weekly';
    const isDated = type === 'date' || type === 'yearly';
    // En fecha/cada año el recordatorio solo tiene sentido si el evento
    // tiene hora (si no, no hay un momento exacto del cual "antes").
    const reminderEffective = reminder && (needsAbsoluteTime || (isDated && timeStr));

    let reminderTimeStr = null;
    if (reminderEffective && needsAbsoluteTime) {
      if (reminderHour.trim() === '') {
        showAlert('Falta la hora', 'Elige a qué hora quieres el recordatorio.');
        return;
      }
      const rh = Number(reminderHour);
      const rm = reminderMinute.trim() === '' ? 0 : Number(reminderMinute);
      if (Number.isNaN(rh) || rh < 0 || rh > 23 || Number.isNaN(rm) || rm < 0 || rm > 59) {
        showAlert('Hora inválida', 'La hora del recordatorio debe ser 0-23 y los minutos 0-59.');
        return;
      }
      reminderTimeStr = `${pad(rh)}:${pad(rm)}`;
    }

    const base = {
      title: title.trim(),
      type,
      color,
      icon,
      days: type === 'weekly' ? days : [],
      date: isDated ? dateISO : null,
      time: isDated ? timeStr : null,
      reminder: reminderEffective,
      reminderTime: reminderEffective && needsAbsoluteTime ? reminderTimeStr : null,
      reminderOffsetMinutes: reminderEffective && isDated ? reminderOffset : null,
    };

    if (editingId) {
      const next = tasks.map((t) => (t.id === editingId ? { ...t, ...base } : t));
      persist(next);
      showToast('Actualizado');
    } else {
      persist([...tasks, { id: Date.now().toString(), createdAt: new Date().toISOString(), ...base }]);
      showToast('Guardado');
    }
    setModalVisible(false);
  }

  function handleDelete() {
    setConfirmDelete(true);
  }

  function doDelete() {
    persist(tasks.filter((t) => t.id !== editingId));
    setConfirmDelete(false);
    setModalVisible(false);
    showToast('Eliminado');
  }

  function goPrevMonth() {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const holidaysMap = useMemo(() => getHolidaysForYear(viewYear), [viewYear]);
  const monthGrid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const monthRows = useMemo(() => chunk(monthGrid, 7), [monthGrid]);
  const today = todayISO();

  const upcomingHolidays = useMemo(() => getUpcomingHolidays(today), [today]);
  const upcomingGoogleEvents = useMemo(
    () => googleEvents.filter((e) => e.iso >= today).sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0)),
    [googleEvents, today]
  );

  const sections = useMemo(() => {
    const daily = tasks.filter((t) => t.type === 'daily');
    const weekly = tasks.filter((t) => t.type === 'weekly');
    const dated = tasks
      .filter((t) => t.type === 'date' || t.type === 'yearly')
      .map((t) => ({ ...t, _displayIso: t.type === 'yearly' ? nextOccurrence(t.date, today) : t.date }))
      .sort((a, b) => (a._displayIso < b._displayIso ? -1 : a._displayIso > b._displayIso ? 1 : 0));

    const out = [];
    if (daily.length) out.push({ title: 'Tareas diarias', data: daily });
    if (weekly.length) out.push({ title: 'Esta semana', data: weekly });
    if (dated.length) out.push({ title: 'Fechas importantes', data: dated });
    if (upcomingGoogleEvents.length) out.push({ title: 'Google Calendar', data: upcomingGoogleEvents });
    if (upcomingHolidays.length) out.push({ title: 'Fechas especiales', data: upcomingHolidays });
    return out;
  }, [tasks, upcomingHolidays, upcomingGoogleEvents, today]);

  const selectedDateHoliday = holidaysMap[selectedDate];
  const selectedDateItems = [
    ...itemsForDate(tasks, selectedDate),
    ...googleItemsForDate(googleEvents, selectedDate),
  ];

  return (
    <View style={styles.container}>
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, viewMode === 'calendar' && styles.modeBtnActive]}
          onPress={() => setViewMode('calendar')}
        >
          <Ionicons name="calendar" size={16} color={viewMode === 'calendar' ? '#fff' : COLORS.textDim} />
          <Text style={[styles.modeBtnText, viewMode === 'calendar' && styles.modeBtnTextActive]}>Calendario</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, viewMode === 'list' && styles.modeBtnActive]}
          onPress={() => setViewMode('list')}
        >
          <Ionicons name="list" size={16} color={viewMode === 'list' ? '#fff' : COLORS.textDim} />
          <Text style={[styles.modeBtnText, viewMode === 'list' && styles.modeBtnTextActive]}>Lista</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleGoogleSyncPress} style={styles.googleSyncBtn} activeOpacity={0.8}>
          <Ionicons
            name={googleAvailable ? 'sync' : 'logo-google'}
            size={17}
            color={googleAvailable ? COLORS.primaryLight : COLORS.textDim}
          />
        </TouchableOpacity>
      </View>

      {viewMode === 'calendar' ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
          <View style={styles.calHeader}>
            <TouchableOpacity onPress={goPrevMonth} style={styles.calNavBtn}>
              <Ionicons name="chevron-back" size={20} color={COLORS.primaryLight} />
            </TouchableOpacity>
            <Text style={styles.calHeaderText}>
              {MONTH_NAMES[viewMonth - 1]} {viewYear}
            </Text>
            <TouchableOpacity onPress={goNextMonth} style={styles.calNavBtn}>
              <Ionicons name="chevron-forward" size={20} color={COLORS.primaryLight} />
            </TouchableOpacity>
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((d) => (
              <Text key={d} style={styles.weekdayLabel}>
                {d}
              </Text>
            ))}
          </View>

          {monthRows.map((row, rIdx) => (
            <View key={rIdx} style={styles.calRow}>
              {row.map((cell) => {
                const isSelected = cell.inMonth && cell.iso === selectedDate;
                const isToday = cell.inMonth && cell.iso === today;
                const holiday = cell.inMonth ? holidaysMap[cell.iso] : null;
                const dayItems = cell.inMonth
                  ? [...itemsForDate(tasks, cell.iso), ...googleItemsForDate(googleEvents, cell.iso)]
                  : [];
                return (
                  <View key={cell.key} style={styles.dayCellOuter}>
                    <TouchableOpacity
                      disabled={!cell.inMonth}
                      activeOpacity={0.7}
                      onPress={() => setSelectedDate(cell.iso)}
                      style={[
                        styles.dayBubble,
                        isSelected && styles.dayBubbleSelected,
                        isToday && !isSelected && styles.dayBubbleToday,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNum,
                          !cell.inMonth && styles.dayNumMuted,
                          isSelected && styles.dayNumSelected,
                        ]}
                      >
                        {cell.day}
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.dayMarksRow}>
                      {holiday && <Ionicons name={holiday.icon} size={10} color={HOLIDAY_COLOR} />}
                      {dayItems.slice(0, 3).map((it, idx) => (
                        <View key={idx} style={[styles.miniDot, { backgroundColor: it.color }]} />
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}

          <View style={styles.dayPanel}>
            <Text style={styles.dayPanelDate}>{formatDateLabel(selectedDate)}</Text>

            {selectedDateHoliday && (
              <View style={styles.holidayBanner}>
                <Ionicons name={selectedDateHoliday.icon} size={16} color={HOLIDAY_COLOR} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.holidayBannerText}>{selectedDateHoliday.name}</Text>
                  <Countdown iso={selectedDate} time={null} />
                </View>
              </View>
            )}

            {selectedDateItems.length === 0 ? (
              <Text style={styles.dayPanelEmpty}>Sin tareas para este día</Text>
            ) : (
              selectedDateItems.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.card}
                  onPress={() =>
                    item.isGoogleEvent
                      ? showToast('Evento de Google Calendar (solo lectura)')
                      : openEdit(item)
                  }
                  activeOpacity={0.8}
                >
                  <View style={[styles.iconBadge, { backgroundColor: item.color }]}>
                    <Ionicons name={item.icon || DEFAULT_ICON} size={14} color="#1a1522" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>
                      {item.title}
                      {(item.type === 'date' || item.type === 'yearly' || item.isGoogleEvent) && item.time
                        ? ` · ${item.time}`
                        : ''}
                    </Text>
                    {(item.type === 'date' || item.type === 'yearly') && (
                      <Countdown iso={selectedDate} time={item.time} />
                    )}
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>
        </ScrollView>
      ) : sections.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="calendar-outline" size={48} color={COLORS.textDim} />
          <Text style={styles.emptyText}>Tu agenda está vacía</Text>
          <Text style={styles.emptySub}>Toca + para añadir una tarea o fecha</Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
          renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
          renderItem={({ item }) =>
            item.isHoliday ? (
              <View style={styles.card}>
                <View style={[styles.iconBadge, { backgroundColor: HOLIDAY_COLOR }]}>
                  <Ionicons name={item.icon} size={14} color="#1a1522" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.name}</Text>
                  <Text style={styles.cardSub}>{formatDateLabel(item.iso)}</Text>
                  <Countdown iso={item.iso} time={null} />
                </View>
              </View>
            ) : item.isGoogleEvent ? (
              <TouchableOpacity
                style={styles.card}
                onPress={() => showToast('Evento de Google Calendar (solo lectura)')}
                activeOpacity={0.8}
              >
                <View style={[styles.iconBadge, { backgroundColor: item.color }]}>
                  <Ionicons name={item.icon} size={14} color="#1a1522" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardSub}>
                    {formatDateLabel(item.iso)}
                    {item.time ? ` · ${item.time}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.card} onPress={() => openEdit(item)} activeOpacity={0.8}>
                <View style={[styles.iconBadge, { backgroundColor: item.color }]}>
                  <Ionicons name={item.icon || DEFAULT_ICON} size={14} color="#1a1522" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  {item.type === 'weekly' && (
                    <Text style={styles.cardSub}>{item.days.map((d) => WEEKDAYS[d]).join(' · ')}</Text>
                  )}
                  {(item.type === 'date' || item.type === 'yearly') && (
                    <>
                      <Text style={styles.cardSub}>
                        {formatDateLabel(item._displayIso || item.date)}
                        {item.time ? ` · ${item.time}` : ''}
                        {item.type === 'yearly' ? ' · cada año' : ''}
                      </Text>
                      <Countdown iso={item._displayIso || item.date} time={item.time} />
                    </>
                  )}
                </View>
              </TouchableOpacity>
            )
          }
        />
      )}

      <TouchableOpacity
        style={styles.fab}
        onPress={() => openNew(viewMode === 'calendar' ? selectedDate : null)}
        activeOpacity={0.85}
      >
        <Ionicons name="add" size={28} color="#fff" />
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalWrap}>
          <ScrollView style={styles.modalCard} contentContainerStyle={{ paddingBottom: 20 }}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.modalCancel}>Cancelar</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{editingId ? 'Editar' : 'Nueva tarea'}</Text>
              <TouchableOpacity onPress={handleSave}>
                <Text style={styles.modalSave}>Guardar</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.inputTitle}
              placeholder="¿Qué tienes que hacer?"
              placeholderTextColor={COLORS.textDim}
              value={title}
              onChangeText={setTitle}
            />

            <Text style={styles.label}>Tipo</Text>
            <View style={styles.typeRow}>
              {TYPES.map((t) => (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.typeChip, type === t.key && styles.typeChipActive]}
                  onPress={() => setType(t.key)}
                >
                  <Text style={[styles.typeChipText, type === t.key && styles.typeChipTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {type === 'weekly' && (
              <>
                <Text style={styles.label}>Días de la semana</Text>
                <View style={styles.dayRow}>
                  {WEEKDAYS.map((d, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.dayCircle, days.includes(idx) && styles.dayCircleActive]}
                      onPress={() => toggleDay(idx)}
                    >
                      <Text style={[styles.dayText, days.includes(idx) && styles.dayTextActive]}>{d}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {(type === 'date' || type === 'yearly') && (
              <>
                <Text style={styles.label}>{type === 'yearly' ? 'Fecha (se repite cada año)' : 'Fecha'}</Text>
                <View style={styles.dateRow}>
                  <TextInput
                    style={styles.dateInput}
                    placeholder="DD"
                    placeholderTextColor={COLORS.textDim}
                    keyboardType="number-pad"
                    maxLength={2}
                    value={day}
                    onChangeText={setDay}
                  />
                  <TextInput
                    style={styles.dateInput}
                    placeholder="MM"
                    placeholderTextColor={COLORS.textDim}
                    keyboardType="number-pad"
                    maxLength={2}
                    value={month}
                    onChangeText={setMonth}
                  />
                  <TextInput
                    style={[styles.dateInput, { flex: 1.4 }]}
                    placeholder="AAAA"
                    placeholderTextColor={COLORS.textDim}
                    keyboardType="number-pad"
                    maxLength={4}
                    value={year}
                    onChangeText={setYear}
                  />
                </View>

                <Text style={styles.label}>Hora (opcional)</Text>
                <View style={styles.dateRow}>
                  <TextInput
                    style={styles.dateInput}
                    placeholder="HH"
                    placeholderTextColor={COLORS.textDim}
                    keyboardType="number-pad"
                    maxLength={2}
                    value={hour}
                    onChangeText={setHour}
                  />
                  <TextInput
                    style={styles.dateInput}
                    placeholder="MM"
                    placeholderTextColor={COLORS.textDim}
                    keyboardType="number-pad"
                    maxLength={2}
                    value={minute}
                    onChangeText={setMinute}
                  />
                  <View style={{ flex: 1.4 }} />
                </View>
              </>
            )}

            <Text style={styles.label}>Recordatorio</Text>
            {(type === 'date' || type === 'yearly') && hour.trim() === '' ? (
              <Text style={styles.reminderHint}>Agrega una hora arriba para poder programar un recordatorio.</Text>
            ) : (
              <>
                <TouchableOpacity
                  style={[styles.reminderToggle, reminder && styles.reminderToggleActive]}
                  onPress={() => setReminder((r) => !r)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={reminder ? 'notifications' : 'notifications-outline'}
                    size={16}
                    color={reminder ? '#fff' : COLORS.textDim}
                  />
                  <Text style={[styles.reminderToggleText, reminder && styles.reminderToggleTextActive]}>
                    {reminder ? 'Recordarme activado' : 'Avisarme antes'}
                  </Text>
                </TouchableOpacity>

                {reminder && (type === 'daily' || type === 'weekly') && (
                  <>
                    <Text style={styles.label}>Hora del recordatorio</Text>
                    <View style={styles.dateRow}>
                      <TextInput
                        style={styles.dateInput}
                        placeholder="HH"
                        placeholderTextColor={COLORS.textDim}
                        keyboardType="number-pad"
                        maxLength={2}
                        value={reminderHour}
                        onChangeText={setReminderHour}
                      />
                      <TextInput
                        style={styles.dateInput}
                        placeholder="MM"
                        placeholderTextColor={COLORS.textDim}
                        keyboardType="number-pad"
                        maxLength={2}
                        value={reminderMinute}
                        onChangeText={setReminderMinute}
                      />
                      <View style={{ flex: 1.4 }} />
                    </View>
                  </>
                )}

                {reminder && (type === 'date' || type === 'yearly') && (
                  <>
                    <Text style={styles.label}>Avísame</Text>
                    <View style={styles.typeRow}>
                      {OFFSET_PRESETS.map((op) => (
                        <TouchableOpacity
                          key={op.minutes}
                          style={[styles.typeChip, reminderOffset === op.minutes && styles.typeChipActive]}
                          onPress={() => setReminderOffset(op.minutes)}
                        >
                          <Text
                            style={[styles.typeChipText, reminderOffset === op.minutes && styles.typeChipTextActive]}
                          >
                            {op.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </>
            )}

            <Text style={styles.label}>Ícono</Text>
            <View style={styles.iconRow}>
              {EVENT_ICONS.map((ic) => (
                <TouchableOpacity
                  key={ic.key}
                  style={[styles.iconOption, icon === ic.icon && styles.iconOptionActive]}
                  onPress={() => setIcon(ic.icon)}
                >
                  <Ionicons name={ic.icon} size={18} color={icon === ic.icon ? '#fff' : COLORS.textDim} />
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Color</Text>
            <View style={styles.colorRow}>
              {TASK_COLORS.map((c) => (
                <TouchableOpacity
                  key={c.value}
                  style={[styles.colorCircle, { backgroundColor: c.value }, color === c.value && styles.colorCircleActive]}
                  onPress={() => setColor(c.value)}
                />
              ))}
            </View>

            {editingId && (
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
                <Text style={styles.deleteText}>Eliminar</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <AppModal
        visible={confirmDelete}
        variant="confirm"
        title="Eliminar tarea"
        message="¿Eliminar esta tarea de la agenda?"
        cancelLabel="Cancelar"
        confirmLabel="Eliminar"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={doDelete}
      />

      <AppModal
        visible={!!alertMsg}
        variant="alert"
        title={alertMsg ? alertMsg.title : ''}
        message={alertMsg ? alertMsg.message : ''}
        closeLabel="Entendido"
        onClose={() => setAlertMsg(null)}
      />

      <Toast visible={toast.visible} message={toast.message} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  modeRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    flex: 1,
    gap: 6,
  },
  modeBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  modeBtnText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600' },
  modeBtnTextActive: { color: '#fff' },
  googleSyncBtn: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  emptyText: { color: COLORS.text, fontSize: 16, fontWeight: '600', marginTop: 12 },
  emptySub: { color: COLORS.textDim, fontSize: 13, marginTop: 4, textAlign: 'center' },
  sectionHeader: {
    color: COLORS.primaryLight,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 18,
    marginBottom: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardTitle: { color: COLORS.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  cardSub: { color: COLORS.textDim, fontSize: 12, marginTop: 3 },
  countdownRow: { flexDirection: 'row', marginTop: 8, gap: 6 },
  countdownBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
    alignItems: 'center',
    minWidth: 36,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  countdownNum: { color: COLORS.primaryLight, fontSize: 13, fontWeight: '800' },
  countdownLabel: { color: COLORS.textDim, fontSize: 8, marginTop: 1, textTransform: 'uppercase' },
  countdownToday: { color: COLORS.primaryLight, fontSize: 12, fontWeight: '700', marginTop: 6 },
  countdownPast: { color: COLORS.textDim, fontSize: 12, fontWeight: '600', marginTop: 6 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.primary,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },

  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  calNavBtn: { padding: 8 },
  calHeaderText: { color: COLORS.text, fontSize: 16, fontWeight: '700', textTransform: 'capitalize' },
  weekdayRow: { flexDirection: 'row', marginBottom: 6 },
  weekdayLabel: { width: '14.2857%', textAlign: 'center', color: COLORS.textDim, fontSize: 11, fontWeight: '700' },
  calRow: { flexDirection: 'row' },
  dayCellOuter: { width: '14.2857%', alignItems: 'center', marginBottom: 6 },
  dayBubble: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayBubbleSelected: { backgroundColor: COLORS.primary },
  dayBubbleToday: { borderWidth: 1, borderColor: COLORS.primaryLight },
  dayNum: { color: COLORS.text, fontSize: 13, fontWeight: '600' },
  dayNumMuted: { color: COLORS.border },
  dayNumSelected: { color: '#fff' },
  dayMarksRow: { flexDirection: 'row', height: 12, marginTop: 3, gap: 2, alignItems: 'center' },
  miniDot: { width: 5, height: 5, borderRadius: 2.5 },

  dayPanel: {
    marginTop: 16,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dayPanelDate: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 10, textTransform: 'capitalize' },
  dayPanelEmpty: { color: COLORS.textDim, fontSize: 13 },
  holidayBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  holidayBannerText: { color: HOLIDAY_COLOR, fontSize: 13, fontWeight: '700' },

  modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  modalCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '85%',
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  modalCancel: { color: COLORS.textDim, fontSize: 15 },
  modalSave: { color: COLORS.primaryLight, fontSize: 15, fontWeight: '700' },
  inputTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '600',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: 10,
    marginBottom: 18,
  },
  label: {
    color: COLORS.textDim,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  typeRow: { flexDirection: 'row', marginBottom: 18 },
  typeChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  typeChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  typeChipText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600' },
  typeChipTextActive: { color: '#fff' },
  dayRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18 },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  dayText: { color: COLORS.textDim, fontSize: 13, fontWeight: '700' },
  dayTextActive: { color: '#fff' },
  reminderHint: {
    color: COLORS.textDim,
    fontSize: 12,
    fontStyle: 'italic',
    marginBottom: 18,
  },
  reminderToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 18,
    gap: 6,
  },
  reminderToggleActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  reminderToggleText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600' },
  reminderToggleTextActive: { color: '#fff' },
  dateRow: { flexDirection: 'row', marginBottom: 18 },
  dateInput: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: 10,
    marginRight: 10,
  },
  iconRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 18, gap: 10 },
  iconOption: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOptionActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  colorCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    marginRight: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorCircleActive: { borderColor: '#fff' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 8 },
  deleteText: { color: COLORS.danger, fontSize: 14, fontWeight: '600', marginLeft: 6 },
});