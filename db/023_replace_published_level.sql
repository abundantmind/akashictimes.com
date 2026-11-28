-- ═══════════════════════════════════════════════════════════════════════════
-- AkashicSwaps — migration 023: admins can REPLACE ONE LEVEL of a published bundle
-- (2026-11-28)  Run in the Supabase SQL editor BEFORE the site ships (the new
-- Admin → Fix a level tab calls these; on the old database it says "run 023").
--
-- ── Why ──────────────────────────────────────────────────────────────────────
--   Jed 2026-11-28: Akashic Window L30 and L34 shared a layout. Fixing it took a
--   hand-written one-off (022). "Humans make mistakes … be ready for this to happen
--   again." Now it's a form: pick the published bundle + level, pick the corrected
--   level from any draft, look at both, Replace.
--
-- ── Rules ────────────────────────────────────────────────────────────────────
--   · ADMINS ONLY. Published stays final for Architects (004 untouched): these are
--     SECURITY DEFINER functions that refuse anyone who isn't is_admin().
--   · The replacement must be APPROVED in its draft (bundle.json approved[file] = the
--     sha256 of the file text — the same proof the editor writes after a clean win).
--   · Every replacement is LOGGED with the level it replaced (published_level_fixes),
--     so any fix can be undone from the same tab.
--   · The published bundle's own draft (the one whose bundle.json lists it under
--     "submissions") gets the same level, approved and stamped newest, so the
--     Architect's copy never drifts from what players get.
--
--   §1 published_level_fixes          — the log (no client policies: functions only)
--   §2 _sync_published_draft(...)      — internal: mirror a level into the bundle's draft
--   §3 admin_replace_published_level() — the fix
--   §4 admin_undo_level_fix()          — put the replaced level back
--   §5 admin_level_fixes()             — the history list
-- Idempotent: safe to run twice.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. the log ──────────────────────────────────────────────────────────────
create table if not exists public.published_level_fixes (
  id         bigint generated always as identity primary key,
  bundle_id  bigint not null references public.bundles(id) on delete cascade,
  slot       int    not null,                 -- 1-based position in the bundle (chapter level, not family number)
  old_body   jsonb  not null,                 -- what players had before
  new_body   jsonb  not null,                 -- what they have now
  source     text   not null,                 -- "draft <uuid> level-004.json" or "undo #12"
  fixed_by   uuid   default auth.uid(),
  fixed_at   timestamptz not null default now()
);
alter table public.published_level_fixes enable row level security;   -- no policies: only the functions below touch it

-- ── 2. mirror a level into the published bundle's own draft ─────────────────
-- Finds the author's draft whose bundle.json lists p_bundle under "submissions" and
-- writes level-NNN.json = p_body, approved (sha256 of the text) and stamped now() so
-- it wins on every device at the next sync. Returns true if a draft was updated.
create or replace function public._sync_published_draft(p_bundle bigint, p_slot int, p_body text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  fname text := 'level-' || lpad(p_slot::text, 3, '0') || '.json';
  hash  text := encode(sha256(convert_to(p_body, 'UTF8')), 'hex');
  d     record;
  m     jsonb;
  hit   boolean := false;
begin
  for d in select f.draft_id, f.body
             from public.draft_files f
             join public.drafts dr on dr.id = f.draft_id
             join public.bundles b on b.id = p_bundle and b.author = dr.author
            where f.name = 'bundle.json'
  loop
    begin m := d.body::jsonb; exception when others then continue; end;   -- a broken manifest is skipped, never fatal
    if not exists (select 1 from jsonb_array_elements(coalesce(m->'submissions','[]'::jsonb)) s
                    where (s->>'id') ~ '^\d+$' and (s->>'id')::bigint = p_bundle) then continue; end if;
    update public.draft_files set body = p_body, edited_at = now(), updated_at = now()
     where draft_id = d.draft_id and name = fname;
    if found then
      update public.draft_files
         set body = jsonb_set(m, array['approved', fname], to_jsonb(hash), true)::text,
             edited_at = now(), updated_at = now()
       where draft_id = d.draft_id and name = 'bundle.json';
      update public.drafts set updated_at = now() where id = d.draft_id;
      hit := true;
    end if;
  end loop;
  return hit;
end; $$;
revoke all on function public._sync_published_draft(bigint, int, text) from public, anon, authenticated;

-- ── 3. replace one level ────────────────────────────────────────────────────
create or replace function public.admin_replace_published_level(
  p_bundle bigint, p_slot int, p_src_draft uuid, p_src_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  src   text;
  man   jsonb;
  oldl  jsonb;
  fix   bigint;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  -- the corrected level, and the proof it was won + approved
  select body into src from public.draft_files where draft_id = p_src_draft and name = p_src_name;
  if src is null then raise exception 'that draft level was not found'; end if;
  begin
    select body::jsonb into man from public.draft_files where draft_id = p_src_draft and name = 'bundle.json';
  exception when others then man := null; end;
  if coalesce(man->'approved'->>p_src_name, '') <> encode(sha256(convert_to(src, 'UTF8')), 'hex') then
    raise exception 'that level is not approved — open it, ▶ Play and win it, then ✓ Approve';
  end if;
  begin perform src::jsonb; exception when others then raise exception 'that level is not valid JSON'; end;
  -- the published level it replaces
  select data -> (p_slot - 1) into oldl from public.bundles
   where id = p_bundle and published and p_slot between 1 and jsonb_array_length(data);
  if oldl is null then raise exception 'no such level in a published bundle'; end if;
  if oldl = src::jsonb then return jsonb_build_object('ok', true, 'unchanged', true); end if;

  update public.bundles set data = jsonb_set(data, array[(p_slot - 1)::text], src::jsonb), updated_at = now()
   where id = p_bundle;
  insert into public.published_level_fixes (bundle_id, slot, old_body, new_body, source)
  values (p_bundle, p_slot, oldl, src::jsonb, 'draft ' || p_src_draft || ' ' || p_src_name)
  returning id into fix;
  return jsonb_build_object('ok', true, 'fix', fix,
                            'draft_synced', public._sync_published_draft(p_bundle, p_slot, src));
end; $$;
revoke all on function public.admin_replace_published_level(bigint, int, uuid, text) from public;
grant execute on function public.admin_replace_published_level(bigint, int, uuid, text) to authenticated;

-- ── 4. undo a fix ───────────────────────────────────────────────────────────
-- Puts the replaced level back — only if nothing has changed that level since (a later
-- fix must be undone first). Logged as a fix of its own.
create or replace function public.admin_undo_level_fix(p_fix bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  f   public.published_level_fixes;
  cur jsonb;
  fix bigint;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select * into f from public.published_level_fixes where id = p_fix;
  if f.id is null then raise exception 'no such fix'; end if;
  select data -> (f.slot - 1) into cur from public.bundles where id = f.bundle_id;
  if cur is distinct from f.new_body then raise exception 'that level has changed since — undo the later fix first'; end if;
  update public.bundles set data = jsonb_set(data, array[(f.slot - 1)::text], f.old_body), updated_at = now()
   where id = f.bundle_id;
  insert into public.published_level_fixes (bundle_id, slot, old_body, new_body, source)
  values (f.bundle_id, f.slot, f.new_body, f.old_body, 'undo #' || f.id)
  returning id into fix;
  return jsonb_build_object('ok', true, 'fix', fix,
                            'draft_synced', public._sync_published_draft(f.bundle_id, f.slot, f.old_body::text));
end; $$;
revoke all on function public.admin_undo_level_fix(bigint) from public;
grant execute on function public.admin_undo_level_fix(bigint) to authenticated;

-- ── 5. history ──────────────────────────────────────────────────────────────
create or replace function public.admin_level_fixes()
returns table (id bigint, bundle_id bigint, title text, slot int, first_level int, source text, fixed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return query
    select x.id, x.bundle_id, b.title, x.slot, coalesce(b.first_level, 1), x.source, x.fixed_at
      from public.published_level_fixes x join public.bundles b on b.id = x.bundle_id
     order by x.fixed_at desc limit 50;
end; $$;
revoke all on function public.admin_level_fixes() from public;
grant execute on function public.admin_level_fixes() to authenticated;

-- ── check ────────────────────────────────────────────────────────────────────
-- select * from public.admin_level_fixes();   -- as an admin, from the site: empty until the first fix
