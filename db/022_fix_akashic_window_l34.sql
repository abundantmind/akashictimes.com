-- ═══════════════════════════════════════════════════════════════════════════
-- AkashicSwaps — migration 022: ONE-OFF FIX — Akashic Window level 34 (2026-11-28)
-- Run in the Supabase SQL editor. No site change needed.
--
-- ── The mistake ─────────────────────────────────────────────────────────────
--   Jed 2026-11-28: Akashic Window L30 and L34 had the same layout (chapter files
--   level-005 / level-009 — only overlay, gem types and props differed). He painted the
--   correct L34 as Bug Testing level 4, won it and approved it.
--
-- ── What this does ──────────────────────────────────────────────────────────
--   Copies that level, byte for byte, into:
--     §1 the PUBLISHED Akashic Window (bundle 3), level 34 = data[8] (0-based);
--     §2 Jed's Akashic Window cloud DRAFT, level-009.json — edited_at = now() so the
--        cloud copy beats the old one on every device at the next sync;
--     §3 that draft's bundle.json approval for level-009.json (same sha256-of-text
--        the editor writes), so the draft still reads 25/25 approved.
--   The SQL editor runs as the database owner, so 004's "published is final" rule
--   (a row-level policy) doesn't stop it — this is deliberately a hand-run, one-off
--   fix, not a path any Architect has. Refuses (changes nothing) if anything is off.
--   Afterwards: Admin → Make pictures for Akashic Window (the store's L34 picture).
-- Idempotent: safe to run twice.
-- ═══════════════════════════════════════════════════════════════════════════
do $$
declare
  src_draft  constant uuid   := 'd1147c03-c798-4de2-b73a-4846e2096aa3';   -- Bug Testing
  dst_draft  constant uuid   := 'e926f540-ebd5-44d6-a589-6dbee06212ba';   -- Akashic Window (draft)
  dst_bundle constant bigint := 3;                                         -- Akashic Window (published)
  src_body   text;
  man        text;
  hash       text;
begin
  -- the corrected level (Bug Testing level 4)
  select body into src_body from public.draft_files
   where draft_id = src_draft and name = 'level-004.json';
  if src_body is null then raise exception 'Bug Testing level-004.json not found'; end if;

  -- sanity: the published bundle is Akashic Window with 25 levels, and the new level fits its board
  if not exists (select 1 from public.bundles
                  where id = dst_bundle and title = 'Akashic Window' and published
                    and jsonb_array_length(data) = 25) then
    raise exception 'bundle 3 is not the published 25-level Akashic Window';
  end if;
  if (src_body::jsonb -> 'board') is distinct from
     (select data -> 8 -> 'board' from public.bundles where id = dst_bundle) then
    raise exception 'board size differs from the published level 34';
  end if;

  -- §1 published bundle, level 34
  update public.bundles
     set data = jsonb_set(data, '{8}', src_body::jsonb), updated_at = now()
   where id = dst_bundle;

  -- §2 the draft's level-009.json (newest edit wins on every device)
  update public.draft_files
     set body = src_body, edited_at = now(), updated_at = now()
   where draft_id = dst_draft and name = 'level-009.json';
  if not found then raise exception 'Akashic Window draft level-009.json not found'; end if;

  -- §3 keep it approved in the draft's bundle.json (the editor's hash = sha256 hex of the file text)
  hash := encode(sha256(convert_to(src_body, 'UTF8')), 'hex');
  select body into man from public.draft_files where draft_id = dst_draft and name = 'bundle.json';
  update public.draft_files
     set body = jsonb_set(man::jsonb, '{approved,level-009.json}', to_jsonb(hash))::text,
         edited_at = now(), updated_at = now()
   where draft_id = dst_draft and name = 'bundle.json';
  update public.drafts set updated_at = now() where id = dst_draft;

  raise notice 'Akashic Window L34 replaced (published + draft), hash %', hash;
end $$;

-- ── check: level 34 now differs from level 30 (expect: false) ──────────────────
-- select (data->4->'layers'->'contents') = (data->8->'layers'->'contents') as still_duplicate
--   from public.bundles where id = 3;
