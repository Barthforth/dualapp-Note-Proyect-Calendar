import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, WEEKDAY_INITIALS, NEON_PURPLE, NEON_PURPLE_GLOW, NEON_RED, NEON_RED_GLOW } from '../theme';
import { loadActivities, saveActivities } from '../storage';
import AppModal from '../components/AppModal';
import Toast from '../components/Toast';

const FREQS = [
  { key: 'daily', label: 'Diario' },
  { key: 'custom', label: 'Días específicos' },
];

const MESES_ABR = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoFromDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayISO() {
  return isoFromDate(new Date());
}

function addDaysIso(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + n);
  return isoFromDate(date);
}

function weekdayMonFirst(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const js = new Date(y, m - 1, d).getDay(); // 0=domingo
  return (js + 6) % 7; // 0=lunes ... 6=domingo
}

function getWeekStart(iso) {
  const wd = weekdayMonFirst(iso);
  return addDaysIso(iso, -wd);
}

function getWeekDates(weekStart) {
  return Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i));
}

function formatDayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES_ABR[m - 1]}`;
}

function formatRangeLabel(weekStart) {
  const weekEnd = addDaysIso(weekStart, 6);
  const [y1, m1, d1] = weekStart.split('-').map(Number);
  const [y2, m2, d2] = weekEnd.split('-').map(Number);
  if (m1 === m2 && y1 === y2) {
    return `${d1} - ${d2} ${MESES_ABR[m1 - 1]} ${y1}`;
  }
  return `${d1} ${MESES_ABR[m1 - 1]} - ${d2} ${MESES_ABR[m2 - 1]} ${y2}`;
}

// Estado de una celda día para una actividad concreta.
// 'done' solo se marca a mano. Si el día ya terminó y no se marcó como
// hecho, se considera 'missed' automáticamente (sin necesidad de tocarlo).
function cellState(activity, iso, today) {
  if (iso < activity.startDate) return 'inactive';
  const wd = weekdayMonFirst(iso);
  const applies = activity.frequency === 'daily' || activity.days.includes(wd);
  if (!applies) return 'inactive';
  const rec = activity.completions ? activity.completions[iso] : null;
  const isDone = rec === true || rec === 'done'; // 'done' string = datos antiguos
  if (isDone) return 'done';
  if (iso > today) return 'future';
  if (iso < today) return 'missed';
  return 'pending';
}

function weekProgress(activity, weekDates, today) {
  let counted = 0;
  let done = 0;
  weekDates.forEach((iso) => {
    const st = cellState(activity, iso, today);
    if (st === 'done' || st === 'missed' || st === 'pending') {
      counted += 1;
      if (st === 'done') done += 1;
    }
  });
  return { done, counted };
}

// Racha: días aplicables consecutivos marcados como hechos, contando hacia
// atrás desde hoy. El día de hoy no rompe la racha si aún está pendiente
// (no ha terminado el día); los días que no aplican (inactive) se saltan
// sin romperla tampoco.
function computeStreak(activity, today) {
  let streak = 0;
  let iso = today;
  let first = true;
  while (iso >= activity.startDate) {
    const state = cellState(activity, iso, today);
    if (first && state === 'pending') {
      first = false;
      iso = addDaysIso(iso, -1);
      continue;
    }
    first = false;
    if (state === 'inactive') {
      iso = addDaysIso(iso, -1);
      continue;
    }
    if (state === 'done') {
      streak += 1;
      iso = addDaysIso(iso, -1);
      continue;
    }
    break;
  }
  return streak;
}

// Porcentaje de cumplimiento semana a semana (últimas `weeksCount` semanas
// incluyendo la actual), para la gráfica simple de la actividad.
function weeklyStatsForActivity(activity, today, weeksCount = 8) {
  const thisWeekStart = getWeekStart(today);
  const weeks = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const ws = addDaysIso(thisWeekStart, -7 * i);
    const dates = getWeekDates(ws);
    const prog = weekProgress(activity, dates, today);
    const pct = prog.counted > 0 ? Math.round((prog.done / prog.counted) * 100) : null;
    weeks.push({ weekStart: ws, done: prog.done, counted: prog.counted, pct });
  }
  return weeks;
}

// Gráfica de barras simple (sin librerías externas) con el % de cumplimiento
// semanal de una actividad.
function WeeklyChart({ activity, today }) {
  const weeks = useMemo(() => weeklyStatsForActivity(activity, today, 8), [activity, today]);
  return (
    <View style={styles.chartWrap}>
      {weeks.map((w, idx) => {
        const hasData = w.pct !== null;
        const barHeight = hasData ? Math.max(4, Math.round((w.pct / 100) * 90)) : 4;
        return (
          <View key={idx} style={styles.chartCol}>
            <Text style={styles.chartPct}>{hasData ? `${w.pct}%` : '—'}</Text>
            <View style={styles.chartBarTrack}>
              <View
                style={[
                  styles.chartBarFill,
                  { height: barHeight },
                  !hasData && styles.chartBarFillEmpty,
                ]}
              />
            </View>
            <Text style={styles.chartLabel}>{formatDayLabel(w.weekStart)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function ActivitiesScreen() {
  const [activities, setActivities] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [frequency, setFrequency] = useState('daily');
  const [days, setDays] = useState([]);

  const [confirmFinish, setConfirmFinish] = useState(null); // actividad a finalizar, o null
  const [successFinish, setSuccessFinish] = useState(null); // nombre finalizado, o null
  const [confirmDay, setConfirmDay] = useState(null); // { activityId, activityName, iso } o null
  const [successDay, setSuccessDay] = useState(null); // { activityName, iso } o null
  const [toast, setToast] = useState({ visible: false, message: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alertMsg, setAlertMsg] = useState(null); // { title, message } o null

  const [tab, setTab] = useState('active'); // 'active' | 'history'
  const [statsFor, setStatsFor] = useState(null); // actividad activa cuya gráfica se muestra, o null
  const [confirmDeleteHistory, setConfirmDeleteHistory] = useState(null); // actividad del historial a borrar, o null

  const [, forceTick] = useState(0);
  const today = todayISO();
  const currentWeekStart = useMemo(() => getWeekStart(today), [today]);
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const activeActivities = useMemo(() => activities.filter((a) => !a.finished), [activities]);
  const finishedActivities = useMemo(
    () =>
      activities
        .filter((a) => a.finished)
        .sort((a, b) => (b.finishedAt || '').localeCompare(a.finishedAt || '')),
    [activities]
  );

  useEffect(() => {
    (async () => {
      const stored = await loadActivities();
      setActivities(stored);
    })();
  }, []);

  // Vuelve a renderizar cada minuto para que, si cruza la medianoche
  // mientras la pantalla sigue abierta, el estado "no hecho" automático
  // se actualice sin que el usuario tenga que hacer nada.
  useEffect(() => {
    const id = setInterval(() => forceTick((t) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const persist = useCallback(async (next) => {
    setActivities(next);
    await saveActivities(next);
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
    setName('');
    const n = new Date();
    setDay(String(n.getDate()));
    setMonth(String(n.getMonth() + 1));
    setYear(String(n.getFullYear()));
    setFrequency('daily');
    setDays([]);
  }

  function openNew() {
    resetForm();
    setModalVisible(true);
  }

  function openEdit(activity) {
    setEditingId(activity.id);
    setName(activity.name);
    const [y, m, d] = activity.startDate.split('-');
    setYear(y);
    setMonth(String(Number(m)));
    setDay(String(Number(d)));
    setFrequency(activity.frequency);
    setDays(activity.days || []);
    setModalVisible(true);
  }

  function toggleDay(idx) {
    setDays((prev) => (prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort((a, b) => a - b)));
  }

  function handleSave() {
    if (!name.trim()) {
      showAlert('Falta el nombre', 'Escribe el nombre de la tarea.');
      return;
    }
    const y = Number(year), m = Number(month), d = Number(day);
    if (!y || !m || !d) {
      showAlert('Fecha incompleta', 'Revisa la fecha de inicio.');
      return;
    }
    if (frequency === 'custom' && days.length === 0) {
      showAlert('Elige al menos un día', 'Selecciona en qué días se hará esta tarea.');
      return;
    }
    const startDate = `${y}-${pad(m)}-${pad(d)}`;

    if (editingId) {
      const next = activities.map((a) =>
        a.id === editingId
          ? { ...a, name: name.trim(), startDate, frequency, days: frequency === 'custom' ? days : [] }
          : a
      );
      persist(next);
      showToast('Actualizado');
    } else {
      persist([
        ...activities,
        {
          id: Date.now().toString(),
          name: name.trim(),
          startDate,
          frequency,
          days: frequency === 'custom' ? days : [],
          completions: {},
          finished: false,
          createdAt: new Date().toISOString(),
        },
      ]);
      showToast('Guardado');
    }
    setModalVisible(false);
  }

  function confirmFinishProject() {
    if (!confirmFinish) return;
    const finishedName = confirmFinish.name;
    const next = activities.map((a) =>
      a.id === confirmFinish.id ? { ...a, finished: true, finishedAt: new Date().toISOString() } : a
    );
    persist(next);
    setConfirmFinish(null);
    setSuccessFinish(finishedName);
  }

  function handleDelete() {
    setConfirmDelete(true);
  }

  function doDelete() {
    persist(activities.filter((a) => a.id !== editingId));
    setConfirmDelete(false);
    setModalVisible(false);
    showToast('Eliminado');
  }

  function reactivateActivity(activity) {
    const next = activities.map((a) => (a.id === activity.id ? { ...a, finished: false, finishedAt: null } : a));
    persist(next);
    showToast('Actualizado');
  }

  function doDeleteHistory() {
    if (!confirmDeleteHistory) return;
    persist(activities.filter((a) => a.id !== confirmDeleteHistory.id));
    setConfirmDeleteHistory(null);
    showToast('Eliminado');
  }

  function markDayDone(activityId, iso) {
    const next = activities.map((a) => {
      if (a.id !== activityId) return a;
      const completions = { ...(a.completions || {}) };
      completions[iso] = true;
      return { ...a, completions };
    });
    persist(next);
  }

  // Toca una celda del día para pedir confirmación antes de marcarla como
  // hecha. Una vez confirmada y marcada, queda fija: ya no se puede quitar.
  function toggleCell(activity, iso) {
    const state = cellState(activity, iso, today);
    if (state === 'inactive' || state === 'future' || state === 'done') return;
    setConfirmDay({ activityId: activity.id, activityName: activity.name, iso });
  }

  function confirmDayCompletion() {
    if (!confirmDay) return;
    markDayDone(confirmDay.activityId, confirmDay.iso);
    setSuccessDay({ activityName: confirmDay.activityName, iso: confirmDay.iso });
    setConfirmDay(null);
  }

  function goPrevWeek() {
    setWeekStart((w) => addDaysIso(w, -7));
  }
  function goNextWeek() {
    setWeekStart((w) => addDaysIso(w, 7));
  }

  return (
    <View style={styles.container}>
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'active' && styles.tabBtnActive]}
          onPress={() => setTab('active')}
        >
          <Ionicons name="checkbox" size={16} color={tab === 'active' ? '#fff' : COLORS.textDim} />
          <Text style={[styles.tabBtnText, tab === 'active' && styles.tabBtnTextActive]}>Activos</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'history' && styles.tabBtnActive]}
          onPress={() => setTab('history')}
        >
          <Ionicons name="time" size={16} color={tab === 'history' ? '#fff' : COLORS.textDim} />
          <Text style={[styles.tabBtnText, tab === 'history' && styles.tabBtnTextActive]}>Historial</Text>
        </TouchableOpacity>
      </View>

      {tab === 'active' ? (
        <>
          <View style={styles.weekHeader}>
            <TouchableOpacity onPress={goPrevWeek} style={styles.weekNavBtn}>
              <Ionicons name="chevron-back" size={20} color={COLORS.primaryLight} />
            </TouchableOpacity>
            <View style={{ alignItems: 'center' }}>
              <Text style={styles.weekHeaderText}>{formatRangeLabel(weekStart)}</Text>
              {weekStart !== currentWeekStart && (
                <TouchableOpacity onPress={() => setWeekStart(currentWeekStart)}>
                  <Text style={styles.todayLink}>Ir a esta semana</Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity onPress={goNextWeek} style={styles.weekNavBtn}>
              <Ionicons name="chevron-forward" size={20} color={COLORS.primaryLight} />
            </TouchableOpacity>
          </View>

          {activeActivities.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="checkbox-outline" size={48} color={COLORS.textDim} />
              <Text style={styles.emptyText}>Aún no tienes deberes</Text>
              <Text style={styles.emptySub}>Toca + para crear el primero</Text>
            </View>
          ) : (
            <FlatList
              data={activeActivities}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
              renderItem={({ item }) => {
                const prog = weekProgress(item, weekDates, today);
                const streak = computeStreak(item, today);
                return (
                  <View style={styles.card}>
                    <View style={styles.cardTopRow}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <View style={styles.cardTopRight}>
                        <Text style={styles.progressText}>
                          {prog.done}/{prog.counted}
                        </Text>
                        <TouchableOpacity onPress={() => setStatsFor(item)} hitSlop={8}>
                          <Ionicons name="bar-chart-outline" size={16} color={COLORS.textDim} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setConfirmFinish(item)} hitSlop={8}>
                          <Ionicons name="flag-outline" size={16} color={COLORS.textDim} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => openEdit(item)} hitSlop={8}>
                          <Ionicons name="pencil-outline" size={16} color={COLORS.textDim} />
                        </TouchableOpacity>
                      </View>
                    </View>
                    <View style={styles.cardSubRow}>
                      <Text style={styles.cardSub}>
                        {item.frequency === 'daily' ? 'Todos los días' : item.days.map((d) => WEEKDAY_INITIALS[d]).join(' · ')}
                      </Text>
                      {streak > 0 && (
                        <View style={styles.streakBadge}>
                          <Ionicons name="flame" size={12} color={NEON_PURPLE} />
                          <Text style={styles.streakText}>{streak}</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.weekGrid}>
                      {weekDates.map((iso, idx) => {
                        const state = cellState(item, iso, today);
                        const dimmed = state === 'inactive' || state === 'future';
                        // Un día ya confirmado como hecho queda fijo: no se puede tocar de nuevo.
                        const locked = dimmed || state === 'done';
                        return (
                          <TouchableOpacity
                            key={iso}
                            disabled={locked}
                            onPress={() => toggleCell(item, iso)}
                            style={styles.dayCol}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.dayColLabel, dimmed && styles.dayColLabelDim]}>
                              {WEEKDAY_INITIALS[idx]}
                            </Text>
                            <View
                              style={[
                                styles.markOuter,
                                state === 'done' && styles.markOuterDone,
                                state === 'missed' && styles.markOuterMissed,
                              ]}
                            >
                              <View
                                style={[
                                  styles.markInner,
                                  state === 'done' && styles.markInnerDone,
                                  state === 'missed' && styles.markInnerMissed,
                                ]}
                              >
                                {state === 'done' && <Ionicons name="checkmark" size={14} color="#fff" />}
                                {state === 'missed' && <Ionicons name="close" size={14} color="#fff" />}
                              </View>
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                );
              }}
            />
          )}

          <TouchableOpacity style={styles.fab} onPress={openNew} activeOpacity={0.85}>
            <Ionicons name="add" size={28} color="#fff" />
          </TouchableOpacity>
        </>
      ) : finishedActivities.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="time-outline" size={48} color={COLORS.textDim} />
          <Text style={styles.emptyText}>Sin proyectos finalizados</Text>
          <Text style={styles.emptySub}>Lo que finalices aparecerá aquí</Text>
        </View>
      ) : (
        <FlatList
          data={finishedActivities}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTopRow}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <View style={styles.cardTopRight}>
                  <TouchableOpacity onPress={() => reactivateActivity(item)} hitSlop={8}>
                    <Ionicons name="refresh-outline" size={16} color={COLORS.textDim} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setConfirmDeleteHistory(item)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={styles.cardSub}>
                {item.finishedAt ? `Finalizado el ${formatDayLabel(isoFromDate(new Date(item.finishedAt)))}` : 'Finalizado'}
              </Text>
            </View>
          )}
        />
      )}

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalWrap}>
          <ScrollView style={styles.modalCard} contentContainerStyle={{ paddingBottom: 20 }}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.modalCancel}>Cancelar</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{editingId ? 'Editar tarea' : 'Nueva tarea'}</Text>
              <TouchableOpacity onPress={handleSave}>
                <Text style={styles.modalSave}>Guardar</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.inputTitle}
              placeholder="Nombre de la tarea"
              placeholderTextColor={COLORS.textDim}
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.label}>Fecha de inicio</Text>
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

            <Text style={styles.label}>Frecuencia</Text>
            <View style={styles.typeRow}>
              {FREQS.map((f) => (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.typeChip, frequency === f.key && styles.typeChipActive]}
                  onPress={() => setFrequency(f.key)}
                >
                  <Text style={[styles.typeChipText, frequency === f.key && styles.typeChipTextActive]}>{f.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {frequency === 'custom' && (
              <>
                <Text style={styles.label}>Días</Text>
                <View style={styles.dayRow}>
                  {WEEKDAY_INITIALS.map((d, idx) => (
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
        visible={!!confirmFinish}
        variant="confirm"
        title={`Confirmación de finalización de proyecto${confirmFinish ? ` (${confirmFinish.name})` : ''}`}
        message="Se marcará como completado y saldrá de tu lista activa."
        cancelLabel="Cancelar"
        confirmLabel="Aceptar"
        onCancel={() => setConfirmFinish(null)}
        onConfirm={confirmFinishProject}
      />

      <AppModal
        visible={!!successFinish}
        variant="success"
        title="¡Perfecto!"
        message={successFinish ? `Finalizaste "${successFinish}"` : ''}
        closeLabel="Genial"
        onClose={() => setSuccessFinish(null)}
      />

      <AppModal
        visible={!!confirmDay}
        variant="confirm"
        title={confirmDay ? `Confirmación de tarea completada (${confirmDay.activityName})` : ''}
        message={confirmDay ? `¿Marcar el ${WEEKDAY_INITIALS[weekdayMonFirst(confirmDay.iso)]} ${formatDayLabel(confirmDay.iso)} como hecho?` : ''}
        cancelLabel="Cancelar"
        confirmLabel="Aceptar"
        onCancel={() => setConfirmDay(null)}
        onConfirm={confirmDayCompletion}
      />

      <AppModal
        visible={!!successDay}
        variant="success"
        title="¡Perfecto!"
        message={successDay ? `Completaste "${successDay.activityName}" el ${formatDayLabel(successDay.iso)}` : ''}
        closeLabel="Genial"
        onClose={() => setSuccessDay(null)}
      />

      <AppModal
        visible={confirmDelete}
        variant="confirm"
        title="Eliminar tarea"
        message="¿Eliminar esta tarea?"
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

      <AppModal
        visible={!!confirmDeleteHistory}
        variant="confirm"
        title="Eliminar del historial"
        message={confirmDeleteHistory ? `¿Eliminar "${confirmDeleteHistory.name}" del historial? Esto no se puede deshacer.` : ''}
        cancelLabel="Cancelar"
        confirmLabel="Eliminar"
        onCancel={() => setConfirmDeleteHistory(null)}
        onConfirm={doDeleteHistory}
      />

      <Modal visible={!!statsFor} transparent animationType="fade" onRequestClose={() => setStatsFor(null)}>
        <View style={styles.statsBackdrop}>
          <View style={styles.statsCard}>
            <Text style={styles.statsTitle} numberOfLines={1}>
              {statsFor ? statsFor.name : ''}
            </Text>
            <Text style={styles.statsSub}>Cumplimiento semanal</Text>
            {statsFor && <WeeklyChart activity={statsFor} today={today} />}
            <TouchableOpacity style={styles.statsCloseBtn} onPress={() => setStatsFor(null)} activeOpacity={0.85}>
              <Text style={styles.statsCloseText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Toast visible={toast.visible} message={toast.message} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  tabBtn: {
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
  tabBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  tabBtnText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600' },
  tabBtnTextActive: { color: '#fff' },
  cardSubRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: NEON_PURPLE_GLOW,
    borderRadius: 10,
    paddingVertical: 2,
    paddingHorizontal: 7,
    gap: 3,
  },
  streakText: { color: NEON_PURPLE, fontSize: 11, fontWeight: '800' },
  statsBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  statsCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statsTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  statsSub: {
    color: COLORS.textDim,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  statsCloseBtn: { backgroundColor: COLORS.primary, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 16 },
  statsCloseText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  chartWrap: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 150 },
  chartCol: { flex: 1, alignItems: 'center' },
  chartPct: { color: COLORS.primaryLight, fontSize: 9, fontWeight: '700', marginBottom: 4 },
  chartBarTrack: {
    width: 14,
    height: 90,
    borderRadius: 7,
    backgroundColor: COLORS.surface,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chartBarFill: {
    width: '100%',
    backgroundColor: NEON_PURPLE,
    borderRadius: 7,
  },
  chartBarFillEmpty: { backgroundColor: COLORS.border },
  chartLabel: { color: COLORS.textDim, fontSize: 8, marginTop: 6, textAlign: 'center' },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  weekNavBtn: { padding: 8 },
  weekHeaderText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  todayLink: { color: COLORS.primaryLight, fontSize: 11, fontWeight: '600', marginTop: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  emptyText: { color: COLORS.text, fontSize: 16, fontWeight: '600', marginTop: 12 },
  emptySub: { color: COLORS.textDim, fontSize: 13, marginTop: 4, textAlign: 'center' },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTopRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1, marginRight: 8 },
  progressText: { color: COLORS.primaryLight, fontSize: 12, fontWeight: '700' },
  cardSub: { color: COLORS.textDim, fontSize: 12, marginTop: 3 },
  weekGrid: { flexDirection: 'row' },
  dayCol: { flex: 1, alignItems: 'center' },
  dayColLabel: { color: COLORS.textDim, fontSize: 10, fontWeight: '700', marginBottom: 6 },
  dayColLabelDim: { color: COLORS.border },
  markOuter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  markOuterDone: { backgroundColor: NEON_PURPLE_GLOW, borderColor: 'transparent' },
  markOuterMissed: { backgroundColor: NEON_RED_GLOW, borderColor: 'transparent' },
  markInner: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  markInnerDone: {
    backgroundColor: NEON_PURPLE,
    shadowColor: NEON_PURPLE,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  markInnerMissed: {
    backgroundColor: NEON_RED,
    shadowColor: NEON_RED,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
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
    width: 40,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  dayText: { color: COLORS.textDim, fontSize: 11, fontWeight: '700' },
  dayTextActive: { color: '#fff' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 8 },
  deleteText: { color: COLORS.danger, fontSize: 14, fontWeight: '600', marginLeft: 6 },
});
