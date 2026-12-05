-- How many of a compose turn's replies ran into the reply length limit
-- (stop_reason "max_tokens", mcp/composeTurn.mjs) and were sent back to carry
-- on. What says whether COMPOSE_MAX_REPLY_TOKENS is too low: null on turns
-- from before the count was kept, 0 on a turn that never hit it.

alter table compose_turns add column cutoffs integer;
