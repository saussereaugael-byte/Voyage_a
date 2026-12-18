import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../../lib/supabase';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  planning_change: unknown;
  created_at: string;
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<FlatList>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('trip_id', id)
      .order('created_at');
    if (data) setMessages(data as ChatMessage[]);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('chat', {
      body: { trip_id: id, message: text },
    });
    if (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ Erreur appel chatbot : ${error.message}. Vérifie que la fonction "chat" est déployée et que le secret MISTRAL_API_KEY est renseigné (voir logs Edge Functions).`,
          planning_change: null,
          created_at: new Date().toISOString(),
        },
      ]);
    }
    await load();
    setBusy(false);
    listRef.current?.scrollToEnd({ animated: true });
    return data;
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#fff' }}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <Text style={{ color: '#999', textAlign: 'center', marginTop: 24 }}>
            Bonjour ! Dis-moi ce que tu veux ajuster dans le planning
            (« trop chargé mercredi », « plus de musées »…).
          </Text>
        }
        renderItem={({ item }) => {
          const mine = item.role === 'user';
          return (
            <View
              style={{
                alignSelf: mine ? 'flex-end' : 'flex-start',
                maxWidth: '80%',
                backgroundColor: mine ? '#111' : '#f0f1f3',
                borderRadius: 14,
                padding: 12,
              }}
            >
              <Text style={{ color: mine ? '#fff' : '#111' }}>{item.content}</Text>
              {item.planning_change ? (
                <Text style={{ color: mine ? '#bcd' : '#1c7c3d', fontSize: 11, marginTop: 4 }}>
                  ✅ planning mis à jour
                </Text>
              ) : null}
            </View>
          );
        }}
      />
      <View
        style={{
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
          placeholder="Ton message…"
          style={{ flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10 }}
        />
        {busy ? (
          <ActivityIndicator style={{ alignSelf: 'center' }} />
        ) : (
          <Pressable
            onPress={send}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#fff' }}>➤</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
