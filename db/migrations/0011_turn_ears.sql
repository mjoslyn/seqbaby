-- What a compose turn's record could not say once levels, the listen and the
-- critic changed (mcp/composeTurn.mjs, lib/data/composeTurns.js).
--
-- effort:       the effort the turn ran at (medium, or high for a whole song)
-- critic_model: the model that reviewed it, when one did (not the composer's)
-- critic_usd:   that review's share of cost_usd, priced at its own model.
--               tokens_in / tokens_out and cost_usd include the critic.
-- listens:      how many times the song was played back (0, 1 or 2)
-- hear_left:    what the second listen still found (hear_notes is the first's)
-- balanced:     how many parts code moved by what the meters read
-- hear_by:      who listened: `server` (the job's own browser) or `panel`
-- All null on a turn recorded before this.
--
-- hear_why may now carry two codes when both listeners came to nothing:
-- `server:error+timeout`.

alter table compose_turns add column effort text;
alter table compose_turns add column critic_model text;
alter table compose_turns add column critic_usd real;
alter table compose_turns add column listens integer;
alter table compose_turns add column hear_left integer;
alter table compose_turns add column balanced integer;
alter table compose_turns add column hear_by text;
