import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { THEMES } from '../lib/planner';
import type { Suggestion, SuggestionStatus } from '../lib/types';

interface SuggestionCardProps {
  suggestion: Suggestion;
  days: string[];
  onChange?: (suggestion: Suggestion) => void;
  compact?: boolean;
}

async function openLink(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Lien indisponible', 'Impossible d’ouvrir ce lien sur cet appareil.');
  }
}

export default function SuggestionCard({
  suggestion,
  days,
  onChange,
  compact = false,
}: SuggestionCardProps) {
  const [current, setCurrent] = useState(suggestion);
  const [modalVisible, setModalVisible] = useState(false);
  const [dayIndex, setDayIndex] = useState(0);
  const [startTime, setStartTime] = useState(suggestion.theme === 'gastronomie' ? '12:30' : '14:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCurrent(suggestion);
  }, [suggestion]);

  const theme = THEMES.find((item) => item.key === current.theme);
  const isAI = current.source_name === 'Mistral AI';

  const replace = (updated: Suggestion) => {
    setCurrent(updated);
    onChange?.(updated);
  };

  const updateStatus = async (status: SuggestionStatus) => {
    setBusy(true);
    const { data, error: updateError } = await supabase
      .from('suggestions')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', current.id)
      .select('*')
      .single();
    setBusy(false);
    if (updateError) {
      Alert.alert('Erreur', updateError.message);
      return;
    }
    if (data) replace(data as Suggestion);
  };

  const openModal = () => {
    setError(null);
    setStartTime(current.theme === 'gastronomie' ? '12:30' : '14:00');
    setModalVisible(true);
  };

  const addToPlanning = async () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
      setError('Saisis une heure valide au format HH:MM.');
      return;
    }
    if (days.length === 0 || dayIndex >= days.length) {
      setError('Les dates du voyage ne sont pas disponibles.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: addError } = await supabase.rpc('add_suggestion_to_planning', {
      p_suggestion_id: current.id,
      p_day_index: dayIndex,
      p_start_time: startTime,
    });
    if (addError) {
      setBusy(false);
      setError(addError.message);
      return;
    }
    const { data, error: loadError } = await supabase
      .from('suggestions')
      .select('*')
      .eq('id', current.id)
      .single();
    setBusy(false);
    if (loadError) {
      setError(loadError.message);
      return;
    }
    if (data) replace(data as Suggestion);
    setModalVisible(false);
    Alert.alert('Ajouté au planning', `${current.title} · Jour ${dayIndex + 1} à ${startTime}.`);
  };

  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e5e9', padding: 14, gap: 9 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Text style={{ fontSize: 22 }}>{theme?.emoji ?? '📍'}</Text>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#111' }}>{current.title}</Text>
          <Text style={{ fontSize: 12, color: '#68707a' }}>{theme?.label ?? current.theme}</Text>
        </View>
        {current.status === 'ajoutee' ? (
          <View style={{ backgroundColor: '#e5f4ea', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Text style={{ color: '#1c7c3d', fontSize: 11, fontWeight: '600' }}>Ajouté ✓</Text>
          </View>
        ) : null}
      </View>

      <Text style={{ color: '#333', lineHeight: 20 }} numberOfLines={compact ? 3 : undefined}>
        {current.description}
      </Text>
      {current.reason ? (
        <View style={{ backgroundColor: '#f3f6fb', borderRadius: 9, padding: 10 }}>
          <Text style={{ color: '#40506a', fontSize: 12, lineHeight: 18 }} numberOfLines={compact ? 3 : undefined}>
            <Text style={{ fontWeight: '700' }}>Pourquoi pour ce voyage : </Text>
            {current.reason}
          </Text>
        </View>
      ) : null}

      {current.address ? <Text style={{ color: '#555', fontSize: 13 }}>📍 {current.address}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {current.duration_min ? <View style={chip}><Text style={chipText}>⏱️ {current.duration_min} min conseillés</Text></View> : null}
        {current.rating !== null ? (
          <View style={chip}>
            <Text style={chipText}>★ {current.rating.toFixed(1)}{current.rating_count ? ` (${current.rating_count})` : ''}</Text>
          </View>
        ) : null}
        {current.price_level ? <View style={chip}><Text style={chipText}>{current.price_level}</Text></View> : null}
        {current.price_estimate ? <View style={chip}><Text style={chipText}>💶 {current.price_estimate}</Text></View> : null}
      </View>
      {current.opening_hours ? (
        <Text style={{ color: '#555', fontSize: 12, lineHeight: 18 }} numberOfLines={compact ? 2 : undefined}>
          🕘 {current.opening_hours}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {current.source_url ? (
          <Pressable accessibilityRole="link" onPress={() => openLink(current.source_url!)}>
            <Text style={link}>📚 {current.source_name}</Text>
          </Pressable>
        ) : (
          <Text style={{ color: '#777', fontSize: 12 }}>📚 Source : {current.source_name}</Text>
        )}
        {current.external_url ? (
          <Pressable accessibilityRole="link" onPress={() => openLink(current.external_url!)}>
            <Text style={link}>🌐 Site officiel</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={{ color: isAI ? '#8a6d1a' : '#777', fontSize: 11 }}>
        {isAI ? 'Idée IA · informations à vérifier' : current.ai_documented ? 'Fiche sourcée · description enrichie par IA' : 'Fiche sourcée · informations à revérifier avant le départ'}
      </Text>

      {busy && !modalVisible ? <ActivityIndicator /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {current.status !== 'ajoutee' ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={openModal}
            style={{ ...actionButton, backgroundColor: '#111', opacity: busy ? 0.5 : 1 }}
          >
            <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>＋ Ajouter au planning</Text>
          </Pressable>
        ) : null}
        {current.status === 'ignoree' ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => updateStatus('proposee')} style={actionButton}>
            <Text style={actionText}>Réafficher</Text>
          </Pressable>
        ) : current.status !== 'ajoutee' ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => updateStatus(current.status === 'enregistree' ? 'proposee' : 'enregistree')}
            style={actionButton}
          >
            <Text style={actionText}>{current.status === 'enregistree' ? '★ Enregistré' : '☆ Enregistrer'}</Text>
          </Pressable>
        ) : null}
        {current.status !== 'ajoutee' && current.status !== 'ignoree' ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => updateStatus('ignoree')} style={actionButton}>
            <Text style={{ ...actionText, color: '#777' }}>Masquer</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 14, maxHeight: '85%' }}>
            <Text style={{ fontSize: 19, fontWeight: '700' }}>Ajouter au planning</Text>
            <Text style={{ color: '#555' }}>{current.title}</Text>
            <Text style={{ fontWeight: '600' }}>Jour du voyage</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {days.map((day, index) => {
                const selected = index === dayIndex;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={day}
                    onPress={() => setDayIndex(index)}
                    style={{ paddingVertical: 9, paddingHorizontal: 12, borderRadius: 18, backgroundColor: selected ? '#111' : '#f0f1f3' }}
                  >
                    <Text style={{ color: selected ? '#fff' : '#111', fontSize: 12 }}>
                      J{index + 1} · {new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={{ fontWeight: '600' }}>Heure de début</Text>
            <TextInput
              value={startTime}
              onChangeText={setStartTime}
              placeholder="HH:MM"
              autoCapitalize="none"
              keyboardType="numbers-and-punctuation"
              style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, fontSize: 16 }}
            />
            {error ? <Text style={{ color: '#c0392b' }}>{error}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => setModalVisible(false)} style={{ ...actionButton, flex: 1, justifyContent: 'center' }}>
                <Text style={actionText}>Annuler</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={addToPlanning}
                style={{ ...actionButton, flex: 1, justifyContent: 'center', backgroundColor: '#111', opacity: busy ? 0.5 : 1 }}
              >
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>Confirmer</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const chip = {
  backgroundColor: '#f3f4f6',
  borderRadius: 12,
  paddingHorizontal: 8,
  paddingVertical: 5,
} as const;

const chipText = { color: '#444', fontSize: 11 } as const;
const link = { color: '#2f5fd0', fontSize: 12, fontWeight: '600' } as const;
const actionButton = {
  borderWidth: 1,
  borderColor: '#d9dde3',
  borderRadius: 9,
  paddingHorizontal: 11,
  paddingVertical: 9,
} as const;
const actionText = { color: '#222', fontSize: 12, fontWeight: '600' } as const;
