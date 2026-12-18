// Edge Function Voyage_a — chatbot IA (EC-08)
// Reçoit { trip_id, message }, appelle Mistral, met à jour le planning si demandé.
// Secret requis : supabase secrets set MISTRAL_API_KEY=...
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.1';

const MISTRAL_API_KEY = Deno.env.get('MISTRAL_API_KEY') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } });

    const { trip_id, message } = await req.json();

    const { data: trip } = await supabase.from('trips').select('*').eq('id', trip_id).single();
    const { data: travelers } = await supabase.from('travelers').select('*').eq('trip_id', trip_id);
    const { data: planning } = await supabase.from('planning_items').select('*').eq('trip_id', trip_id).order('day_index').order('start_time');
    const { data: history } = await supabase.from('chat_messages').select('role, content').eq('trip_id', trip_id).order('created_at', { ascending: false }).limit(10);

    const context = {
      destination: trip?.destination,
      depart: trip?.departure_datetime,
      retour: trip?.return_departure_datetime,
      quartier: trip?.neighborhood,
      voyageurs: travelers,
      planning: planning?.map((p) => ({ day_index: p.day_index, start_time: p.start_time, duration_min: p.duration_min, title: p.title })),
    };

    const systemPrompt = `Tu es l'assistant de planification de voyage de Voyage_a.
Contexte du voyage : ${JSON.stringify(context, null, 2)}
L'utilisateur te fait un retour en langage naturel. Réponds en français, brièvement.
Si (et seulement si) il demande de modifier le planning, inclus un champ "planning" contenant le planning MODIFIÉ complet (même format que le champ planning du contexte : liste d'objets {day_index, start_time, duration_min, title}).
Réponds UNIQUEMENT en JSON : { "reply": string, "planning"?: array }.`;

    const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${MISTRAL_API_KEY}` },
      body: JSON.stringify({
        model: 'mistral-large-latest',
        messages: [
          { role: 'system', content: systemPrompt },
          ...(history ?? []).reverse().map((m) => ({ role: m.role, content: m.content })),
          { role: 'user', content: message },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.3,
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Mistral ${res.status}: ${detail.slice(0, 200)}`);
    }
    const completion = await res.json();
    const raw: string = completion.choices?.[0]?.message?.content ?? '';
    let parsed: { reply?: string; planning?: unknown };
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { reply: raw || 'Désolé, je n’ai pas compris.' };
    }
    const reply: string = typeof parsed.reply === 'string' && parsed.reply ? parsed.reply : 'Désolé, je n’ai pas compris.';
    let planningChange = null;

    if (Array.isArray(parsed.planning) && parsed.planning.length > 0) {
      const rows = parsed.planning
        .filter((p) => typeof p?.day_index === 'number' && typeof p?.title === 'string')
        .map((p) => ({
          trip_id,
          day_index: p.day_index,
          start_time: typeof p.start_time === 'string' ? p.start_time : null,
          duration_min: typeof p.duration_min === 'number' ? p.duration_min : null,
          title: p.title,
          transport_mode: p.transport_mode ?? null,
          transport_price: typeof p.transport_price === 'number' ? p.transport_price : null,
        }));
      if (rows.length > 0) {
        await supabase.from('planning_items').delete().eq('trip_id', trip_id);
        await supabase.from('planning_items').insert(rows);
        planningChange = { replaced: rows.length };
      }
    }

    await supabase.from('chat_messages').insert([
      { trip_id, role: 'user', content: message },
      { trip_id, role: 'assistant', content: reply, planning_change: planningChange },
    ]);

    return new Response(JSON.stringify({ reply, planning_change: planningChange }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
