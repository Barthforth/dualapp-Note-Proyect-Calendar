import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

// Teclado numérico + 4 puntos indicadores, totalmente controlado por el
// padre (no guarda estado propio) para que pueda reutilizarse tanto en
// la pantalla de bloqueo como en la creación/cambio de PIN.
export default function PinPad({ digits, onPress, onDelete, error }) {
  return (
    <View>
      <View style={styles.dotsRow}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.dot,
              i < digits.length && styles.dotFilled,
              error && styles.dotError,
            ]}
          />
        ))}
      </View>

      <View style={styles.keypad}>
        {KEYS.map((k, idx) => {
          if (k === '') return <View key={idx} style={styles.keyEmpty} />;
          if (k === 'del') {
            return (
              <TouchableOpacity key={idx} style={styles.key} onPress={onDelete} activeOpacity={0.7}>
                <Ionicons name="backspace-outline" size={22} color={COLORS.text} />
              </TouchableOpacity>
            );
          }
          return (
            <TouchableOpacity key={idx} style={styles.key} onPress={() => onPress(k)} activeOpacity={0.7}>
              <Text style={styles.keyText}>{k}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const DOT_SIZE = 14;

const styles = StyleSheet.create({
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginBottom: 36 },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: 'transparent',
  },
  dotFilled: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  dotError: { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 260,
    alignSelf: 'center',
    justifyContent: 'space-between',
  },
  key: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  keyEmpty: { width: 76, height: 76, marginBottom: 14 },
  keyText: { color: COLORS.text, fontSize: 24, fontWeight: '700' },
});
