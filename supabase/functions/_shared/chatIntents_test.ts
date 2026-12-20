import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  directSearchTheme,
  isInternalReasoningReply,
  isNearbyLocationSearch,
  isRefusalReply,
  isTravelRequest,
  parseDestinationRequest,
  parsePlaceQuery,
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

Deno.test("le chat distingue ajout de destination et recherche de zones", () => {
  assertEquals(parseDestinationRequest("Ajoute Burano comme destination"), {
    title: "Burano",
    destination: "Burano",
    neighborhood: null,
  });
  assertEquals(
    parseDestinationRequest("Ajoute Pont des soupirs comme destination"),
    {
      title: "Pont des soupirs",
      destination: "Pont des soupirs",
      neighborhood: null,
    },
  );
  assertEquals(parseDestinationRequest("Je veux explorer San Marco"), {
    title: "San Marco",
    destination: "San Marco",
    neighborhood: null,
  });
  assertEquals(parseDestinationRequest("Ajoute le quartier Rialto à Venise"), {
    title: "Rialto",
    destination: "Venise",
    neighborhood: "Rialto",
  });
  assertEquals(parseDestinationRequest("Ajoute Le Marais comme destination"), {
    title: "Le Marais",
    destination: "Le Marais",
    neighborhood: null,
  });
  assertEquals(parseDestinationRequest("Visiter des musées"), null);
  assertEquals(parseDestinationRequest("Je veux visiter des musées"), null);
  assertEquals(
    parseDestinationRequest("Ajoute le restaurant au planning"),
    null,
  );
  assertEquals(
    isNearbyLocationSearch("Quels quartiers sont proches de Cannaregio ?"),
    true,
  );
  assertEquals(
    isNearbyLocationSearch("Donne-moi les villes près de Venise"),
    true,
  );
  assertEquals(
    isNearbyLocationSearch("Recherche des restaurants à Venise"),
    false,
  );
});

Deno.test("un lieu seul demande une clarification sans exposer le raisonnement IA", () => {
  assertEquals(parsePlaceQuery("Pont des soupirs?"), "Pont des soupirs");
  assertEquals(parsePlaceQuery("Burano ?"), "Burano");
  assertEquals(parsePlaceQuery("Bonjour ?"), null);
  assertEquals(parsePlaceQuery("Restaurant ?"), null);
  assertEquals(parsePlaceQuery("Comment aller à Burano ?"), null);
  assertEquals(
    parsePlaceQuery("Donne-moi des informations sur Burano ?"),
    null,
  );
  assertEquals(parsePlaceQuery("Ajoute Burano comme destination"), null);
  assertEquals(
    isInternalReasoningReply("Analyse : l’utilisateur veut une excursion"),
    true,
  );
  assertEquals(
    isInternalReasoningReply('```json\n{"reasoning":"secret"}'),
    true,
  );
  assertEquals(
    isInternalReasoningReply("Veux-tu créer cette excursion ?"),
    false,
  );
});

Deno.test("les refus Mistral sur un voyage déclenchent le secours local", () => {
  assertEquals(isTravelRequest("Organise mon séjour à Rome"), true);
  assertEquals(isTravelRequest("Écris une recette de gâteau"), false);
  assertEquals(isRefusalReply("Je ne peux répondre à votre demande"), true);
  assertEquals(isRefusalReply("Voici trois musées à visiter"), false);
});
