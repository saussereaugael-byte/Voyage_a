import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../lib/auth';

export default function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handle = async (mode: 'in' | 'up') => {
    setError(null);
    setBusy(true);
    const err = mode === 'in' ? await signIn(email, password) : await signUp(email, password);
    if (err) setError(err);
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#fff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Text style={{ fontSize: 24, fontWeight: '700', textAlign: 'center', marginBottom: 24 }}>
        Voyage_a
      </Text>
      <TextInput
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        style={inputStyle}
      />
      <TextInput
        placeholder="Mot de passe"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        style={inputStyle}
      />
      {error ? <Text style={{ color: 'red', marginBottom: 8 }}>{error}</Text> : null}
      {busy ? (
        <ActivityIndicator style={{ marginVertical: 8 }} />
      ) : (
        <View style={{ gap: 8 }}>
          <Pressable
            onPress={() => handle('in')}
            style={{ backgroundColor: '#111', padding: 14, borderRadius: 10 }}
          >
            <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>
              Se connecter
            </Text>
          </Pressable>
          <Pressable
            onPress={() => handle('up')}
            style={{ borderWidth: 1, borderColor: '#111', padding: 14, borderRadius: 10 }}
          >
            <Text style={{ color: '#111', textAlign: 'center', fontWeight: '600' }}>
              Créer un compte
            </Text>
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const inputStyle = {
  borderWidth: 1,
  borderColor: '#ddd',
  borderRadius: 8,
  padding: 12,
  marginBottom: 12,
} as const;
