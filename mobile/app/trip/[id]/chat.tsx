import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SuggestionCard from '../../../components/SuggestionCard';
import { respondWithDeviceSuggestions } from '../../../lib/deviceSuggestions';
import { functionErrorMessage } from '../../../lib/functionError';
import { tripDays } from '../../../lib/planner';
import { supabase } from '../../../lib/supabase';
import type { Suggestion, SuggestionTheme, Trip } from '../../../lib/types';

interface ChatAction {
  type: 'suggestion' | 'open_suggestions' | 'open_planning' | 'apply_planning' | 'quick_reply';
  label: string;
  suggestion_id?: string;
  theme?: SuggestionTheme;
  message?: string;
}

interface PlanningChange {
  status?: 'proposed' | 'applied';
  operations?: unknown[];
  summary?: string;
  replaced?: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  planning_change: PlanningChange | null;
  actions: ChatAction[];
  created_at: string;
}

type ChatMessageRow = Omit<ChatMessage, 'actions'> & { actions: ChatAction[] | null };

const QUICK_REQUESTS = [
  { label: '🍽️ Restaurants', message: 'Recherche des restaurants à proximité de mon logement.' },
  { label: '🎯 Idées du voyage', message: 'Propose-moi 4 suggestions documentées adaptées à mon voyage, mes voyageurs et mes thèmes.' },
  { label: '🏛️ Musées', message: 'Recherche des musées et activités culturelles à proximité.' },
  { label: '🗓️ Alléger', message: 'Propose des modifications pour alléger la journée la plus chargée, sans rien appliquer sans mon accord.' },
];

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [days, setDays] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);

  const load = useCallback(async () => {
    const [{ data: messageData }, { data: suggestionData }, { data: tripData }] = await Promise.all([
      supabase.from('chat_messages').select('*').eq('trip_id', id).order('created_at'),
      supabase.from('suggestions').select('*').eq('trip_id', id).order('created_at', { ascending: false }),
      supabase.from('trips').select('*').eq('id', id).single(),
    ]);
    if (messageData) {
      setMessages((messageData as ChatMessageRow[]).map((message): ChatMessage => ({
        ...message,
        actions: Array.isArray(message.actions) ? message.actions : [],
      })));
    }
    if (suggestionData) setSuggestions(suggestionData as Suggestion[]);
    if (tripData) {
      setTrip(tripData as Trip);
      setDays(tripDays(tripData as Trip));
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  const updateSuggestion = (updated: Suggestion) => {
    setSuggestions((current) => current.map((item) => item.id === updated.id ? updated : item));
  };

  const send = async (quickRequest?: string) => {
    const text = (quickRequest ?? input).trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    try {
      let failure: string | null = null;
      const normalized = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const canUseDeviceFallback = !/supprime|retire|allege|deplace|reorganise|remplace/.test(normalized);
      let shouldUseDeviceFallback = false;
      try {
        const { data, error } = await supabase.functions.invoke('chat', {
          body: { trip_id: id, message: text },
        });
        if (error) {
          failure = await functionErrorMessage(error);
          shouldUseDeviceFallback = canUseDeviceFallback;
        } else if (typeof data?.reply === 'string' && /je ne peux|pas compris|pas trouvé de lieu/i.test(data.reply)) {
          shouldUseDeviceFallback = canUseDeviceFallback;
        }
      } catch (cause) {
        failure = await functionErrorMessage(cause);
        shouldUseDeviceFallback = canUseDeviceFallback;
      }
      if (shouldUseDeviceFallback && trip) {
        try {
          await respondWithDeviceSuggestions(supabase, trip, text);
          failure = null;
        } catch (cause) {
          const deviceError = await functionErrorMessage(cause);
          failure = failure ? `${failure} · ${deviceError}` : deviceError;
        }
      }
      await load();
      if (failure) {
        const now = Date.now();
        const localUser: ChatMessage = {
          id: `local-${now}`,
          role: 'user',
          content: text,
          planning_change: null,
          actions: [],
          created_at: new Date(now).toISOString(),
        };
        const errorMessage: ChatMessage = {
          id: `err-${now}`,
          role: 'assistant',
          content: `⚠️ Le service n’a pas pu répondre (${failure}). Tu peux malgré tout ouvrir le portail pour lancer une recherche de lieux.`,
          planning_change: null,
          actions: [{ type: 'open_suggestions', label: 'Ouvrir le portail de suggestions' }],
          created_at: new Date(now).toISOString(),
        };
        setMessages((current) => [
          ...current,
          ...(current.some((message) => message.role === 'user' && message.content === text) ? [] : [localUser]),
          errorMessage,
        ]);
      }
    } finally {
      setBusy(false);
      listRef.current?.scrollToEnd({ animated: true });
    }
  };

  const applyPlanning = async (messageId: string) => {
    setApplyingId(messageId);
    try {
      const { error } = await supabase.functions.invoke('chat', {
        body: { trip_id: id, action: 'apply_planning', message_id: messageId },
      });
      if (error) {
        Alert.alert('Modification non appliquée', await functionErrorMessage(error));
        return;
      }
      await load();
    } catch (cause) {
      Alert.alert('Modification non appliquée', await functionErrorMessage(cause));
    } finally {
      setApplyingId(null);
    }
  };

  const openSuggestions = (theme?: SuggestionTheme) => {
    router.push(`/trip/${id}/suggestions${theme ? `?theme=${theme}` : ''}`);
  };

  const renderAction = (action: ChatAction, message: ChatMessage) => {
    if (action.type === 'suggestion' && action.suggestion_id) {
      const suggestion = suggestions.find((item) => item.id === action.suggestion_id);
      if (suggestion) {
        return (
          <SuggestionCard
            key={`${message.id}-${action.suggestion_id}`}
            suggestion={suggestion}
            days={days}
            onChange={updateSuggestion}
            compact
          />
        );
      }
    }
    if (action.type === 'quick_reply' && action.message) {
      return (
        <Pressable
          accessibilityRole="button"
          key={`${message.id}-${action.type}-${action.label}`}
          disabled={busy}
          onPress={() => send(action.message!)}
          style={{ borderRadius: 9, borderWidth: 1, borderColor: '#b8c5d9', paddingHorizontal: 11, paddingVertical: 9, backgroundColor: '#fff', opacity: busy ? 0.6 : 1 }}
        >
          <Text style={{ color: '#2f5fd0', fontSize: 12, fontWeight: '600' }}>{action.label}</Text>
        </Pressable>
      );
    }
    if (action.type === 'apply_planning') return null;
    const destination = action.type === 'open_planning'
      ? `/trip/${id}/planning`
      : null;
    return (
      <Pressable
        accessibilityRole="button"
        key={`${message.id}-${action.type}-${action.label}`}
        onPress={() => action.type === 'open_planning' ? router.push(destination!) : openSuggestions(action.theme)}
        style={{ borderRadius: 9, borderWidth: 1, borderColor: '#b8c5d9', paddingHorizontal: 11, paddingVertical: 9, backgroundColor: '#fff' }}
      >
        <Text style={{ color: '#2f5fd0', fontSize: 12, fontWeight: '600' }}>{action.label}</Text>
      </Pressable>
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#fff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <FlatList
        ref={listRef}
        style={{ flex: 1 }}
        data={messages}
        keyExtractor={(message) => message.id}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListHeaderComponent={
          <Pressable
            accessibilityRole="button"
            onPress={() => openSuggestions()}
            style={{ backgroundColor: '#eaf1ff', borderRadius: 10, padding: 12, marginBottom: 4 }}
          >
            <Text style={{ color: '#2f5fd0', fontWeight: '700', textAlign: 'center' }}>🧭 Ouvrir le portail de suggestions</Text>
          </Pressable>
        }
        ListEmptyComponent={
          <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 10 }}>
            <Text style={{ fontSize: 32, textAlign: 'center' }}>🧭</Text>
            <Text style={{ color: '#555', textAlign: 'center', lineHeight: 21 }}>
              Demande des lieux nommés, des idées adaptées à ton voyage ou une modification du planning. Chaque réponse te propose des actions concrètes.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const mine = item.role === 'user';
          const change = item.planning_change;
          return (
            <View
              style={{
                alignSelf: mine ? 'flex-end' : 'stretch',
                maxWidth: mine ? '84%' : '100%',
                backgroundColor: mine ? '#111' : '#f0f1f3',
                borderRadius: 14,
                padding: 12,
                gap: 9,
              }}
            >
              <Text style={{ color: mine ? '#fff' : '#111', lineHeight: 20 }}>{item.content}</Text>
              {change?.status === 'proposed' ? (
                <View style={{ backgroundColor: '#fff7e0', borderRadius: 10, padding: 10, gap: 8 }}>
                  <Text style={{ color: '#765b12', fontSize: 12 }}>
                    📝 {change.summary ?? 'Modification proposée'} · Aucun changement appliqué pour le moment.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={applyingId === item.id}
                    onPress={() => applyPlanning(item.id)}
                    style={{ backgroundColor: '#111', borderRadius: 8, padding: 10, opacity: applyingId === item.id ? 0.6 : 1 }}
                  >
                    {applyingId === item.id ? <ActivityIndicator color="#fff" /> : (
                      <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600', fontSize: 12 }}>✓ Appliquer les modifications</Text>
                    )}
                  </Pressable>
                </View>
              ) : null}
              {change?.status === 'applied' || change?.replaced ? (
                <Text style={{ color: '#1c7c3d', fontSize: 12, fontWeight: '600' }}>✅ Planning mis à jour</Text>
              ) : null}
              {item.actions.filter((action: ChatAction) => action.type === 'suggestion').map((action: ChatAction) => renderAction(action, item))}
              {item.actions.filter((action: ChatAction) => action.type !== 'suggestion' && action.type !== 'apply_planning').length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                  {item.actions.filter((action: ChatAction) => action.type !== 'suggestion' && action.type !== 'apply_planning').map((action: ChatAction) => renderAction(action, item))}
                </View>
              ) : null}
            </View>
          );
        }}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 6 }}
        style={{ height: 46, maxHeight: 46, flexGrow: 0, flexShrink: 0, borderTopWidth: 1, borderColor: '#eee' }}
      >
        {QUICK_REQUESTS.map((request) => (
          <Pressable
            accessibilityRole="button"
            key={request.label}
            disabled={busy}
            onPress={() => send(request.message)}
            style={{ height: 34, maxHeight: 34, alignSelf: 'center', justifyContent: 'center', backgroundColor: '#f0f1f3', borderRadius: 16, paddingHorizontal: 11 }}
          >
            <Text numberOfLines={1} style={{ color: '#333', fontSize: 12 }}>{request.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View
        style={{
          flexShrink: 0,
          flexDirection: 'row',
          gap: 8,
          padding: 12,
          paddingBottom: Math.max(insets.bottom, 12),
          borderTopWidth: 1,
          borderColor: '#eee',
        }}
      >
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Un restaurant, une idée, un changement…"
          multiline
          maxLength={4000}
          style={{ flex: 1, maxHeight: 100, borderWidth: 1, borderColor: '#ddd', borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10 }}
        />
        {busy ? (
          <ActivityIndicator style={{ alignSelf: 'center' }} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Envoyer le message"
            disabled={!input.trim()}
            onPress={() => send()}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: input.trim() ? '#111' : '#ccc', alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#fff' }}>➤</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
