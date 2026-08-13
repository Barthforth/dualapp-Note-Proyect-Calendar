import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, SafeAreaView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS } from '../theme';
import { verifyPin } from '../security';
import { clearAllData } from '../storage';
import PinPad from './PinPad';
import AppModal from './AppModal';

// Pantalla de bloqueo con PIN de 4 dígitos. Solo permite entrar (verificar
// contra el hash guardado) o, como única salida si lo olvidas, borrar
// todos los datos de la app para empezar de cero.
export default function LockScreen({ pinHash, onUnlock, onWipe }) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (digits.length !== 4) return;
    (async () => {
      const ok = await verifyPin(digits, pinHash);
      if (ok) {
        onUnlock();
        return;
      }
      setError(true);
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch (e) {
        // no soportado en esta plataforma
      }
      shakeAnim.setValue(0);
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 1, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -1, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 1, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 55, useNativeDriver: true }),
      ]).start();
      setTimeout(() => {
        setDigits('');
        setError(false);
      }, 450);
    })();
    // Solo debe reaccionar a cada dígito nuevo, no a que onUnlock/pinHash
    // cambien de identidad entre renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits]);

  function handlePress(d) {
    if (error || digits.length >= 4) return;
    setDigits((prev) => prev + d);
  }

  function handleDelete() {
    if (error) return;
    setDigits((prev) => prev.slice(0, -1));
  }

  async function doWipe() {
    await clearAllData();
    setConfirmWipe(false);
    setDigits('');
    setError(false);
    onWipe();
  }

  const translateX = shakeAnim.interpolate({ inputRange: [-1, 1], outputRange: [-10, 10] });

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrap}>
        <View style={styles.iconWrap}>
          <Ionicons name="lock-closed" size={28} color={COLORS.primaryLight} />
        </View>
        <Text style={styles.title}>Ingresa tu PIN</Text>
        <Text style={styles.subtitle}>{error ? 'PIN incorrecto, intenta de nuevo' : 'Escribe los 4 dígitos'}</Text>

        <Animated.View style={{ transform: [{ translateX }] }}>
          <PinPad digits={digits} onPress={handlePress} onDelete={handleDelete} error={error} />
        </Animated.View>

        <TouchableOpacity onPress={() => setConfirmWipe(true)} style={styles.forgotBtn}>
          <Text style={styles.forgotText}>Olvidé mi PIN</Text>
        </TouchableOpacity>
      </View>

      <AppModal
        visible={confirmWipe}
        variant="confirm"
        title="Borrar todos los datos"
        message="Si olvidaste tu PIN, la única forma de volver a entrar es borrar notas, agenda y proyecto por completo. Esto no se puede deshacer."
        cancelLabel="Cancelar"
        confirmLabel="Borrar todo"
        onCancel={() => setConfirmWipe(false)}
        onConfirm={doWipe}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  title: { color: COLORS.text, fontSize: 18, fontWeight: '800', marginBottom: 6 },
  subtitle: { color: COLORS.textDim, fontSize: 13, marginBottom: 28 },
  forgotBtn: { marginTop: 28 },
  forgotText: { color: COLORS.textDim, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
});
