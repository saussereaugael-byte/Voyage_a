import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Excursion } from '../lib/types';

interface ExcursionPickerProps {
  excursions: Excursion[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (input: { title: string; destination: string; neighborhood: string | null }) => Promise<boolean>;
}

export default function ExcursionPicker({ excursions, selectedId, onSelect, onCreate }: ExcursionPickerProps) {
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!title.trim() || !destination.trim()) {
      setError('Le titre et la ville sont obligatoires.');
      return;
    }
    setBusy(true);
    setError(null);
    const created = await onCreate({
      title: title.trim(),
      destination: destination.trim(),
      neighborhood: neighborhood.trim() || null,
    });
    if (created) {
      setTitle('');
      setDestination('');
      setNeighborhood('');
    }
    setBusy(false);
  };

  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 13, gap: 10, borderWidth: 1, borderColor: '#e5e7eb' }}>
      <Text style={{ fontWeight: '700' }}>🧭 Excursions</Text>
      <Text style={{ color: '#68707a', fontSize: 12, lineHeight: 17 }}>
        Crée plusieurs excursions et choisis celle à utiliser pour la prochaine recherche, sans modifier le quartier du séjour.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {excursions.map((excursion) => {
          const selected = excursion.id === selectedId;
          return (
            <Pressable
              key={excursion.id}
              accessibilityRole="button"
              onPress={() => onSelect(excursion.id)}
              style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, backgroundColor: selected ? '#6c4cc4' : '#f0f1f3' }}
            >
              <Text style={{ color: selected ? '#fff' : '#222', fontSize: 12, fontWeight: '600' }}>{excursion.title}</Text>
            </Pressable>
          );
        })}
      </View>
      {excursions.length === 0 ? <Text style={{ color: '#777', fontSize: 12 }}>Aucune excursion enregistrée. La zone du séjour sera utilisée.</Text> : null}
      <TextInput value={title} onChangeText={setTitle} placeholder="Nom (ex. Burano)" style={input} />
      <TextInput value={destination} onChangeText={setDestination} placeholder="Ville (ex. Venise, Italie)" style={input} />
      <TextInput value={neighborhood} onChangeText={setNeighborhood} placeholder="Quartier (optionnel)" style={input} />
      {error ? <Text selectable style={{ color: '#c0392b' }}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={submit} style={{ backgroundColor: '#6c4cc4', borderRadius: 8, padding: 10, opacity: busy ? 0.6 : 1 }}>
        <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>Ajouter l’excursion</Text>
      </Pressable>
    </View>
  );
}

const input = {
  borderWidth: 1,
  borderColor: '#ddd',
  borderRadius: 8,
  padding: 10,
} as const;
