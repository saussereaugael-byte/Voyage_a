import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { callMistralJson } from "./ai.ts";

function restoreKey(value: string | undefined) {
  if (value === undefined) Deno.env.delete("MISTRAL_API_KEY");
  else Deno.env.set("MISTRAL_API_KEY", value);
}

Deno.test("callMistralJson ne retourne pas le contenu brut non JSON", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("MISTRAL_API_KEY");
  Deno.env.set("MISTRAL_API_KEY", "test-secret");
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          choices: [{
            message: { content: "Analyse interne : je vais répondre" },
          }],
        }),
      ),
    );
  try {
    assertEquals(await callMistralJson([]), {});
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey(originalKey);
  }
});

Deno.test("callMistralJson conserve une réponse JSON valide", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("MISTRAL_API_KEY");
  Deno.env.set("MISTRAL_API_KEY", "test-secret");
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          choices: [{
            message: { content: JSON.stringify({ reply: "Bonjour" }) },
          }],
        }),
      ),
    );
  try {
    assertEquals(await callMistralJson([]), { reply: "Bonjour" });
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey(originalKey);
  }
});
