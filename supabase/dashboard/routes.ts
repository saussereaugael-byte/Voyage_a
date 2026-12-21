import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import {
  buildGoogleRoutesRequest,
  googleRoutesErrorMessage,
  googleRoutesFieldMask,
  parseGoogleTransitRoute,
} from "https://raw.githubusercontent.com/saussereaugael-byte/Voyage_a/cb0ac4532b174bb75c9f160b23bd4ca224985a32/supabase/functions/_shared/googleRoutes.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) return json({ error: "unauthorized" }, 401);
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return json({ error: "unauthorized" }, 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    const request = buildGoogleRoutesRequest(body);
    if (!request) {
      return json({
        error: "invalid_route_request",
        message:
          "Indiquez une origine, une destination, un mode de transport et une date de départ valides.",
      }, 400);
    }
    const apiKey = Deno.env.get("GOOGLE_ROUTES_API_KEY");
    if (!apiKey) {
      return json({
        error: "routes_not_configured",
        message: "Google Routes API n’est pas configurée côté Supabase.",
      }, 503);
    }

    let response: Response;
    try {
      response = await fetch(
        "https://routes.googleapis.com/directions/v2:computeRoutes",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask": googleRoutesFieldMask(request.travelMode),
          },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(20000),
        },
      );
    } catch {
      return json({
        error: "routes_unavailable",
        message: "Le service Google Routes est momentanément indisponible.",
      }, 502);
    }
    if (!response.ok) {
      return json({
        error: "google_routes_error",
        message: googleRoutesErrorMessage(response.status),
      }, response.status === 400 ? 400 : 502);
    }
    const payload = await response.json().catch(() => null);
    const route = parseGoogleTransitRoute(payload, request.travelMode);
    if (!route) {
      return json({
        error: "no_route_found",
        message: "Aucun itinéraire n’a été trouvé pour ce mode de transport.",
      }, 404);
    }
    return json({ route });
  } catch {
    return json({
      error: "routes_unavailable",
      message: "Le calcul de l’itinéraire a échoué. Réessayez plus tard.",
    }, 500);
  }
});
