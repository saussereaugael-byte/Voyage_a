export async function callMistralJson(
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  temperature = 0.2,
): Promise<Record<string, unknown>> {
  const apiKey = Deno.env.get("MISTRAL_API_KEY") ?? "";
  if (!apiKey) throw new Error("MISTRAL_API_KEY is not configured");
  const response = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "mistral-large-latest",
      messages,
      response_format: { type: "json_object" },
      temperature,
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Mistral ${response.status}: ${detail.slice(0, 200)}`);
  }
  const completion = await response.json();
  const raw = completion.choices?.[0]?.message?.content ?? "";
  const content = typeof raw === "string" ? raw : JSON.stringify(raw);
  try {
    const parsed: unknown = JSON.parse(content);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { reply: content };
  } catch {
    return { reply: content };
  }
}
