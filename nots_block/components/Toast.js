import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../theme';

// Aviso pequeño arriba a la derecha, tipo "Guardado" / "Actualizado".
// No bloquea toques (pointerEvents="none") y se controla desde la
// pantalla que lo usa con un useState + setTimeout para ocultarlo solo.
export default function Toast({ visible, message }) {
  if (!visible) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={styles.toast}>
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 10,
    right: 16,
    zIndex: 999,
  },
  toast: {
    backgroundColor: COLORS.primary,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    shadowColor: COLORS.primary,
    shadowOpacity: 0.6,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  text: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
