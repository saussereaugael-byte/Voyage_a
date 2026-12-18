import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  normalizeOperations,
  type PlanningRow,
  tripDayCount,
  type TripPlanningContext,
} from "./planning.ts";

const planning: PlanningRow[] = [
  {
    id: "item-1",
    day_index: 0,
    start_time: "09:00",
    duration_min: 120,
    title: "Musée à préciser",
    theme: "musee",
    notes: null,
  },
  {
    id: "item-2",
    day_index: 1,
    start_time: "14:00",
    duration_min: 90,
    title: "Visite à préciser",
    theme: "visite",
    notes: null,
  },
];

Deno.test("normalizeOperations accepte uniquement des modifications ciblées valides", () => {
  const result = normalizeOperations(
    [
      {
        operation: "update",
        item_id: "item-1",
        start_time: "10:30",
        duration_min: 45,
      },
      { operation: "delete", item_id: "item-2" },
      {
        operation: "add",
        day_index: 1,
        start_time: "19:00",
        duration_min: 90,
        title: "Restaurant nommé",
        theme: "gastronomie",
      },
    ],
    planning,
    3,
  );

  assertEquals(result, [
    {
      operation: "update",
      item_id: "item-1",
      start_time: "10:30",
      duration_min: 45,
    },
    { operation: "delete", item_id: "item-2" },
    {
      operation: "add",
      day_index: 1,
      start_time: "19:00",
      duration_min: 90,
      title: "Restaurant nommé",
      theme: "gastronomie",
      notes: "",
    },
  ]);
});

Deno.test("normalizeOperations rejette les identifiants étrangers et les remplacements complets", () => {
  const result = normalizeOperations(
    [
      { operation: "delete", item_id: "another-trip-item" },
      { operation: "update", item_id: "another-trip-item", title: "Interdit" },
      ...planning.map((item) => ({ ...item, operation: undefined })),
    ],
    planning,
    3,
  );

  assertEquals(result, []);
});

Deno.test("normalizeOperations rejette une opération plutôt que de valider ses champs partiellement", () => {
  const result = normalizeOperations(
    [
      {
        operation: "update",
        item_id: "item-1",
        title: "Titre valide",
        start_time: "25:00",
      },
      {
        operation: "update",
        item_id: "item-1",
        title: "Titre valide",
        day_index: 99,
      },
      {
        operation: "add",
        day_index: 0,
        start_time: "09:00",
        title: "Durée invalide",
        duration_min: 5,
      },
      {
        operation: "add",
        day_index: 0,
        start_time: "09:00",
        title: "Thème invalide",
        theme: "inconnu",
      },
    ],
    planning,
    3,
  );

  assertEquals(result, []);
});

Deno.test("tripDayCount borne le nombre de jours et inclut le jour de retour", () => {
  const trip: TripPlanningContext = {
    id: "trip-1",
    destination: "Rome",
    neighborhood: null,
    departure_datetime: "2026-05-10T12:00:00.000Z",
    return_departure_datetime: "2026-05-12T12:00:00.000Z",
  };
  assertEquals(tripDayCount(trip, []), 3);
  assertEquals(
    tripDayCount({
      ...trip,
      return_departure_datetime: "2026-07-10T12:00:00.000Z",
    }, []),
    60,
  );
});
