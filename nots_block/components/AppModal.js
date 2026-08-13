import React, { useEffect } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, NEON_PURPLE, NEON_PURPLE_GLOW } from '../theme';

// Modal reutilizable con la colorimetría oscura/violeta de la app.
// Reemplaza a Alert.alert de React Native, que no responde de forma
// confiable en el preview web de Snack.
// variant="confirm": título + mensaje + botones Cancelar/Confirmar.
// variant="success": título + mensaje + un solo botón de cierre, con
// ícono violeta neón para el efecto de celebración.
// variant="alert": título + mensaje + un solo botón, para avisos y
// validaciones (ícono rojo de advertencia).
export default function AppModal({
  visible,
  variant = 'confirm',
  title,
  message,
  confirmLabel = 'Aceptar',
  cancelLabel = 'Cancelar',
  closeLabel = 'Genial',
  onCancel,
  onConfirm,
  onClose,
}) {
  // Vibración distinta según el tipo de mensaje: éxito (marcar hecho,
  // finalizar proyecto) se siente distinto a una alerta/validación.
  useEffect(() => {
    if (!visible) return;
    (async () => {
      try {
        if (variant === 'success') {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } else if (variant === 'alert') {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } else {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      } catch (e) {
        // no soportado en esta plataforma (ej. Web) - se ignora
      }
    })();
  }, [visible, variant]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={variant === 'confirm' ? onCancel : onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={[styles.iconWrap, variant === 'success' && styles.iconWrapSuccess]}>
            <Ionicons
              name={
                variant === 'success'
                  ? 'checkmark-circle'
                  : variant === 'alert'
                  ? 'alert-circle-outline'
                  : 'help-circle-outline'
              }
              size={32}
              color={variant === 'success' ? NEON_PURPLE : variant === 'alert' ? COLORS.danger : COLORS.primaryLight}
            />
          </View>

          {!!title && <Text style={styles.title}>{title}</Text>}
          {!!message && <Text style={styles.message}>{message}</Text>}

          {variant === 'confirm' ? (
            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={onCancel} activeOpacity={0.8}>
                <Text style={styles.btnGhostText}>{cancelLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.btnSolid]} onPress={onConfirm} activeOpacity={0.85}>
                <Text style={styles.btnSolidText}>{confirmLabel}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.btn, styles.btnSolid, styles.btnFull]}
              onPress={onClose}
              activeOpacity={0.85}
            >
              <Text style={styles.btnSolidText}>{closeLabel}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  iconWrapSuccess: {
    backgroundColor: NEON_PURPLE_GLOW,
    borderColor: 'transparent',
    shadowColor: NEON_PURPLE,
    shadowOpacity: 0.9,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  message: { color: COLORS.textDim, fontSize: 13, textAlign: 'center', marginBottom: 18, lineHeight: 18 },
  btnRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  btnFull: { alignSelf: 'stretch' },
  btnGhost: { borderWidth: 1, borderColor: COLORS.border },
  btnGhostText: { color: COLORS.textDim, fontWeight: '700', fontSize: 14 },
  btnSolid: { backgroundColor: COLORS.primary },
  btnSolidText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
