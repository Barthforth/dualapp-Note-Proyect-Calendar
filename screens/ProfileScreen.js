import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, TASK_COLORS, EVENT_ICONS } from '../theme';
import { loadProfile, saveProfile, loadTasks, saveTasks, loadActivities } from '../storage';import { hashPin } from '../security';
import { syncProjectReminders } from '../notifications';
import {
  useGoogleAuthRequest,
  saveTokens,
  clearTokens,
  isGoogleConnected,
} from '../googleCalendar';
import AppModal from '../components/AppModal';
import PinPad from '../components/PinPad';
import Toast from '../components/Toast';
const BIRTHDAY_ICON = EVENT_ICONS.find((i) => i.key === 'birthday').icon;
function pad(n) {
  return String(n).padStart(2, '0');
}
// Crea/actualiza/quita la tarea anual del cumpleaños del usuario en la
// Agenda, marcada con isProfileBirthday para poder encontrarla de nuevo
// sin duplicarla.
function syncBirthdayTask(tasks, name, mm, dd) {
  const withoutBirthday = tasks.filter((t) => !t.isProfileBirthday);
  if (!mm || !dd) return withoutBirthday;
  const year = new Date().getFullYear();
  const existing = tasks.find((t) => t.isProfileBirthday);
  const task = {
    id: existing ? existing.id : `birthday-${Date.now()}`,
    createdAt: existing ? existing.createdAt : new Date().toISOString(),
    title: name.trim() ? `Cumpleaños de ${name.trim()}` : 'Mi cumpleaños',
    type: 'yearly',
    color: TASK_COLORS[0].value,
    icon: BIRTHDAY_ICON,
    days: [],
    date: `${year}-${pad(mm)}-${pad(dd)}`,
    time: null,
    reminder: false,
    reminderTime: null,
    reminderOffsetMinutes: null,
    isProfileBirthday: true,
  };
  return [...withoutBirthday, task];
}
export default function ProfileScreen({ visible, onClose }) {
  const [profile, setProfile] = useState(null);
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [wasNamed, setWasNamed] = useState(false);
  const [pinFlow, setPinFlow] = useState(null); // null | 'create-enter' | 'create-confirm' | 'change-enter' | 'change-confirm'
  const [flowDigits, setFlowDigits] = useState('');
  const [pendingPin, setPendingPin] = useState('');
  const [flowError, setFlowError] = useState(false);
  const [confirmDisablePin, setConfirmDisablePin] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '' });
  const [alertMsg, setAlertMsg] = useState(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [projectReminder, setProjectReminder] = useState(false);
  const [projectHour, setProjectHour] = useState('22');
  const [projectMinute, setProjectMinute] = useState('00');
  const [request, response, promptAsync] = useGoogleAuthRequest();
  useEffect(() => {
    if (!visible) return;
    (async () => {
      const p = await loadProfile();
      setProfile(p);
      setName(p.name || '');
      setWasNamed(!!p.name);
      setProjectReminder(!!p.projectReminderEnabled);
      const [ph, pm] = (p.projectReminderTime || '22:00').split(':');
      setProjectHour(ph);
      setProjectMinute(pm);
      if (p.birthday) {
        const [mm, dd] = p.birthday.split('-');
        setMonth(String(Number(mm)));
        setDay(String(Number(dd)));
      } else {
        setMonth('');
        setDay('');
      }
      setPinFlow(null);
      setFlowDigits('');
      setPendingPin('');
      setFlowError(false);
      const connected = await isGoogleConnected();
      setGoogleConnected(connected);
    })();
  }, [visible]);
  useEffect(() => {
    if (flowDigits.length !== 4 || !pinFlow) return;
    if (pinFlow === 'create-enter' || pinFlow === 'change-enter') {
      setPendingPin(flowDigits);
      setFlowDigits('');
      setPinFlow(pinFlow === 'create-enter' ? 'create-confirm' : 'change-confirm');
      return;
    }
    // pinFlow es '*-confirm'
    if (flowDigits !== pendingPin) {
      setFlowError(true);
      setTimeout(() => {
        setFlowDigits('');
        setPendingPin('');
        setFlowError(false);
        setPinFlow(pinFlow === 'create-confirm' ? 'create-enter' : 'change-enter');
        showAlert('Los PIN no coinciden', 'Vuelve a escribirlo desde el inicio.');
      }, 400);
      return;
    }
    (async () => {
      const hash = await hashPin(flowDigits);
      const nextProfile = { ...profile, pinEnabled: true, pinHash: hash };
      setProfile(nextProfile);
      await saveProfile(nextProfile);
      const wasCreate = pinFlow === 'create-confirm';
      setPinFlow(null);
      setFlowDigits('');
      setPendingPin('');
      showToast(wasCreate ? 'PIN activado' : 'PIN actualizado');
    })();
    // Solo debe reaccionar a cada dígito nuevo; pinFlow/pendingPin/profile
    // se leen con su valor más reciente dentro del efecto a propósito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowDigits]);
  // Reacciona al resultado del login de Google (se dispara cuando vuelve
  // de la pantalla de consentimiento). Solo depende de "response" a propósito:
  // request/promptAsync cambian de identidad entre renders sin que eso
  // signifique que hay un nuevo resultado que procesar.
  useEffect(() => {
    if (!response) return;
    if (response.type === 'success') {
      (async () => {
        setGoogleBusy(true);
        try {
          // El proveedor de Google ya canjeo el codigo por los tokens.
          const auth = response.authentication;
          if (!auth || !auth.accessToken) throw new Error('Sin tokens');
          await saveTokens(auth);
          setGoogleConnected(true);
          showToast('Conectado con Google Calendar');
        } catch (e) {
          showAlert('No se pudo conectar', 'Intenta de nuevo en unos segundos.');
        } finally {
          setGoogleBusy(false);
        }
      })();
    } else if (response.type === 'error') {
      showAlert('No se pudo conectar', 'Google devolvió un error. Intenta de nuevo.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);
  function showToast(message) {
    setToast({ visible: true, message });
    setTimeout(() => setToast({ visible: false, message: '' }), 1800);
  }
  function showAlert(title, message) {
    setAlertMsg({ title, message });
  }
  function handleFlowPress(d) {
    if (flowError || flowDigits.length >= 4) return;
    setFlowDigits((prev) => prev + d);
  }
  function handleFlowDelete() {
    if (flowError) return;
    setFlowDigits((prev) => prev.slice(0, -1));
  }
  function startCreatePin() {
    setPinFlow('create-enter');
    setFlowDigits('');
    setPendingPin('');
  }
  function startChangePin() {
    setPinFlow('change-enter');
    setFlowDigits('');
    setPendingPin('');
  }
  function cancelPinFlow() {
    setPinFlow(null);
    setFlowDigits('');
    setPendingPin('');
    setFlowError(false);
  }
  function confirmDisablePinYes() {
    const nextProfile = { ...profile, pinEnabled: false, pinHash: null };
    setProfile(nextProfile);
    saveProfile(nextProfile);
    setConfirmDisablePin(false);
    showToast('Actualizado');
  }
  function handleConnectGoogle() {
    promptAsync();
  }
  async function handleDisconnectGoogle() {
    await clearTokens();
    setGoogleConnected(false);
    showToast('Desconectado de Google Calendar');
  }
  async function handleSaveProfile() {
    if (!name.trim()) {
      showAlert('Falta el nombre', 'Escribe cómo quieres que te llame la app.');
      return;
    }
    const d = day.trim() === '' ? null : Number(day);
    const m = month.trim() === '' ? null : Number(month);
    if ((d && !m) || (!d && m)) {
      showAlert('Fecha incompleta', 'Escribe día y mes, o deja ambos vacíos.');
      return;
    }
    if (d && (d < 1 || d > 31)) {
      showAlert('Día inválido', 'El día debe estar entre 1 y 31.');
      return;
    }
    if (m && (m < 1 || m > 12)) {
      showAlert('Mes inválido', 'El mes debe estar entre 1 y 12.');
      return;
    }
    let projectReminderTime = profile.projectReminderTime || '22:00';
    if (projectReminder) {
      const ph = Number(projectHour);
      const pm = projectMinute.trim() === '' ? 0 : Number(projectMinute);
      if (Number.isNaN(ph) || ph < 0 || ph > 23 || Number.isNaN(pm) || pm < 0 || pm > 59) {
        showAlert('Hora inválida', 'La hora del aviso debe ser 0-23 y los minutos 0-59.');
        return;
      }
      projectReminderTime = `${pad(ph)}:${pad(pm)}`;
    }
    const birthday = d && m ? `${pad(m)}-${pad(d)}` : null;
    const nextProfile = {
      ...profile,
      name: name.trim(),
      birthday,
      projectReminderEnabled: projectReminder,
      projectReminderTime,
    };
    setProfile(nextProfile);
    await saveProfile(nextProfile);
    const tasks = await loadTasks();
    const nextTasks = syncBirthdayTask(tasks, name, m, d);
    await saveTasks(nextTasks);
    const storedActivities = await loadActivities();
    await syncProjectReminders(storedActivities, nextProfile);
    showToast(wasNamed ? 'Actualizado' : 'Guardado');
    onClose();
  }
  if (!profile) {
    return (
      <Modal visible={visible} transparent animationType="fade">
        <View style={styles.modalWrap} />
      </Modal>
    );
  }
  const pinTitle =
    pinFlow === 'create-enter'
      ? 'Crea tu PIN'
      : pinFlow === 'create-confirm'
      ? 'Confirma tu PIN'
      : pinFlow === 'change-enter'
      ? 'Nuevo PIN'
      : 'Confirma el nuevo PIN';
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalWrap}>
        <ScrollView style={styles.modalCard} contentContainerStyle={{ paddingBottom: 20 }}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.modalCancel}>Cerrar</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Perfil y seguridad</Text>
            <TouchableOpacity onPress={handleSaveProfile}>
              <Text style={styles.modalSave}>Guardar</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.label}>Nombre</Text>
          <TextInput
            style={styles.input}
            placeholder="¿Cómo te llamas?"
            placeholderTextColor={COLORS.textDim}
            value={name}
            onChangeText={setName}
          />
          <Text style={styles.label}>Fecha de nacimiento (sin año)</Text>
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
            <View style={{ flex: 1.4 }} />
          </View>
          <Text style={styles.hint}>Se agrega solo como recordatorio anual en tu Agenda.</Text>
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>Seguridad</Text>
          {pinFlow ? (
            <View style={styles.pinFlowWrap}>
              <Text style={styles.pinFlowTitle}>{pinTitle}</Text>
              <PinPad digits={flowDigits} onPress={handleFlowPress} onDelete={handleFlowDelete} error={flowError} />
              <TouchableOpacity onPress={cancelPinFlow} style={{ marginTop: 8 }}>
                <Text style={styles.cancelFlowText}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <TouchableOpacity
                style={[styles.reminderToggle, profile.pinEnabled && styles.reminderToggleActive]}
                onPress={() => (profile.pinEnabled ? setConfirmDisablePin(true) : startCreatePin())}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={profile.pinEnabled ? 'lock-closed' : 'lock-open-outline'}
                  size={16}
                  color={profile.pinEnabled ? '#fff' : COLORS.textDim}
                />
                <Text style={[styles.reminderToggleText, profile.pinEnabled && styles.reminderToggleTextActive]}>
                  {profile.pinEnabled ? 'PIN activado' : 'Activar PIN de 4 dígitos'}
                </Text>
              </TouchableOpacity>
              {profile.pinEnabled && (
                <TouchableOpacity onPress={startChangePin} style={{ marginTop: 12 }}>
                  <Text style={styles.changePinText}>Cambiar PIN</Text>
                </TouchableOpacity>
              )}
            </>
          )}
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>Google Calendar</Text>
          <Text style={styles.hint}>
            Sincroniza (solo lectura) los eventos de tu calendario principal de Google dentro de la Agenda.
          </Text>
          {googleConnected ? (
            <TouchableOpacity
              style={[styles.reminderToggle, styles.reminderToggleActive]}
              onPress={handleDisconnectGoogle}
              activeOpacity={0.8}
            >
              <Ionicons name="checkmark-circle" size={16} color="#fff" />
              <Text style={[styles.reminderToggleText, styles.reminderToggleTextActive]}>
                Conectado · Toca para desconectar
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.reminderToggle}
              onPress={handleConnectGoogle}
              activeOpacity={0.8}
              disabled={!request || googleBusy}
            >
              <Ionicons name="logo-google" size={16} color={COLORS.textDim} />
              <Text style={styles.reminderToggleText}>
                {googleBusy ? 'Conectando...' : 'Conectar con Google Calendar'}
              </Text>
            </TouchableOpacity>
          )}
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>Aviso de tareas pendientes</Text>
          <Text style={styles.hint}>
            Si al llegar la hora quedan tareas del día sin marcar en Proyecto, la app te avisa.
          </Text>
          <TouchableOpacity
            style={[styles.reminderToggle, projectReminder && styles.reminderToggleActive]}
            onPress={() => setProjectReminder((v) => !v)}
            activeOpacity={0.8}
          >
            <Ionicons
              name={projectReminder ? 'notifications' : 'notifications-outline'}
              size={16}
              color={projectReminder ? '#fff' : COLORS.textDim}
            />
            <Text style={[styles.reminderToggleText, projectReminder && styles.reminderToggleTextActive]}>
              {projectReminder ? 'Aviso activado' : 'Activar aviso nocturno'}
            </Text>
          </TouchableOpacity>
          {projectReminder && (
            <>
              <Text style={[styles.label, { marginTop: 14 }]}>Hora del aviso</Text>
              <View style={styles.dateRow}>
                <TextInput
                  style={styles.dateInput}
                  placeholder="HH"
                  placeholderTextColor={COLORS.textDim}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={projectHour}
                  onChangeText={setProjectHour}
                />
                <TextInput
                  style={styles.dateInput}
                  placeholder="MM"
                  placeholderTextColor={COLORS.textDim}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={projectMinute}
                  onChangeText={setProjectMinute}
                />
                <View style={{ flex: 1.4 }} />
              </View>
              <Text style={styles.hint}>Se guarda al tocar "Guardar" arriba.</Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <AppModal
        visible={confirmDisablePin}
        variant="confirm"
        title="Desactivar PIN"
        message="La app quedará sin bloqueo de acceso. ¿Continuar?"
        cancelLabel="Cancelar"
        confirmLabel="Desactivar"
        onCancel={() => setConfirmDisablePin(false)}
        onConfirm={confirmDisablePinYes}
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
    </Modal>
  );
}
const styles = StyleSheet.create({
  modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  modalCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '88%',
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  modalCancel: { color: COLORS.textDim, fontSize: 15 },
  modalSave: { color: COLORS.primaryLight, fontSize: 15, fontWeight: '700' },
  label: {
    color: COLORS.textDim,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  input: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 18,
  },
  dateRow: { flexDirection: 'row', marginBottom: 8 },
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
  hint: { color: COLORS.textDim, fontSize: 11, fontStyle: 'italic', marginBottom: 18 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 8 },
  sectionTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 14, marginTop: 8 },
  reminderToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  reminderToggleActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  reminderToggleText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600' },
  reminderToggleTextActive: { color: '#fff' },
  changePinText: { color: COLORS.primaryLight, fontSize: 13, fontWeight: '700' },
  pinFlowWrap: { alignItems: 'center', paddingVertical: 12 },
  pinFlowTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 20 },
  cancelFlowText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600' },
});