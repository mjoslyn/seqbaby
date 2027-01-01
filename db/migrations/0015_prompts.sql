-- Saved prompts: words an account says to compose again and again
-- ("intricate breakbeats"), for the compose panel and the FM-1. Owner-only
-- both ways, no public read (lib/data/prompts.js, held by test/data.test.js).
-- A prompt is its own name: one row per text.

create table prompts (
  id          text primary key,
  owner_id    text not null references "user" (id) on delete cascade,
  text        text not null,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index prompts_owner_text on prompts (owner_id, text);
