import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, SafeAreaView, AppState, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from './theme';
import { loadProfile } from './storage';
import NotesScreen from './screens/NotesScreen';
import ActivitiesScreen from './screens/ActivitiesScreen';
import AgendaScreen from './screens/AgendaScreen';
import ProfileScreen from './screens/ProfileScreen';
import LockScreen from './components/LockScreen';

const TABS = [
  { key: 'notes', label: 'Notas', icon: 'document-text' },
  { key: 'activity', label: 'Proyecto', icon: 'checkbox' },
  { key: 'agenda', label: 'Agenda', icon: 'calendar' },
];

const HEADER_TITLES = {
  notes: 'Mis notas',
  activity: 'Proyecto/Actividad',
  agenda: 'Mi agenda',
};

export default function App() {
  const [tab, setTab] = useState('notes');
  const [profile, setProfile] = useState(null); // null = aún cargando
  const [unlocked, setUnlocked] = useState(false);
  const [profileVisible, setProfileVisible] = useState(false);
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    (async () => {
      const p = await loadProfile();
      setProfile(p);
      setUnlocked(!p.pinEnabled);
    })();
  }, []);

  // Re-bloquea de inmediato en cuanto la app pasa a segundo plano, si el
  // PIN está activado.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const wasActive = appStateRef.current === 'active';
      const goingBackground = next === 'background' || next === 'inactive';
      if (profile && profile.pinEnabled && wasActive && goingBackground) {
        setUnlocked(false);
      }
      appStateRef.current = next;
    });
    return () => sub.remove();
  }, [profile]);

  function handleWipe() {
    setProfile({ name: '', birthday: null, pinEnabled: false, pinHash: null });
    setUnlocked(true);
  }

  async function closeProfile() {
    setProfileVisible(false);
    const p = await loadProfile();
    setProfile(p);
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.background} />
      </SafeAreaView>
    );
  }

  if (!unlocked) {
    return <LockScreen pinHash={profile.pinHash} onUnlock={() => setUnlocked(true)} onWipe={handleWipe} />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.background} />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{HEADER_TITLES[tab]}</Text>
        <TouchableOpacity onPress={() => setProfileVisible(true)} hitSlop={10}>
          <Ionicons name="settings-outline" size={22} color={COLORS.textDim} />
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }}>
        {tab === 'notes' && <NotesScreen />}
        {tab === 'activity' && <ActivitiesScreen />}
        {tab === 'agenda' && <AgendaScreen />}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity key={t.key} style={styles.tabItem} onPress={() => setTab(t.key)} activeOpacity={0.7}>
              <Ionicons name={active ? t.icon : `${t.icon}-outline`} size={22} color={active ? COLORS.primaryLight : COLORS.textDim} />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
              {active && <View style={styles.tabIndicator} />}
            </TouchableOpacity>
          );
        })}
      </View>

      <ProfileScreen visible={profileVisible} onClose={closeProfile} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { color: COLORS.text, fontSize: 22, fontWeight: '800' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.tabBar,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
    paddingBottom: 10,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { color: COLORS.textDim, fontSize: 11, marginTop: 3, fontWeight: '600' },
  tabLabelActive: { color: COLORS.primaryLight },
  tabIndicator: {
    position: 'absolute',
    top: -8,
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.primary,
  },
});
