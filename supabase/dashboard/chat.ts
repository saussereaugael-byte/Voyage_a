import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { callMistralJson } from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/f1ce374d9daeda78f8af0e834c1c627d9a95099f/supabase/functions/_shared/ai.ts";
import {
  directSearchTheme,
  isInternalReasoningReply,
  isNearbyLocationSearch,
  isRefusalReply,
  isTravelRequest,
  normalized,
  parseDestinationRequest,
  parsePlaceQuery,
} from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/f1ce374d9daeda78f8af0e834c1c627d9a95099f/supabase/functions/_shared/chatIntents.ts";
import {
  normalizeOperations,
  type PlanningRow,
  tripDayCount,
  type TripPlanningContext,
} from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/f1ce374d9daeda78f8af0e834c1c627d9a95099f/supabase/functions/_shared/planning.ts";
import {
  isSuggestionTheme,
  saveSuggestions,
  searchAndSaveSuggestionsWithDiagnostics,
  searchNearbyLocations,
  type SuggestionInput,
  type SuggestionTheme,
  tripAreaName,
  tripLocality,
} from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/f1ce374d9daeda78f8af0e834c1c627d9a95099f/supabase/functions/_shared/places.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface ChatAction {
  type: string;
  label: string;
  suggestion_id?: string;
  theme?: SuggestionTheme;
  message?: string;
}

interface ExcursionRow {
  id: string;
  title: string;
  destination: string;
  neighborhood: string | null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function cleanText(value: unknown, maxLength = 1000): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function validDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 15 &&
    value <= 480;
}

function parseAISuggestions(
  input: unknown,
  tripId: string,
  existingTitles: string[],
): SuggestionInput[] {
  if (!Array.isArray(input)) return [];
  const names = new Set(existingTitles.map(normalized));
  const suggestions: SuggestionInput[] = [];
  for (const raw of input.slice(0, 6)) {
    const title = cleanText(raw?.title, 160);
    if (!title || names.has(normalized(title))) continue;
    names.add(normalized(title));
    const theme: SuggestionTheme = isSuggestionTheme(raw.theme)
      ? raw.theme
      : "visite";
    suggestions.push({
      trip_id: tripId,
      place_id: null,
      dedupe_key: `ai:${normalized(title).trim().replace(/\s+/g, "-")}`,
      theme,
      title,
      description: cleanText(raw.description, 1200) ||
        "Idée proposée par Mistral AI, à préciser et vérifier avant le voyage.",
      reason: cleanText(raw.reason, 1200) ||
        "Suggestion à adapter à vos dates, vos envies et vos contraintes de voyage.",
      address: cleanText(raw.address, 500) || null,
      lat: typeof raw.lat === "number" && Math.abs(raw.lat) <= 90
        ? raw.lat
        : null,
      lng: typeof raw.lng === "number" && Math.abs(raw.lng) <= 180
        ? raw.lng
        : null,
      duration_min: validDuration(raw.duration_min)
        ? Math.round(raw.duration_min)
        : 60,
      price_estimate: cleanText(raw.price_estimate, 200) || null,
      price_level: cleanText(raw.price_level, 30) || null,
      opening_hours: null,
      rating: null,
      rating_count: null,
      image_url: null,
      source_name: "Mistral AI",
      source_url: null,
      external_url: safeUrl(raw.external_url),
      ai_documented: true,
    });
  }
  return suggestions;
}

async function applyPlanning(
  supabase: SupabaseClient,
  trip: TripPlanningContext,
  messageId: string,
) {
  const { data: message, error: messageError } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("id", messageId)
    .eq("trip_id", trip.id)
    .eq("role", "assistant")
    .single();
  if (messageError || !message) {
    return json({ error: "message_not_found" }, 404);
  }
  const change = message.planning_change;
  if (
    !change || change.status !== "proposed" || !Array.isArray(change.operations)
  ) {
    return json({ error: "planning_proposal_not_found" }, 409);
  }
  const { data: planning, error: planningError } = await supabase
    .from("planning_items")
    .select("*")
    .eq("trip_id", trip.id)
    .order("day_index")
    .order("start_time");
  if (planningError) throw new Error(planningError.message);
  const operations = normalizeOperations(
    change.operations,
    (planning ?? []) as PlanningRow[],
    tripDayCount(trip, (planning ?? []) as PlanningRow[]),
  );
  if (operations.length === 0) {
    return json({ error: "planning_proposal_expired" }, 409);
  }

  const { error: applyError } = await supabase.rpc(
    "apply_planning_operations",
    {
      p_trip_id: trip.id,
      p_operations: operations,
    },
  );
  if (applyError) throw new Error(applyError.message);

  const appliedChange = {
    ...change,
    status: "applied",
    applied_at: new Date().toISOString(),
  };
  const previousActions =
    (Array.isArray(message.actions) ? message.actions : []) as ChatAction[];
  const actions = previousActions.filter((action) =>
    action?.type !== "apply_planning"
  );
  if (!actions.some((action) => action?.type === "open_planning")) {
    actions.push({ type: "open_planning", label: "Voir le planning" });
  }
  const { error: updateError } = await supabase
    .from("chat_messages")
    .update({ planning_change: appliedChange, actions })
    .eq("id", message.id);
  if (updateError) throw new Error(updateError.message);

  return json({
    reply: `${operations.length} modification(s) appliquée(s) au planning.`,
    planning_change: appliedChange,
    actions,
  });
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
    const { data: trip, error: tripError } = await supabase
      .from("trips")
      .select("*")
      .eq("id", tripId)
      .eq("user_id", userData.user.id)
      .single();
    if (tripError || !trip) return json({ error: "trip_not_found" }, 404);

    if (body.action === "apply_planning") {
      if (typeof body.message_id !== "string") {
        return json({ error: "message_id_required" }, 400);
      }
      return await applyPlanning(supabase, trip, body.message_id);
    }

    const message = cleanText(body.message, 4000);
    if (!message) return json({ error: "message_required" }, 400);

    const respondWithChatText = async (
      reply: string,
      actions: ChatAction[] = [],
      extra: Record<string, unknown> = {},
    ) => {
      const { error: userError } = await supabase.from("chat_messages").insert({
        trip_id: tripId,
        role: "user",
        content: message,
      });
      if (userError) throw new Error(userError.message);
      const { data: assistant, error: insertError } = await supabase
        .from("chat_messages")
        .insert({
          trip_id: tripId,
          role: "assistant",
          content: reply,
          actions,
          planning_change: null,
        })
        .select("*")
        .single();
      if (insertError) throw new Error(insertError.message);
      return json({ reply, actions, ...extra, message: assistant });
    };

    const destinationRequest = parseDestinationRequest(message);
    if (destinationRequest) {
      const { data: excursionData, error: excursionError } = await supabase
        .from("excursions")
        .select("id, title, destination, neighborhood")
        .eq("trip_id", tripId)
        .order("created_at");
      if (excursionError) throw new Error(excursionError.message);
      const excursions = (excursionData ?? []) as ExcursionRow[];
      const requestTitle = normalized(destinationRequest.title.trim());
      const requestDestination = normalized(
        destinationRequest.destination.trim(),
      );
      const requestNeighborhood = normalized(
        (destinationRequest.neighborhood ?? "").trim(),
      );
      const duplicate = excursions.find((excursion) => {
        const sameTitle = normalized(excursion.title.trim()) === requestTitle;
        const samePlace =
          normalized(excursion.destination.trim()) === requestDestination &&
          normalized((excursion.neighborhood ?? "").trim()) ===
            requestNeighborhood;
        return sameTitle || samePlace;
      });
      let excursion = duplicate;
      const created = !duplicate;
      if (!excursion) {
        const { data, error: insertError } = await supabase
          .from("excursions")
          .insert({
            trip_id: tripId,
            title: destinationRequest.title,
            destination: destinationRequest.destination,
            neighborhood: destinationRequest.neighborhood,
            notes: "Ajoutée depuis le chat",
          })
          .select("*")
          .single();
        if (insertError || !data) {
          throw new Error(insertError?.message ?? "Excursion non créée");
        }
        excursion = data as ExcursionRow;
      }
      const reply = created
        ? `« ${excursion.title} » a été ajoutée à tes excursions. Tu peux maintenant lancer des suggestions pour cette destination.`
        : `« ${excursion.title} » fait déjà partie de tes excursions.`;
      return await respondWithChatText(
        reply,
        [{
          type: "open_suggestions",
          label: "Ouvrir les excursions",
          theme: "visite",
        }],
        { excursion },
      );
    }

    if (isNearbyLocationSearch(message)) {
      const result = await searchNearbyLocations(trip, 6);
      const names = result.places.map((place) => place.name);
      const baseReply = names.length
        ? `Voici des quartiers et villes proches de ${tripLocality(trip)} :\n${
          names.map((name, index) => `${index + 1}. ${name}`).join("\n")
        }\n\nPour en ajouter une, réponds « Ajoute [nom] comme destination », par exemple « Ajoute ${
          names[0]
        } comme destination ».`
        : `Aucun quartier ou ville proche n’a été trouvé autour de ${
          tripLocality(trip)
        }. Tu peux aussi saisir directement « Ajoute [nom] comme destination ».`;
      const diagnosticText = result.diagnostics
        .filter((diagnostic) => diagnostic.status !== "ok")
        .map((diagnostic) =>
          `Google Places : ${diagnostic.message ?? diagnostic.status}`
        )
        .join(" · ");
      const reply = diagnosticText
        ? `${baseReply}\n\nDiagnostic : ${diagnosticText}`
        : baseReply;
      return await respondWithChatText(
        reply,
        [{
          type: "open_suggestions",
          label: "Gérer les excursions",
          theme: "visite",
        }],
        { locations: result.places, diagnostics: result.diagnostics },
      );
    }

    const placeQuery = parsePlaceQuery(message);
    if (placeQuery) {
      const reply =
        `« ${placeQuery} » peut être une nouvelle idée d’excursion. Veux-tu que je la crée comme destination, ou que je te donne simplement des informations sur ce lieu ?`;
      return await respondWithChatText(
        reply,
        [
          {
            type: "quick_reply",
            label: "Créer l’excursion",
            message: `Ajoute ${placeQuery} comme destination`,
          },
          {
            type: "quick_reply",
            label: "Obtenir des informations",
            message: `Donne-moi des informations sur ${placeQuery}`,
          },
        ],
        { clarification: { place: placeQuery } },
      );
    }

    const respondWithPlaces = async (theme: SuggestionTheme) => {
      const { suggestions, diagnostics } =
        await searchAndSaveSuggestionsWithDiagnostics(
          supabase,
          trip,
          theme,
          6,
        );
      const names = suggestions.slice(0, 3).map((suggestion) =>
        suggestion.title
      ).join(", ");
      const baseReply = suggestions.length
        ? `J’ai trouvé ${suggestions.length} lieu(x) nommé(s) près de ${
          tripAreaName(trip)
        }${
          names ? `, dont ${names}` : ""
        }. Tu peux les consulter, les enregistrer ou les ajouter au planning.`
        : `Je n’ai pas trouvé de lieu nommé assez fiable près de ${
          tripAreaName(trip)
        }. Tu peux relancer la recherche depuis le portail de suggestions.`;
      const diagnosticText = diagnostics
        .filter((diagnostic) =>
          diagnostic.status === "error" ||
          (suggestions.length === 0 && diagnostic.status !== "ok")
        )
        .map((diagnostic) =>
          `Google Places : ${diagnostic.message ?? diagnostic.status}`
        )
        .join(" · ");
      const reply = diagnosticText
        ? `${baseReply}\n\nDiagnostic : ${diagnosticText}`
        : baseReply;
      const actions = [
        ...suggestions.map((suggestion) => ({
          type: "suggestion",
          suggestion_id: suggestion.id,
          label: "Voir la suggestion",
        })),
        { type: "open_suggestions", label: "Ouvrir le portail", theme },
      ];
      await supabase.from("chat_messages").insert({
        trip_id: tripId,
        role: "user",
        content: message,
      });
      const { data: assistant, error: insertError } = await supabase
        .from("chat_messages")
        .insert({
          trip_id: tripId,
          role: "assistant",
          content: reply,
          actions,
          planning_change: null,
        })
        .select("*")
        .single();
      if (insertError) throw new Error(insertError.message);
      return json({
        reply,
        actions,
        suggestions,
        diagnostics,
        message: assistant,
      });
    };

    const [
      { data: travelers },
      { data: planning },
      { data: history },
      { data: dayThemes },
      { data: existingSuggestions },
    ] = await Promise.all([
      supabase.from("travelers").select("*").eq("trip_id", tripId),
      supabase.from("planning_items").select("*").eq("trip_id", tripId).order(
        "day_index",
      ).order("start_time"),
      supabase.from("chat_messages").select("role, content").eq(
        "trip_id",
        tripId,
      ).order("created_at", { ascending: false }).limit(10),
      supabase.from("day_themes").select("day_index, theme").eq(
        "trip_id",
        tripId,
      ),
      supabase.from("suggestions").select("title").eq("trip_id", tripId),
    ]);
    const planningRows = (planning ?? []) as PlanningRow[];
    const theme = directSearchTheme(message);
    if (theme) return await respondWithPlaces(theme);

    const context = {
      date_du_jour: new Date().toISOString(),
      destination: trip.destination,
      dates: {
        depart: trip.departure_datetime,
        retour: trip.return_departure_datetime,
      },
      quartier: tripLocality(trip),
      quartier_residence: trip.neighborhood,
      voyageurs: travelers,
      themes_par_jour: dayThemes,
      nombre_de_jours: tripDayCount(trip, planningRows),
      planning: planningRows,
      suggestions_deja_proposees: (existingSuggestions ?? []).map((
        suggestion,
      ) => suggestion.title),
    };
    let parsed: Record<string, unknown>;
    try {
      parsed = await callMistralJson([
        {
          role: "system",
          content:
            `Tu es l'assistant concret de planification de Voyage_a. Tu aides volontiers pour trouver des restaurants et activités, proposer des idées et modifier le planning. Ne refuse pas une demande valide liée au voyage. Réponds en français, clairement et brièvement, uniquement en JSON :
{"reply":string,"suggestions"?:array,"planning_operations"?:array}

Le champ reply contient uniquement la réponse visible par l'utilisateur. N'y mets jamais ton analyse, ton raisonnement, tes brouillons, tes logs ou du JSON. Si la demande est ambiguë, pose une question courte avec des options claires et ne crée aucune excursion sans confirmation explicite.

Pour des idées ou recommandations, suggestions contient 3 à 5 objets {title,theme,description,reason,duration_min,price_estimate,external_url}. theme vaut musee, gastronomie, visite, bateau, parc, shopping, famille ou sport. description et reason documentent la suggestion en lien avec le voyage. N'invente aucun établissement, adresse, horaire, tarif ou lien : si un lieu précis n'est pas certain, propose une idée de type d'activité à vérifier. Les lieux nommés et vérifiables sont recherchés séparément dans Google Places et OpenStreetMap.

Seulement si l'utilisateur demande explicitement une modification du planning, planning_operations contient des opérations ciblées :
- {"operation":"update","item_id":string,"day_index"?:number,"start_time"?:"HH:MM","duration_min"?:number,"title"?:string,"theme"?:string,"notes"?:string}
- {"operation":"delete","item_id":string}
- {"operation":"add","day_index":number,"start_time":"HH:MM","duration_min":number,"title":string,"theme":string,"notes"?:string}
Utilise uniquement les item_id du contexte pour update/delete. Ne renvoie jamais le planning complet. Ne modifie ni vol, ni dates, ni voyageurs. Si une information manque, pose une question et ne propose aucune opération. Les modifications seront visibles comme une proposition et ne seront appliquées qu'après clic de l'utilisateur.`,
        },
        ...(history ?? []).reverse().map((item) => ({
          role: item.role,
          content: item.content,
        })),
        {
          role: "user",
          content: `${JSON.stringify(context)}\n\nDemande : ${message}`,
        },
      ], 0.3);
    } catch (error) {
      if (isTravelRequest(message)) return await respondWithPlaces("visite");
      throw error;
    }

    const parsedReply = cleanText(parsed.reply, 4000);
    const safeParsedReply =
      parsedReply && !isInternalReasoningReply(parsedReply) ? parsedReply : "";
    if (
      safeParsedReply && isRefusalReply(safeParsedReply) &&
      isTravelRequest(message)
    ) {
      return await respondWithPlaces("visite");
    }
    const reply = safeParsedReply ||
      "Je n’ai pas compris. Peux-tu préciser ta demande ?";
    const aiSuggestions = parseAISuggestions(
      parsed.suggestions,
      tripId,
      (existingSuggestions ?? []).map((suggestion) => suggestion.title),
    );
    const suggestions = await saveSuggestions(supabase, aiSuggestions);
    const operations = normalizeOperations(
      parsed.planning_operations,
      planningRows,
      tripDayCount(trip, planningRows),
    );
    const planningChange = operations.length
      ? {
        status: "proposed",
        operations,
        summary: `${operations.length} modification(s) proposée(s)`,
      }
      : null;
    const actions = [
      ...suggestions.map((suggestion) => ({
        type: "suggestion",
        suggestion_id: suggestion.id,
        label: "Voir la suggestion",
      })),
      ...(suggestions.length
        ? [{ type: "open_suggestions", label: "Voir toutes les suggestions" }]
        : []),
      ...(planningChange
        ? [{ type: "apply_planning", label: "Appliquer les modifications" }]
        : []),
    ];

    await supabase.from("chat_messages").insert({
      trip_id: tripId,
      role: "user",
      content: message,
    });
    const { data: assistant, error: insertError } = await supabase
      .from("chat_messages")
      .insert({
        trip_id: tripId,
        role: "assistant",
        content: reply,
        actions,
        planning_change: planningChange,
      })
      .select("*")
      .single();
    if (insertError) throw new Error(insertError.message);

    return json({
      reply,
      actions,
      suggestions,
      planning_change: planningChange,
      message: assistant,
    });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});
