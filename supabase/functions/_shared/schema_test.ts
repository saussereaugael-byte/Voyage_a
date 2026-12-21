import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("le schéma Supabase peut être rejoué sur une base existante", async () => {
  const schema = await Deno.readTextFile(
    new URL("../../schema.sql", import.meta.url),
  );
  const types = ["trip_status", "traveler_kind", "theme_type", "chat_role"];
  for (const type of types) {
    assert(schema.includes(`create type public.${type}`));
  }
  assertEquals(
    schema.match(/exception when duplicate_object then null;/g)?.length,
    types.length,
  );

  const tables = [
    "profiles",
    "trips",
    "excursions",
    "travelers",
    "themes",
    "activities",
    "day_themes",
    "planning_items",
    "suggestions",
    "chat_messages",
  ];
  for (const table of tables) {
    assert(schema.includes(`create table if not exists public.${table}`));
  }

  const policies = [
    ...schema.matchAll(/create policy "([^"]+)" on public\.([a-z_]+)/g),
  ];
  assert(policies.length >= 10);
  for (const match of policies) {
    assert(
      schema.includes(
        `drop policy if exists "${match[1]}" on public.${match[2]};`,
      ),
    );
  }

  assert(
    schema.includes(
      "alter table public.chat_messages add column if not exists actions",
    ),
  );
  assert(
    schema.includes(
      "alter table public.trips add column if not exists excursion_destination",
    ),
  );
  assert(
    schema.includes(
      "alter table public.trips add column if not exists excursion_neighborhood",
    ),
  );
  assert(
    schema.includes(
      "alter table public.trips add column if not exists residence_address",
    ),
  );
  assert(
    schema.includes(
      "alter table public.suggestions add column if not exists excursion_id",
    ),
  );
  assert(
    schema.includes(
      "alter table public.planning_items add column if not exists excursion_id",
    ),
  );
  assert(
    schema.includes(
      "create or replace function public.apply_planning_operations",
    ),
  );
  assert(
    schema.includes(
      "create or replace function public.add_suggestion_to_planning",
    ),
  );
});
