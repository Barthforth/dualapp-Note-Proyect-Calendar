import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  SectionList,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  Keyboard,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { loadNotes, saveNotes } from '../storage';
import Toast from '../components/Toast';
import AppModal from '../components/AppModal';

const MAX_PINNED = 5;

function formatDate(iso) {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${dd} ${meses[d.getMonth()]}`;
}

export default function NotesScreen() {
  const [notes, setNotes] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pinLimitAlert, setPinLimitAlert] = useState(false);
// Altura del teclado, para levantar la hoja de edicion por encima de el.
  // Se maneja a mano porque KeyboardAvoidingView no funciona bien dentro de
  // un Modal en Android.
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  useEffect(() => {
    (async () => {
      const stored = await loadNotes();
      setNotes(stored);
    })();
  }, []);

  const persist = useCallback(async (next) => {
    setNotes(next);
    await saveNotes(next);
  }, []);

  const pinnedCount = useMemo(() => notes.filter((n) => n.pinned).length, [notes]);

  function showToast(message) {
    setToast({ visible: true, message });
    setTimeout(() => setToast({ visible: false, message: '' }), 1800);
  }

  function openNew() {
    setEditingId(null);
    setTitle('');
    setContent('');
    setPinned(false);
    setModalVisible(true);
  }

  function openEdit(note) {
    setEditingId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setPinned(!!note.pinned);
    setModalVisible(true);
  }

  function handleSave() {
    if (!title.trim() && !content.trim()) {
      setModalVisible(false);
      return;
    }
    if (editingId) {
      const next = notes.map((n) =>
        n.id === editingId
          ? { ...n, title: title.trim() || 'Sin título', content, pinned, updatedAt: new Date().toISOString() }
          : n
      );
      persist(next);
      showToast('Actualizado');
    } else {
      const newNote = {
        id: Date.now().toString(),
        title: title.trim() || 'Sin título',
        content,
        pinned,
        updatedAt: new Date().toISOString(),
      };
      persist([newNote, ...notes]);
      showToast('Guardado');
    }
    setModalVisible(false);
  }

  function handleDelete() {
    setConfirmDelete(true);
  }

  function doDelete() {
    persist(notes.filter((n) => n.id !== editingId));
    setConfirmDelete(false);
    setModalVisible(false);
    showToast('Eliminado');
  }

  function togglePinFromList(note) {
    if (!note.pinned && pinnedCount >= MAX_PINNED) {
      setPinLimitAlert(true);
      return;
    }
    const next = notes.map((n) => (n.id === note.id ? { ...n, pinned: !n.pinned } : n));
    persist(next);
  }

  function togglePinInModal() {
    if (!pinned && pinnedCount >= MAX_PINNED) {
      setPinLimitAlert(true);
      return;
    }
    setPinned((p) => !p);
  }

  const sections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const results = notes.filter((n) => n.title.toLowerCase().includes(q));
      return [{ title: `Resultados (${results.length})`, data: results }];
    }
    const pinnedNotes = notes
      .filter((n) => n.pinned)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const restNotes = notes
      .filter((n) => !n.pinned)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

    const out = [];
    if (pinnedNotes.length) out.push({ title: `Fijadas (${pinnedNotes.length}/${MAX_PINNED})`, data: pinnedNotes });
    if (restNotes.length) out.push({ title: 'Todas', data: restNotes });
    return out;
  }, [notes, searchQuery]);

  return (
    <View style={styles.container}>
      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={16} color={COLORS.textDim} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar notas por título..."
          placeholderTextColor={COLORS.textDim}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={16} color={COLORS.textDim} />
          </TouchableOpacity>
        )}
      </View>

      {notes.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="document-text-outline" size={48} color={COLORS.textDim} />
          <Text style={styles.emptyText}>Aún no tienes notas</Text>
          <Text style={styles.emptySub}>Toca el botón + para crear la primera</Text>
        </View>
      ) : sections.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="search-outline" size={40} color={COLORS.textDim} />
          <Text style={styles.emptyText}>Sin resultados</Text>
          <Text style={styles.emptySub}>No hay notas con ese título</Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
          renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} onPress={() => openEdit(item)} activeOpacity={0.8}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <TouchableOpacity hitSlop={8} onPress={() => togglePinFromList(item)}>
                  <Ionicons
                    name={item.pinned ? 'bookmark' : 'bookmark-outline'}
                    size={18}
                    color={item.pinned ? COLORS.primaryLight : COLORS.textDim}
                  />
                </TouchableOpacity>
              </View>
              {!!item.content && (
                <Text style={styles.cardContent} numberOfLines={2}>
                  {item.content}
                </Text>
              )}
              <Text style={styles.cardDate}>{formatDate(item.updatedAt)}</Text>
            </TouchableOpacity>
          )}
        />
      )}

      <TouchableOpacity style={styles.fab} onPress={openNew} activeOpacity={0.85}>
        <Ionicons name="add" size={28} color="#fff" />
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalWrap}>
          <View style={[styles.modalCard, { marginBottom: keyboardHeight }]}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.modalCancel}>Cancelar</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{editingId ? 'Editar nota' : 'Nueva nota'}</Text>
              <View style={styles.modalHeaderRight}>
                <TouchableOpacity onPress={togglePinInModal} style={styles.modalPinBtn} hitSlop={8}>
                  <Ionicons name={pinned ? 'bookmark' : 'bookmark-outline'} size={18} color={pinned ? COLORS.primaryLight : COLORS.textDim} />
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSave}>
                  <Text style={styles.modalSave}>Guardar</Text>
                </TouchableOpacity>
              </View>
            </View>
            <TextInput
              style={styles.inputTitle}
              placeholder="Título"
              placeholderTextColor={COLORS.textDim}
              value={title}
              onChangeText={setTitle}
            />
            <TextInput
              style={styles.inputContent}
              placeholder="Escribe algo..."
              placeholderTextColor={COLORS.textDim}
              value={content}
              onChangeText={setContent}
              multiline
              textAlignVertical="top"
            />
            {editingId && (
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
                <Text style={styles.deleteText}>Eliminar nota</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>

      <AppModal
        visible={confirmDelete}
        variant="confirm"
        title="Eliminar nota"
        message="¿Seguro que quieres eliminar esta nota?"
        cancelLabel="Cancelar"
        confirmLabel="Eliminar"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={doDelete}
      />

      <AppModal
        visible={pinLimitAlert}
        variant="alert"
        title="Límite de fijadas"
        message={`Solo puedes fijar hasta ${MAX_PINNED} notas. Quita una para fijar esta.`}
        closeLabel="Entendido"
        onClose={() => setPinLimitAlert(false)}
      />

      <Toast visible={toast.visible} message={toast.message} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14 },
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
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1, marginRight: 8 },
  cardContent: { color: COLORS.textDim, fontSize: 14, lineHeight: 19 },
  cardDate: { color: COLORS.primaryLight, fontSize: 11, marginTop: 8 },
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
    flex: 1,
    marginTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 16 : 48,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  modalPinBtn: { paddingHorizontal: 2 },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  modalCancel: { color: COLORS.textDim, fontSize: 15 },
  modalSave: { color: COLORS.primaryLight, fontSize: 15, fontWeight: '700' },
  inputTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: 10,
    marginBottom: 14,
  },
  inputContent: { color: COLORS.text, fontSize: 15, flex: 1, lineHeight: 21 },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  deleteText: { color: COLORS.danger, fontSize: 14, fontWeight: '600', marginLeft: 6 },
});
