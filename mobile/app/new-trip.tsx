import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';

interface ChildDraft {
  age: string;
  walks: boolean;
}

function parseDateTime(date: string, time: string): string | null {
  const m = date.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const t = time.trim() || '00:00';
  const iso = `${m[1]}-${m[2]}-${m[3]}T${t.length === 5 ? t : '00:00'}:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function NewTripScreen() {
  const router = useRouter();

  const [airline, setAirline] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [destination, setDestination] = useState('');
  const [airportCode, setAirportCode] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [departureTime, setDepartureTime] = useState('');
  const [arrivalTime, setArrivalTime] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [adults, setAdults] = useState('2');
  const [children, setChildren] = useState<ChildDraft[]>([]);
  const [neighborhood, setNeighborhood] = useState('');
  const [excursionDestination, setExcursionDestination] = useState('');
  const [excursionNeighborhood, setExcursionNeighborhood] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setChild = (index: number, patch: Partial<ChildDraft>) => {
    setChildren((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const submit = async () => {
    setError(null);
    if (!destination.trim()) return setError('La destination est obligatoire.');
    const dep = parseDateTime(departureDate, departureTime);
    if (departureDate.trim() && !dep) return setError('Date aller invalide (AAAA-MM-JJ).');
    const ret = parseDateTime(returnDate, departureTime);
    if (returnDate.trim() && !ret) return setError('Date retour invalide (AAAA-MM-JJ).');

    setBusy(true);
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) {
      setError('Session expirée, reconnecte-toi.');
      setBusy(false);
      return;
    }
    const { data: trip, error: tripErr } = await supabase
      .from('trips')
      .insert({
        user_id: userId,
        destination: destination.trim(),
        airport_code: airportCode.trim() || null,
        airline: airline.trim() || null,
        flight_number: flightNumber.trim() || null,
        departure_datetime: dep,
        arrival_datetime: arrivalTime.trim() ? parseDateTime(departureDate, arrivalTime) : null,
        return_departure_datetime: ret,
        schedule_estimated: true,
        neighborhood: neighborhood.trim() || null,
        excursion_destination: excursionDestination.trim() || null,
        excursion_neighborhood: excursionNeighborhood.trim() || null,
        status: 'brouillon',
      })
      .select()
      .single();

    if (tripErr || !trip) {
      setError(tripErr?.message ?? 'Erreur lors de la création du voyage.');
      setBusy(false);
      return;
    }

    const travelers = [
      ...Array.from({ length: Math.max(0, parseInt(adults, 10) || 0) }, () => ({
        trip_id: trip.id,
        kind: 'adult' as const,
        age: null,
        walks: null,
      })),
      ...children
        .filter((c) => c.age.trim() !== '')
        .map((c) => ({
          trip_id: trip.id,
          kind: 'child' as const,
          age: parseInt(c.age, 10),
          walks: c.walks,
        })),
    ];
    if (travelers.length > 0) {
      const { error: travErr } = await supabase.from('travelers').insert(travelers);
      if (travErr) setError(travErr.message);
    }

    setBusy(false);
    router.back();
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#fff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Section title="VOL" />
        <Field label="Compagnie + n° de vol (ex. AF276)" value={flightNumber} onChangeText={setFlightNumber} placeholder="AF276" />
        <Field label="Compagnie" value={airline} onChangeText={setAirline} placeholder="Air France" />
        <Field label="Destination (ville)" value={destination} onChangeText={setDestination} placeholder="Tokyo" />
        <Field label="Aéroport d'arrivée (code IATA)" value={airportCode} onChangeText={setAirportCode} placeholder="HND" autoCapitalize="characters" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="Date aller (AAAA-MM-JJ)" value={departureDate} onChangeText={setDepartureDate} placeholder="2026-04-12" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Heure départ" value={departureTime} onChangeText={setDepartureTime} placeholder="10:35" />
          </View>
        </View>
        <Field label="Heure d'arrivée" value={arrivalTime} onChangeText={setArrivalTime} placeholder="18:20" />
        <Field label="Date retour (AAAA-MM-JJ)" value={returnDate} onChangeText={setReturnDate} placeholder="2026-04-19" />

        <Section title="VOYAGEURS" />
        <Field label="Adultes" value={adults} onChangeText={setAdults} placeholder="2" keyboardType="number-pad" />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 14 }}>Enfants</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => setChildren((c) => c.filter((_, i) => i < Math.max(0, c.length - 1)))} style={stepBtn}>
              <Text style={stepTxt}>−</Text>
            </Pressable>
            <Text style={{ fontSize: 16, minWidth: 20, textAlign: 'center' }}>{children.length}</Text>
            <Pressable onPress={() => setChildren((c) => [...c, { age: '', walks: true }])} style={stepBtn}>
              <Text style={stepTxt}>+</Text>
            </Pressable>
          </View>
        </View>
        {children.map((c, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Field label={`Âge enfant ${i + 1}`} value={c.age} onChangeText={(v) => setChild(i, { age: v })} placeholder="4" keyboardType="number-pad" />
            </View>
            <Pressable
              onPress={() => setChild(i, { walks: !c.walks })}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 8,
                backgroundColor: c.walks ? '#e7f6ec' : '#f0f1f3',
              }}
            >
              <Text style={{ fontSize: 12, color: c.walks ? '#1c7c3d' : '#555' }}>
                {c.walks ? 'Marche' : 'Poussette'}
              </Text>
            </Pressable>
          </View>
        ))}

        <Section title="SÉJOUR" />
        <Field label="Quartier de séjour" value={neighborhood} onChangeText={setNeighborhood} placeholder="Cannaregio" />

        <Section title="EXCURSIONS (OPTIONNEL)" />
        <Text style={{ color: '#777', fontSize: 12, lineHeight: 17 }}>
          Utilise une autre ville ou un autre quartier pour les suggestions, sans modifier le lieu du séjour.
        </Text>
        <Field label="Ville d’excursion" value={excursionDestination} onChangeText={setExcursionDestination} placeholder="Burano" />
        <Field label="Quartier d’excursion" value={excursionNeighborhood} onChangeText={setExcursionNeighborhood} placeholder="Centre de Burano" />

        {error ? <Text style={{ color: 'red' }}>{error}</Text> : null}
        {busy ? (
          <ActivityIndicator style={{ marginVertical: 8 }} />
        ) : (
          <Pressable onPress={submit} style={{ backgroundColor: '#111', padding: 14, borderRadius: 10 }}>
            <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>Créer le voyage</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Section({ title }: { title: string }) {
  return <Text style={{ fontSize: 12, fontWeight: '700', color: '#888', marginTop: 8 }}>{title}</Text>;
}

function Field({
  label,
  ...props
}: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <View>
      <Text style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>{label}</Text>
      <TextInput style={inputStyle} {...props} />
    </View>
  );
}

const inputStyle = {
  borderWidth: 1,
  borderColor: '#ddd',
  borderRadius: 8,
  padding: 12,
} as const;

const stepBtn = {
  width: 36,
  height: 36,
  borderRadius: 18,
  backgroundColor: '#f0f1f3',
  alignItems: 'center',
  justifyContent: 'center',
} as const;

const stepTxt = { fontSize: 18, color: '#111' } as const;
