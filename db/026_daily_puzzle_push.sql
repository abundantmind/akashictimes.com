-- ═══════════════════════════════════════════════════════════════════════════
-- AkashicSwaps — migration 026: phone push when someone posts a Daily Puzzle run
-- (2026-12-19)  Run ONCE in the Supabase SQL editor. Additive + idempotent:
-- one function + one trigger on public.daily_results; nothing else changes.
--
-- ── Why ──────────────────────────────────────────────────────────────────────
--   Jed 2026-12-19: "monitor the leaderboard to see if any new registered names or
--   even silly names change the leaderboard status" — motivation to approve more
--   levels for daily puzzles. A trigger beats a scheduled poll: it fires the moment
--   a run lands, costs nothing, and reuses migration 006's ntfy topic
--   (private.config 'ntfy_topic' — never in git).
--
-- ── When it buzzes ───────────────────────────────────────────────────────────
--   · a player's FIRST run of the day (INSERT), or
--   · a player BEATS their own best (submit_daily_result only UPDATEs on a better
--     run, so a worse replay never reaches this trigger)
--   · NOT for admins (Jed's signed-in account) — his incognito handles DO buzz,
--     same as any visitor's.
--   Title says "First-ever Daily Puzzle player" when this user has no earlier day
--   on the board, so a brand-new name stands out from a regular.
--
-- ── What it says ─────────────────────────────────────────────────────────────
--   "<name>: 27 moves · 1:57 → #2 of 5 (Dec 20)" + who leads, if it isn't them.
--   Pseudonyms only (username ?? generated handle), never an email: an ntfy
--   topic is readable by anyone who knows its name.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function private.notify_daily_result()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  topic   text;
  who     text;
  my_rank int;
  total   int;
  leader  text;
  lead_mv int;
  first_ever boolean;
begin
  -- an UPDATE that didn't improve the run (defensive; the RPC's WHERE already filters these)
  if TG_OP = 'UPDATE' and (NEW.moves, NEW.seconds) >= (OLD.moves, OLD.seconds) then return NEW; end if;
  -- Jed's own signed-in account stays quiet
  if exists (select 1 from public.admins a where a.user_id = NEW.user_id) then return NEW; end if;

  select btrim(value, E' \t\r\n"''') into topic from private.config where key = 'ntfy_topic';
  if topic is null or topic = '' then return NEW; end if;       -- not configured: stay silent

  select coalesce(nullif(p.username, ''), nullif(p.handle, ''), 'anonymous player') into who
    from public.profiles p where p.id = NEW.user_id;
  who := coalesce(who, 'anonymous player');

  -- the day's board as it stands with this run in it (same order as daily_board)
  with ranked as (
    select d.user_id, d.moves,
           rank() over (order by d.moves, d.seconds, d.created_at)::int as rk
    from public.daily_results d where d.puzzle_date = NEW.puzzle_date)
  select (select r.rk from ranked r where r.user_id = NEW.user_id),
         (select count(*)::int from ranked)
    into my_rank, total;

  select coalesce(nullif(p.username, ''), nullif(p.handle, ''), 'anonymous player'), d.moves
    into leader, lead_mv
    from public.daily_results d left join public.profiles p on p.id = d.user_id
   where d.puzzle_date = NEW.puzzle_date
   order by d.moves, d.seconds, d.created_at limit 1;

  first_ever := not exists (select 1 from public.daily_results d
                             where d.user_id = NEW.user_id and d.puzzle_date <> NEW.puzzle_date);

  perform net.http_post(
    url  := 'https://ntfy.sh',
    body := jsonb_build_object(
      'topic',   topic,
      'title',   case when first_ever and TG_OP = 'INSERT' then 'First-ever Daily Puzzle player'
                      when TG_OP = 'UPDATE' then 'Daily Puzzle: a player improved'
                      else 'Daily Puzzle: new run' end,
      'message', who || ': ' || NEW.moves || ' moves · ' || (NEW.seconds / 60) || ':' || lpad((NEW.seconds % 60)::text, 2, '0')
                 || ' → #' || my_rank || ' of ' || total || ' (' || to_char(NEW.puzzle_date, 'Mon FMDD') || ')'
                 || case when my_rank = 1 then ' — NEW LEADER'
                         else E'\nLeader: ' || leader || ' (' || lead_mv || ' moves)' end,
      'tags',    jsonb_build_array(case when my_rank = 1 then 'trophy' else 'jigsaw' end)
    )
  );
  return NEW;
exception when others then
  return NEW;                                                    -- a push must never block a score
end; $$;

revoke all on function private.notify_daily_result() from public, anon, authenticated;

drop trigger if exists on_daily_result_posted on public.daily_results;
create trigger on_daily_result_posted
  after insert or update on public.daily_results
  for each row execute function private.notify_daily_result();

-- ── Test it: play today's puzzle in an incognito window and win — your phone should buzz.
