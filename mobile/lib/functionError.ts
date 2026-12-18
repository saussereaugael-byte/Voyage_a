interface FunctionErrorShape {
  message?: string;
  context?: {
    json?: () => Promise<unknown>;
  };
}

function cleanMessage(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[clé masquée]')
    .replace(/([?&](?:key|api_key)=)[^&\s]+/gi, '$1[masquée]')
    .slice(0, 500);
}

export async function functionErrorMessage(error: unknown): Promise<string> {
  const candidate: FunctionErrorShape = error && typeof error === 'object'
    ? error as FunctionErrorShape
    : { message: String(error) };
  if (typeof candidate.context?.json === 'function') {
    try {
      const body = await candidate.context.json();
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
        return cleanMessage(body.error);
      }
    } catch {
      return cleanMessage(candidate.message ?? 'Erreur Edge Function inconnue.');
    }
  }
  return cleanMessage(candidate.message ?? String(error));
}
