-- A compose turn planned by one model and built by another (mcp/planner.mjs).
--
-- planned:       1 when a plan was made and used, 0 when one was asked for and
--                none came back (the turn then ran unplanned), null when no
--                plan was asked for
-- planner_model: the model asked to plan it
-- planner_usd:   the plan's share of cost_usd, priced at its own model.
--                tokens_in / tokens_out and cost_usd include the plan.
-- plan_checks:   how many times the turn was sent back for parts of the plan
--                it had left out
-- All null on a turn recorded before this.

alter table compose_turns add column planned integer;
alter table compose_turns add column planner_model text;
alter table compose_turns add column planner_usd real;
alter table compose_turns add column plan_checks integer;
