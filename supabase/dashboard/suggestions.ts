import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { callMistralJson } from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/c6838a27612567a096888b7eae148c701804cc77/supabase/functions/_shared/ai.ts";
import {
  isSuggestionTheme,
  placeToSuggestion,
  saveSuggestions,
  searchPlacesWithDiagnostics,
  type SuggestionInput,
  type SuggestionTheme,
  tripLocality,
  type TripPlaceContext,
} from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/c6838a27612567a096888b7eae148c701804cc77/supabase/functions/_shared/places.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface TravelerContext {
  kind: string;
  age: number | null;
  walks: boolean | null;
}

interface DayThemeContext {
  day_index: number;
  theme: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function documentWithAI(
  trip: TripPlaceContext,
  travelers: TravelerContext[],
  dayThemes: DayThemeContext[],
  suggestions: SuggestionInput[],
): Promise<SuggestionInput[]> {
  if (!Deno.env.get("MISTRAL_API_KEY") || suggestions.length === 0) {
    return suggestions;
  }
  try {
    const parsed = await callMistralJson([
      {
        role: "system",
        content:
          `Tu documentes des suggestions pour une application de voyage. Réponds en français uniquement en JSON avec la forme {"documentations":[{"dedupe_key":string,"description":string,"reason":string,"duration_min":number|null,"price_estimate":string|null}]}.
Tu dois utiliser exclusivement les lieux fournis : ne crée aucun lieu, ne change aucun nom et n'invente ni adresse, ni horaire, ni tarif. duration_min est une durée conseillée réaliste et price_estimate reste null si le prix est inconnu. reason explique le lien avec les dates, les voyageurs et les thèmes du voyage.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          voyage: trip,
          voyageurs: travelers,
          themes_par_jour: dayThemes,
          lieux: suggestions.map((suggestion) => ({
            dedupe_key: suggestion.dedupe_key,
            nom: suggestion.title,
            description_source: suggestion.description,
            adresse: suggestion.address,
            horaires_source: suggestion.opening_hours,
            niveau_prix_source: suggestion.price_level,
            note_source: suggestion.rating,
            theme: suggestion.theme,
          })),
        }),
      },
    ]);
    const documentations = new Map<string, Record<string, unknown>>();
    const rawDocumentations = parsed.documentations;
    for (
      const value of Array.isArray(rawDocumentations) ? rawDocumentations : []
    ) {
      if (!value || typeof value !== "object") continue;
      const doc = value as Record<string, unknown>;
      if (typeof doc.dedupe_key === "string") {
        documentations.set(doc.dedupe_key, doc);
      }
    }
    return suggestions.map((suggestion) => {
      const doc = documentations.get(suggestion.dedupe_key);
      if (!doc) return suggestion;
      return {
        ...suggestion,
        description:
          typeof doc.description === "string" && doc.description.trim()
            ? doc.description.trim()
            : suggestion.description,
        reason: typeof doc.reason === "string" && doc.reason.trim()
          ? doc.reason.trim()
          : suggestion.reason,
        duration_min:
          typeof doc.duration_min === "number" && doc.duration_min >= 15 &&
            doc.duration_min <= 480
            ? Math.round(doc.duration_min)
            : suggestion.duration_min,
        price_estimate:
          typeof doc.price_estimate === "string" && doc.price_estimate.trim()
            ? doc.price_estimate.trim()
            : suggestion.price_estimate,
        ai_documented: true,
      };
    });
  } catch {
    return suggestions;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return json({ error: "unauthorized" }, 401);

    const body = await req.json();
    const tripId = typeof body.trip_id === "string" ? body.trip_id : "";
    const theme: SuggestionTheme = isSuggestionTheme(body.theme)
      ? body.theme
      : "visite";
    const { data: trip, error: tripError } = await supabase
      .from("trips")
      .select(
        "id, destination, neighborhood, excursion_destination, excursion_neighborhood",
      )
      .eq("id", tripId)
      .eq("user_id", userData.user.id)
      .single();
    if (tripError || !trip) return json({ error: "trip_not_found" }, 404);

    const excursionId = typeof body.excursion_id === "string"
      ? body.excursion_id
      : null;
    let searchTrip = trip;
    let selectedExcursionId: string | null = null;
    if (excursionId) {
      const { data: excursion, error: excursionError } = await supabase
        .from("excursions")
        .select("id, destination, neighborhood")
        .eq("id", excursionId)
        .eq("trip_id", tripId)
        .single();
      if (excursionError || !excursion) {
        return json({ error: "excursion_not_found" }, 404);
      }
      selectedExcursionId = excursion.id;
      searchTrip = {
        ...trip,
        excursion_destination: excursion.destination,
        excursion_neighborhood: excursion.neighborhood,
      };
    }

    const [{ data: travelers }, { data: dayThemes }] = await Promise.all([
      supabase.from("travelers").select("kind, age, walks").eq(
        "trip_id",
        tripId,
      ),
      supabase.from("day_themes").select("day_index, theme").eq(
        "trip_id",
        tripId,
      ),
    ]);
    const result = await searchPlacesWithDiagnostics(searchTrip, theme, 8);
    const draft = result.places.map((place) =>
      placeToSuggestion(place, searchTrip, theme, selectedExcursionId)
    );
    const documented = await documentWithAI(
      searchTrip,
      travelers ?? [],
      dayThemes ?? [],
      draft,
    );
    const suggestions = await saveSuggestions(supabase, documented);

    return json({
      suggestions,
      providers: [
        ...new Set(suggestions.map((suggestion) => suggestion.source_name)),
      ],
      diagnostics: result.diagnostics,
      message: suggestions.length
        ? `${suggestions.length} suggestion(s) documentée(s) pour ${
          tripLocality(searchTrip)
        }.`
        : "Aucun lieu nommé trouvé. Élargis la recherche ou réessaie plus tard.",
    });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});
