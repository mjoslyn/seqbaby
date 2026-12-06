-- Two things a compose turn's record could not say (lib/data/composeTurns.js).
--
-- hear_why: how the listen went, or why there was none. `ok`, or a short code:
--   phone / savedata / noaudio   the browser said it would not listen
--   off                          it said so without a reason (an older page)
--   unreached                    the turn never got to its listen (no change,
--                                or out of steps)
--   timeout                      asked, and nothing came back in time
--   fetch / engine / locked / empty / error
--                                the browser tried and could not; `:hidden`
--                                after it when the tab was in the background
--   bad                          a report came back and did not fit the song
-- tool_fails: which tool calls failed, a JSON object of tool name to count
--   (`cutoff` a call cut off at the reply's length limit, `unknown` a name
--   that is no tool). Names and counts only, never an error's words.
-- Both null on a turn recorded before this.

alter table compose_turns add column hear_why text;
alter table compose_turns add column tool_fails text;
