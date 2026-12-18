-- ═══════════════════════════════════════════════════════════════════════════
-- AkashicSwaps — migration 025: the Daily Puzzle leaderboard
-- (2026-12-18)  Run ONCE in the Supabase SQL editor. Additive + idempotent:
-- creates one table and two functions; touches nothing that exists.
--
-- ── Why ──────────────────────────────────────────────────────────────────────
--   Jed 2026-12-18: every visitor who finishes the Daily Puzzle wants to know
--   where they land. One board per day; everyone plays the same board
--   (the puzzle files carry seeding:'pattern').
--
-- ── Ranking (one board, best first) ─────────────────────────────────────────
--   1. fewest moves   2. fewest boosters   3. fastest time   4. who got there first
--   Boosters are shown beside every name, so a booster-free run is visible.
--   A player keeps only their BEST run of the day (replays can only improve it).
--
-- ── Who appears ──────────────────────────────────────────────────────────────
--   Every finisher, by display name = username ?? generated handle
--   ('curious-plotting-yak'). Both are already public pseudonyms on this site;
--   no email or real name is ever shown. Anonymous visitors count: production
--   signs every visitor in anonymously (auth.js), so a fresh incognito window is
--   a new player.
--
-- ── Trust ────────────────────────────────────────────────────────────────────
--   Results are reported by the browser (Wizard-of-Oz stage). The function
--   rejects impossible values and dates; it does not replay the moves.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. daily_results — one row per player per puzzle day (their best run) ────
create table if not exists public.daily_results (
  puzzle_date date        not null,                         -- the puzzle's day (its file name)
  user_id     uuid        not null references auth.users(id) on delete cascade,
  moves       int         not null check (moves between 1 and 9999),
  boosters    int         not null default 0 check (boosters between 0 and 999),
  seconds     int         not null check (seconds between 0 and 86400),
  created_at  timestamptz not null default now(),           -- when this best run was set (last tie-break)
  primary key (puzzle_date, user_id)
);
-- No direct reads or writes: RLS on with NO policies. Everything goes through the
-- two SECURITY DEFINER functions below, which decide what is shown and stored.
alter table public.daily_results enable row level security;

-- ── 2. submit_daily_result — record a win, keep the better run, return the rank ─
-- Callable by any signed-in user (anonymous included). p_date may be yesterday,
-- today or tomorrow by the SERVER's clock: the puzzle day is the player's local
-- date, which can sit a day either side of UTC.
create or replace function public.submit_daily_result(
  p_date date, p_moves int, p_boosters int, p_seconds int)
returns table(my_rank int, players int)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign-in required'; end if;
  if p_date not between current_date - 1 and current_date + 1 then
    raise exception 'not a current puzzle day';
  end if;
  if p_moves not between 1 and 9999 or p_boosters not between 0 and 999
     or p_seconds not between 0 and 86400 then
    raise exception 'impossible result';
  end if;

  -- First finish inserts; a replay replaces the stored run only if it ranks better
  -- (moves, then boosters, then seconds).
  insert into public.daily_results(puzzle_date, user_id, moves, boosters, seconds)
  values (p_date, uid, p_moves, p_boosters, p_seconds)
  on conflict (puzzle_date, user_id) do update
    set moves = excluded.moves, boosters = excluded.boosters,
        seconds = excluded.seconds, created_at = now()
    where (excluded.moves, excluded.boosters, excluded.seconds)
        < (daily_results.moves, daily_results.boosters, daily_results.seconds);

  -- The caller's place on today's board, and how many are on it.
  return query
    with ranked as (
      select d.user_id as who,
             rank() over (order by d.moves, d.boosters, d.seconds, d.created_at)::int as rk
      from public.daily_results d where d.puzzle_date = p_date)
    select (select r.rk from ranked r where r.who = uid),
           (select count(*)::int from ranked);
end $$;

-- ── 3. daily_board — the day's top N, plus the caller's own row if outside it ─
-- Open to everyone (the /puzzle/ page reads it without signing in).
create or replace function public.daily_board(p_date date, p_limit int default 10)
returns table(rank int, display_name text, moves int, boosters int, seconds int, is_me boolean)
language sql security definer set search_path = public stable as $$
  with ranked as (
    select rank() over (order by d.moves, d.boosters, d.seconds, d.created_at)::int as rk,
           coalesce(p.username, p.handle, 'anonymous player') as name,
           d.moves, d.boosters, d.seconds,
           (d.user_id = auth.uid()) as me
    from public.daily_results d
    left join public.profiles p on p.id = d.user_id
    where d.puzzle_date = p_date)
  select r.rk, r.name, r.moves, r.boosters, r.seconds, coalesce(r.me, false)
  from ranked r
  where r.rk <= least(greatest(coalesce(p_limit, 10), 1), 100) or r.me
  order by r.rk, r.name;
$$;

-- ── 4. grants ────────────────────────────────────────────────────────────────
grant execute on function public.submit_daily_result(date, int, int, int) to authenticated;
grant execute on function public.daily_board(date, int) to anon, authenticated;
