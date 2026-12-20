import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  directSearchTheme,
  isRefusalReply,
  isTravelRequest,
} from "./chatIntents.ts";

Deno.test("directSearchTheme route les demandes concrètes vers les lieux", () => {
  assertEquals(directSearchTheme("Je cherche un restaurant"), "gastronomie");
  assertEquals(directSearchTheme("Donne-moi des idées d'activités"), "visite");
  assertEquals(directSearchTheme("Que puis-je visiter à Rome ?"), "visite");
  assertEquals(directSearchTheme("Bonjour"), null);
});

Deno.test("directSearchTheme préserve les modifications du planning", () => {
  assertEquals(directSearchTheme("Supprime le restaurant du planning"), null);
  assertEquals(directSearchTheme("Alléger le programme de mardi"), null);
});

Deno.test("les refus Mistral sur un voyage déclenchent le secours local", () => {
  assertEquals(isTravelRequest("Organise mon séjour à Rome"), true);
  assertEquals(isTravelRequest("Écris une recette de gâteau"), false);
  assertEquals(isRefusalReply("Je ne peux répondre à votre demande"), true);
  assertEquals(isRefusalReply("Voici trois musées à visiter"), false);
});
