-- A saved playlist can be shared by a link (/studio?pl=<share_id>). The id is
-- made the first time its owner asks (lib/data/playlists.js sharePlaylist)
-- and is the ONLY public way to a playlist: getSharedPlaylist reads by it and
-- nothing lists them. Null: never shared.

alter table playlists add column share_id text;
create unique index playlists_share_id on playlists (share_id) where share_id is not null;
