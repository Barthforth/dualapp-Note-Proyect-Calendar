import AsyncStorage from '@react-native-async-storage/async-storage';

const NOTES_KEY = '@dualapp_notes';
const TASKS_KEY = '@dualapp_tasks';
const ACTIVITIES_KEY = '@dualapp_activities';
const PROFILE_KEY = '@dualapp_profile';

const DEFAULT_PROFILE = {
  name: '',
  birthday: null, // 'MM-DD', sin año
  pinEnabled: false,
  pinHash: null,
  projectReminderEnabled: false,
  projectReminderTime: '22:00',
};

export async function loadNotes() {
  try {
    const raw = await AsyncStorage.getItem(NOTES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export async function saveNotes(notes) {
  try {
    await AsyncStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch (e) {
    // noop
  }
}

export async function loadTasks() {
  try {
    const raw = await AsyncStorage.getItem(TASKS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export async function saveTasks(tasks) {
  try {
    await AsyncStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  } catch (e) {
    // noop
  }
}

export async function loadActivities() {
  try {
    const raw = await AsyncStorage.getItem(ACTIVITIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export async function saveActivities(activities) {
  try {
    await AsyncStorage.setItem(ACTIVITIES_KEY, JSON.stringify(activities));
  } catch (e) {
    // noop
  }
}

export async function loadProfile() {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...JSON.parse(raw) } : { ...DEFAULT_PROFILE };
  } catch (e) {
    return { ...DEFAULT_PROFILE };
  }
}

export async function saveProfile(profile) {
  try {
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch (e) {
    // noop
  }
}

// Borra absolutamente todo (usado por "Olvidé mi PIN"): notas, agenda,
// proyecto/actividad y el perfil/PIN. No hay forma de deshacer esto.
export async function clearAllData() {
  try {
    await AsyncStorage.multiRemove([NOTES_KEY, TASKS_KEY, ACTIVITIES_KEY, PROFILE_KEY]);
  } catch (e) {
    // noop
  }
}
