import {
  isSuggestionTheme,
  type SuggestionTheme,
  type TripPlaceContext,
} from "./places.ts";

export interface TripPlanningContext extends TripPlaceContext {
  departure_datetime: string | null;
  return_departure_datetime: string | null;
}

export interface PlanningRow {
  id: string;
  day_index: number;
  start_time: string | null;
  duration_min: number | null;
  title: string;
  theme: string | null;
  notes: string | null;
}

export interface PlanningOperation {
  operation: "add" | "update" | "delete";
  item_id?: string;
  day_index?: number;
  start_time?: string;
  duration_min?: number;
  title?: string;
  theme?: SuggestionTheme;
  notes?: string;
}

function cleanText(value: unknown, maxLength = 1000): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function validTime(value: unknown): value is string {
  return typeof value === "string" &&
    /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
}

function validDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 15 &&
    value <= 480;
}

export function tripDayCount(
  trip: TripPlanningContext,
  planning: PlanningRow[],
): number {
  if (trip.departure_datetime && trip.return_departure_datetime) {
    const start = new Date(trip.departure_datetime);
    const end = new Date(trip.return_departure_datetime);
    const startUtc = Date.UTC(
      start.getFullYear(),
      start.getMonth(),
      start.getDate(),
    );
    const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
    return Math.min(
      60,
      Math.max(1, Math.round((endUtc - startUtc) / 86400000) + 1),
    );
  }
  return Math.max(1, ...planning.map((item) => item.day_index + 1));
}

export function normalizeOperations(
  input: unknown,
  planning: PlanningRow[],
  dayCount: number,
): PlanningOperation[] {
  if (!Array.isArray(input)) return [];
  const itemIds = new Set(planning.map((item) => item.id));
  const operations: PlanningOperation[] = [];
  for (const raw of input.slice(0, 30)) {
    if (!raw || typeof raw !== "object") continue;
    const operation = raw.operation;
    if (operation === "delete") {
      if (typeof raw.item_id === "string" && itemIds.has(raw.item_id)) {
        operations.push({ operation: "delete", item_id: raw.item_id });
      }
      continue;
    }
    if (operation === "update") {
      if (typeof raw.item_id !== "string" || !itemIds.has(raw.item_id)) {
        continue;
      }
      const validDay = Number.isInteger(raw.day_index) && raw.day_index >= 0 &&
        raw.day_index < dayCount;
      if (raw.day_index !== undefined && !validDay) continue;
      if (raw.start_time !== undefined && !validTime(raw.start_time)) continue;
      if (raw.duration_min !== undefined && !validDuration(raw.duration_min)) {
        continue;
      }
      if (raw.title !== undefined && !cleanText(raw.title, 160)) continue;
      if (raw.theme !== undefined && !isSuggestionTheme(raw.theme)) continue;
      if (raw.notes !== undefined && typeof raw.notes !== "string") continue;
      const update: PlanningOperation = {
        operation: "update",
        item_id: raw.item_id,
      };
      if (validDay) update.day_index = raw.day_index;
      if (validTime(raw.start_time)) update.start_time = raw.start_time;
      if (validDuration(raw.duration_min)) {
        update.duration_min = Math.round(raw.duration_min);
      }
      if (cleanText(raw.title, 160)) update.title = cleanText(raw.title, 160);
      if (isSuggestionTheme(raw.theme)) update.theme = raw.theme;
      if (typeof raw.notes === "string") update.notes = cleanText(raw.notes);
      if (Object.keys(update).length > 2) operations.push(update);
      continue;
    }
    if (operation === "add") {
      const title = cleanText(raw.title, 160);
      const validDay = Number.isInteger(raw.day_index) && raw.day_index >= 0 &&
        raw.day_index < dayCount;
      if (!title || !validDay || !validTime(raw.start_time)) continue;
      if (raw.duration_min !== undefined && !validDuration(raw.duration_min)) {
        continue;
      }
      if (raw.theme !== undefined && !isSuggestionTheme(raw.theme)) continue;
      if (raw.notes !== undefined && typeof raw.notes !== "string") continue;
      operations.push({
        operation: "add",
        title,
        day_index: raw.day_index,
        start_time: raw.start_time,
        duration_min: validDuration(raw.duration_min)
          ? Math.round(raw.duration_min)
          : 60,
        theme: isSuggestionTheme(raw.theme) ? raw.theme : "visite",
        notes: cleanText(raw.notes),
      });
    }
  }
  return operations;
}
