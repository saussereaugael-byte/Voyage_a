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

export function isRefusalReply(reply: string): boolean {
  return /je ne peux|je ne suis pas en mesure|impossible de repondre|desole.*(pas|impossible)/
    .test(normalized(reply));
}
