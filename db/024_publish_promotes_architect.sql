-- ═══════════════════════════════════════════════════════════════════════════
-- AkashicSwaps — migration 024: publishing a bundle makes its author an Architect
-- (2026-12-02)  Run in the Supabase SQL editor. No site change needed.
--
-- ── Why ──────────────────────────────────────────────────────────────────────
--   Jed 2026-12-02: "convert on publish." The You Qualify path (architect /
--   explorer) decides the padlocks. An Explorer who builds 25 approved levels
--   and gets a bundle published has earned Architect, so the padlocks lift.
--
-- ── What ─────────────────────────────────────────────────────────────────────
--   §1  publish_bundle = 017's version (admin check, family placement, $2.50)
--       plus one step: profiles.path = 'architect' for the bundle's author.
--   §2  Backfill: every author of an already-published bundle → architect.
-- Idempotent: a second run changes nothing. Never sets anyone to explorer.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Publish = place in the family + stamp $2.50 + promote the author ──────
create or replace function public.publish_bundle(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  b public.bundles%rowtype;
  f public.families%rowtype;
  last_seq int;
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  select * into b from public.bundles where id = p_id and published = false for update;
  if not found then
    raise exception 'bundle % is not a draft (already published, or no such id)', p_id;
  end if;

  if b.req_family is not null and b.family_id is null then
    select * into f from public.families where lower(name) = lower(btrim(b.req_family));
    if not found then
      -- a brand-new family: starts at chapter 1, belongs to this author
      if coalesce(b.req_family_seq, 1) <> 1 then
        raise exception 'family "%" doesn''t exist yet, so this bundle must be chapter 1 (it says %)', b.req_family, b.req_family_seq;
      end if;
      if b.req_orientation is null then
        raise exception 'a new family needs an orientation; this submission has none';
      end if;
      insert into public.families (name, orientation, native_head, owner)
      values (btrim(b.req_family), b.req_orientation, false, b.author)
      returning * into f;
    else
      -- an existing family: the author's own (house families take admins' bundles only)
      if f.owner is distinct from b.author
         and not (f.owner is null and exists (select 1 from public.admins where user_id = b.author)) then
        raise exception 'family "%" belongs to another Architect', f.name;
      end if;
      if b.req_orientation is not null and b.req_orientation <> f.orientation then
        raise exception 'family "%" is %, this bundle is %', f.name, f.orientation, b.req_orientation;
      end if;
    end if;
    -- chapters run straight through: the next one, never a gap or a double
    select coalesce(max(family_seq), case when f.native_head then 1 else 0 end) into last_seq
      from public.bundles where family_id = f.id and published;
    if coalesce(b.req_family_seq, 1) <> last_seq + 1 then
      raise exception 'family "%" is ready for chapter %, this bundle says chapter %', f.name, last_seq + 1, coalesce(b.req_family_seq, 1);
    end if;
    update public.bundles
       set family_id = f.id, family_seq = last_seq + 1, first_level = last_seq * 25 + 1
     where id = p_id;
  end if;

  update public.bundles
     set published = true, published_at = now(), returned_at = null, review_note = null,
         price_cents = 250,                                   -- $2.50 flat, every marketplace bundle (011)
         updated_at = now()
   where id = p_id and published = false;

  -- NEW (024): a published bundle makes its author an Architect. The path is
  -- server-wins on sign-in (auth.js reconcile), so an Explorer's padlocks lift
  -- on their next visit. Never demotes; a row with no author is skipped.
  update public.profiles
     set path = 'architect'
   where id = b.author and path is distinct from 'architect';
end; $$;
revoke all on function public.publish_bundle(bigint) from public;
grant execute on function public.publish_bundle(bigint) to authenticated;  -- the function itself refuses non-admins

-- ── 2. Backfill authors who were published before this migration ─────────────
-- Look first:  select distinct p.id, p.username, p.path from public.profiles p
--                join public.bundles b on b.author = p.id where b.published;
update public.profiles p
   set path = 'architect'
  from public.bundles b
 where b.author = p.id and b.published and p.path is distinct from 'architect';

-- ── Check it ────────────────────────────────────────────────────────────────
-- select distinct p.username, p.path from public.profiles p
--   join public.bundles b on b.author = p.id where b.published;
--   → every row 'architect'
