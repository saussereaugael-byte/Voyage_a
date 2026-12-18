import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { AuthProvider, useAuth } from '../lib/auth';
import LoginScreen from './login';

function Root() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  return (
    <Stack screenOptions={{ headerTitle: 'Voyage_a' }}>
      <Stack.Screen name="index" options={{ title: 'Mes voyages' }} />
      <Stack.Screen name="new-trip" options={{ title: 'Nouveau voyage' }} />
      <Stack.Screen name="trip/[id]" options={{ title: 'Voyage' }} />
      <Stack.Screen name="trip/[id]/themes" options={{ title: 'Thèmes' }} />
      <Stack.Screen name="trip/[id]/planning" options={{ title: 'Planning' }} />
      <Stack.Screen name="trip/[id]/chat" options={{ title: 'Assistant voyage' }} />
      <Stack.Screen name="trip/[id]/suggestions" options={{ title: 'Suggestions' }} />
      <Stack.Screen name="trip/[id]/activity/[itemId]" options={{ title: 'Activité' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
