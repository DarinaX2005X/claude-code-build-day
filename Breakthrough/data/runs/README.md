# Saved runs

Each `*.jsonl` file here is one real recorded run that the UI can replay without an API key.
The file name without `.jsonl` is the run id used by `GET /api/saved/:id` (letters, digits, `.`, `_`, `-` only).

Format: one JSON event per line, in emission order, each with `type` and `t` (ms since run start).
The event types are the ones in `.vibemachina/PLAN.md` (Events).

- The first line is `run.start`. Its `run` object carries `id`, `target_id`, `target_name`, `kind`
  (`swarm` | `static` | `oneshot` | `regression`), `models` and `saved: {recorded_at, models}`
  (`recorded_at` is an ISO timestamp).
- The last line is normally `run.end {summary}` or, for a fix run, `regression.end {result}`.
  `GET /api/saved` shows that summary in the list.
- Corrupt lines are skipped and counted (`skipped_lines` in the meta); they never break the list.

The server writes every finished live run here automatically as
`live-<timestamp>-<target>.jsonl` (`live-<kind>-...` for static, oneshot and regression runs).
Rename or curate them to keep the ones you want to show.
