-- Saved playlists (public/js/automix.js): an account's named lists of songs
-- for the mix view's automix. Owner-only both ways, no public read
-- (lib/data/playlists.js, held by test/data.test.js). `data` is the playlist
-- as the engine keeps it: entries naming where each song comes from (never
-- a song's session) and its fade / length / tempo settings. One per name.

create table playlists (
  id          text primary key,
  owner_id    text not null references "user" (id) on delete cascade,
  name        text not null,
  data        text not null,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index playlists_owner_name on playlists (owner_id, name);
