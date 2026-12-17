import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack screenOptions={{ headerTitle: 'Voyage_a' }}>
      <Stack.Screen name="index" options={{ title: 'Mes voyages' }} />
    </Stack>
  );
}
