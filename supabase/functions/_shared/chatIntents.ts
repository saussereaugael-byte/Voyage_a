import { type SuggestionTheme, themeFromMessage } from "./places.ts";

export function normalized(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function directSearchTheme(message: string): SuggestionTheme | null {
  const text = normalized(message);
  const strongModification =
    /deplace|supprime|retire|allege|reorganise|remplace|plus de|moins de/
      .test(text);
  if (strongModification) return null;
  const weakModification = /planning|programme|ajoute/.test(text);
  const explicitSearch =
    /cherche|recherche|trouve|trouver|propose|suggere|restaur|manger|que faire|a voir|idee|activite|visite|visiter|decouvrir|sortie/
      .test(text);
  const theme = themeFromMessage(message);
  if (theme && (!weakModification || explicitSearch)) return theme;
  return explicitSearch ? "visite" : null;
}

export function isTravelRequest(message: string): boolean {
  return /voyage|sejour|planning|programme|destination|activite|visite|restaur|manger|que faire|a voir|idee|sortie|decouvrir|hotel|transport/
    .test(normalized(message));
}

export interface DestinationRequest {
  title: string;
  destination: string;
  neighborhood: string | null;
}

function cleanDestination(value: string): string {
  return value
    .replace(
      /\s+(?:comme|pour|dans|sur)\s+(?:ma|mon|le|la|les)?\s*(?:destination|voyage|excursion|planning).*$/i,
      "",
    )
    .replace(/\s+(?:à|a|dans)\s+(?:mes\s+)?(?:excursions|destinations).*$/i, "")
    .replace(/[.!?,;]+$/, "")
    .replace(/^(?:à|a|de|du|des)\s+/i, "")
    .trim()
    .slice(0, 160);
}

export function parseDestinationRequest(
  message: string,
): DestinationRequest | null {
  const patterns = [
    /(?:ajoute|ajouter|crée|creer)\s+(?:une?\s+)?((?:le\s+)?quartier\s+.+)/i,
    /(?:ajoute|ajouter|crée|creer)\s+(?:une?\s+)?(?:destination|excursion)\s+(?:à|a|de|du|des|le|la|les|l'|l’)?\s*(.+)/i,
    /(?:ajoute|ajouter)\s+(?:à|a|de|du|des)?\s*(.+?)\s+(?:comme|en tant que)\s+(?:destination|excursion)/i,
    /(?:je veux|je souhaite|je voudrais)\s+(?:explorer|visiter|découvrir|decouvrir|aller\s+(?:à|a))\s+(.+)/i,
    /^(?:explorer|visiter|découvrir|decouvrir)\s+(.+)/i,
    /(?:ajoute|ajouter)\s+(.+?)\s+(?:à|a|dans)\s+(?:mes\s+)?(?:excursions|destinations)/i,
  ];
  for (const pattern of patterns) {
    const match = message.trim().match(pattern);
    const destination = match?.[1] ? cleanDestination(match[1]) : "";
    if (!destination) continue;
    if (
      !/^(?:ajoute|ajouter|crée|creer)\b/i.test(message.trim()) &&
      themeFromMessage(destination)
    ) continue;
    const quarter = destination.match(
      /^(?:le\s+)?quartier\s+(.+?)\s+(?:à|a|de|du)\s+(.+)$/i,
    );
    if (quarter) {
      return {
        title: quarter[1].trim(),
        destination: quarter[2].trim(),
        neighborhood: quarter[1].trim(),
      };
    }
    return { title: destination, destination, neighborhood: null };
  }
  return null;
}

export function isNearbyLocationSearch(message: string): boolean {
  if (parseDestinationRequest(message)) return false;
  const text = normalized(message);
  const area = /quartier|ville|destination|localite|commune|environs|alentours/;
  const proximity = /proche|proximite|alentours|autour|voisin|pres de|environs/;
  const search =
    /cherche|recherche|trouve|quels|quelles|donne|affiche|montre|liste|connai|decouvrir|explorer|propose|suggere/;
  return area.test(text) && proximity.test(text) && search.test(text);
}

export function parsePlaceQuery(message: string): string | null {
  const trimmed = message.trim();
  if (!/\?\s*$/.test(trimmed)) return null;
  if (
    directSearchTheme(trimmed) || parseDestinationRequest(trimmed) ||
    isNearbyLocationSearch(trimmed)
  ) {
    return null;
  }
  const candidate = trimmed.replace(/\?+\s*$/, "").trim();
  if (!candidate || candidate.length > 160 || /[\n\r]/.test(candidate)) {
    return null;
  }
  const name = candidate.replace(/[.!?,;:]+$/, "").trim();
  const text = normalized(name);
  if (
    !name ||
    /^(?:bonjour|salut|merci|oui|non|ca|cela|ceci|comment|pourquoi|quand|ou|qui|que|quel|quels|quelles|est|sont|peux|peut|donne|affiche|montre|explique|renseigne|je|tu|il|elle|nous|vous|ils|elles)\b/
      .test(text) ||
    /\b(?:je|tu|nous|vous|il|elle|ils|elles|est|sont|veux|voudrais|souhaite|cherche|recherche|ajoute|ajouter|visite|visiter|manger|faire)\b/
      .test(text)
  ) {
    return null;
  }
  return name;
}

export function isInternalReasoningReply(reply: string): boolean {
  const trimmed = reply.trim();
  const text = normalized(trimmed);
  return /^(?:analyse|analysis|raisonnement|reasoning|reflexion|log|debug|etape par etape|step by step|je vais analyser)\b/
    .test(text) ||
    /^l['’]utilisateur demande\b/i.test(trimmed) ||
    /```/.test(trimmed) ||
    (/^\s*[\[{]/.test(trimmed) &&
      /"(?:analysis|reasoning|reflexion|raisonnement|reply)"\s*:/i.test(
        trimmed,
      ));
}

export function isRefusalReply(reply: string): boolean {
  return /je ne peux|je ne suis pas en mesure|impossible de repondre|desole.*(pas|impossible)/
    .test(normalized(reply));
}
