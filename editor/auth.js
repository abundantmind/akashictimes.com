// AkashicSwaps — auth + cloud-sync layer (magic-link, no passwords, no build step).
//
// This module is the ONLY place that talks to auth/progress in the cloud. It
// imports the shared Supabase client (db.js) and exposes a tiny global,
// `window.AkashicAuth`, that the main classic <script> calls into. It runs as a
// deferred ES module, so by the time it executes every global the game defined
// (PlayerProgress, TXT, renderGrid, LANG…) already exists on `window`.
//
// Design contract (from db/README.md):
//   • Logged-out play works EXACTLY as today — localStorage is the base tier.
//   • First sign-in MERGES local→cloud (nothing is thrown away), then the cloud
//     becomes the source and every star earned afterward is pushed live.
//   • The publishable key + RLS in schema.sql are the security boundary.
import { supabase } from './db.js';

// localStorage keys the game already uses — we mirror these into the cloud.
const LS = {
  player:   'akashicswaps-player',    // { level: {s:stars, rec:moveRecord} }
  qualified:'akashicswaps-qualified', // '1' once the entrance is cleared
  path:     'akashicswaps-path',      // 'architect' | 'explorer'
  lang:     'akashicswaps-lang'       // 'en' | 'ko'
};

// ── DURABLE IDENTITY (Jed 2026-08-15 — db/002 shipped the real columns) ──────
// The old SEED_USERNAMES bridge is GONE. profiles now carries the real columns:
//   • handle   — the generated anon handle (identity.js), server copy, NON-unique
//   • username — the chosen display override, UNIQUE
// syncIdentity() is the read side (server-wins on load, migrate a local name up
// once); pushUsername() is the write side (Settings edits flow to the DB).
// `applyingRemote` guards the write-hook from echoing a server-applied value back.
let applyingRemote = false;

// Read side: reconcile this device's identity with the server for a signed-in
// user (anonymous or permanent). A durable server username wins if present;
// otherwise a name already chosen locally (e.g. an older localStorage override)
// is migrated up once. The generated handle fills the server handle column the
// first time so an opted-in anon player shows their handle on the leaderboard.
async function syncIdentity(userId){
  if(!window.AkashicID) return;
  const { data: prof } = await supabase
    .from('profiles').select('username,handle').eq('id', userId).maybeSingle();
  if(!prof) return;
  const localName   = AkashicID.username();   // chosen override in localStorage ('' if none)
  const localHandle = AkashicID.ensure();     // generated handle (mints if somehow absent)
  const patch = {};
  if(prof.username){
    applyingRemote = true;                     // adopt the durable name WITHOUT re-pushing it
    AkashicID.setUsername(prof.username);
    applyingRemote = false;
  } else if(localName){
    patch.username = localName;                // migrate a pre-existing local name to durable storage
  }
  if(!prof.handle && localHandle) patch.handle = localHandle; // seed the server handle once
  if(Object.keys(patch).length){
    const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
    if(error) console.warn('[auth] identity sync failed', error.message); // unique clash etc. — non-fatal
  }
}

// Write side: a Settings edit to the display name (AkashicID.setUsername/clear)
// is mirrored to profiles.username for the signed-in user. Hooked at wire-up.
async function pushUsername(name){
  if(applyingRemote) return;                   // don't echo a server-applied value back up
  const u = AkashicAuth.user; if(!u) return;
  const { error } = await supabase.from('profiles')
    .update({ username: name || null }).eq('id', u.id);
  if(error) console.warn('[auth] username push failed', error.message);
}

// ── i18n for auth strings (EN + KR) — the game's I18N table is player-facing;
// we register our keys into it so TXT() and setLang() pick them up for free.
const AUTH_I18N = {
  en: {
    auth_signin:        '☁ Sign in — save your stars',
    auth_signed_as:     e => e ? 'Signed in · ' + e : 'Signed in',
    auth_signout:       'Sign out',
    auth_title:         'Save your stars',
    auth_msg:           'Enter your email and we\'ll send a one-tap sign-in link. No password, ever. Your stars, levels and progress then follow you to any device.',
    auth_email_ph:      'you@email.com',
    auth_send:          'Send link',
    auth_cancel:        'Not now',
    auth_sending:       'Sending…',
    auth_sent:          e => 'Sent to ' + e + '. Tap the link in the email — or, if your email is on another device, type the code from it here.',
    auth_code_ph:       'Code from the email',
    auth_verify:        'Sign in',
    auth_verifying:     'Checking…',
    auth_code_bad:      'That code didn\'t work. Check it, or send a new one.',
    auth_bad_email:     'That doesn\'t look like an email address.',
    auth_err:           'Couldn\'t send the link. Try again in a moment.',
    auth_merged:        'Signed in — your stars are now saved to the cloud. ☁',
    auth_syncing:       'Syncing your progress…'
  },
  ko: {
    auth_signin:        '☁ 로그인 — 별을 저장하세요',
    auth_signed_as:     e => e ? '로그인됨 · ' + e : '로그인됨',
    auth_signout:       '로그아웃',
    auth_title:         '별을 저장하세요',
    auth_msg:           '이메일을 입력하면 한 번의 탭으로 로그인되는 링크를 보내드립니다. 비밀번호는 필요 없습니다. 별과 레벨, 진행 상황이 어떤 기기에서든 따라옵니다.',
    auth_email_ph:      'you@email.com',
    auth_send:          '링크 보내기',
    auth_cancel:        '다음에요',
    auth_sending:       '보내는 중…',
    auth_sent:          e => e + ' 으로 보냈습니다. 이메일의 링크를 누르거나, 이메일이 다른 기기에 있다면 이메일 속 코드를 여기에 입력하세요.',
    auth_code_ph:       '이메일 속 코드',
    auth_verify:        '로그인',
    auth_verifying:     '확인 중…',
    auth_code_bad:      '코드가 맞지 않습니다. 다시 확인하거나 새로 보내 주세요.',
    auth_bad_email:     '이메일 주소 형식이 아닌 것 같습니다.',
    auth_err:           '링크를 보내지 못했습니다. 잠시 후 다시 시도해 주세요.',
    auth_merged:        '로그인 완료 — 별이 이제 클라우드에 저장됩니다. ☁',
    auth_syncing:       '진행 상황을 동기화하는 중…'
  },
  es: {
    auth_signin:        '☁ Inicia sesión — guarda tus estrellas',
    auth_signed_as:     e => e ? 'Sesión iniciada · ' + e : 'Sesión iniciada',
    auth_signout:       'Cerrar sesión',
    auth_title:         'Guarda tus estrellas',
    auth_msg:           'Escribe tu correo y te enviaremos un enlace de acceso con un solo toque. Sin contraseñas, nunca. Tus estrellas, niveles y progreso te seguirán a cualquier dispositivo.',
    auth_email_ph:      'tu@correo.com',
    auth_send:          'Enviar enlace',
    auth_cancel:        'Ahora no',
    auth_sending:       'Enviando…',
    auth_sent:          e => 'Enviado a ' + e + '. Toca el enlace del correo — o, si tu correo está en otro dispositivo, escribe aquí el código que trae.',
    auth_code_ph:       'Código del correo',
    auth_verify:        'Entrar',
    auth_verifying:     'Comprobando…',
    auth_code_bad:      'Ese código no funcionó. Revísalo o envía uno nuevo.',
    auth_bad_email:     'Eso no parece una dirección de correo.',
    auth_err:           'No se pudo enviar el enlace. Inténtalo de nuevo en un momento.',
    auth_merged:        'Sesión iniciada — tus estrellas ahora están guardadas en la nube. ☁',
    auth_syncing:       'Sincronizando tu progreso…'
  }
};

// Splice our strings into the game's live I18N table so TXT()/setLang() see them.
function registerStrings(){
  if(!window.I18N) return;
  Object.assign(window.I18N.en, AUTH_I18N.en);
  Object.assign(window.I18N.ko, AUTH_I18N.ko);
  Object.assign(window.I18N.es, AUTH_I18N.es);
}

// ── merge rules (db/README.md) ───────────────────────────────────────────────
// progress: keep MAX stars, MIN non-zero move record. Read the game's live
// PlayerProgress store rather than re-parsing localStorage — it's the same data,
// already normalized for old plain-number entries.
// BUNDLE-SCOPED (2026-08-25, [[project_marketplace_pivot]]): P.data is nested
// data[bundleId][level] — walk both levels and carry bundle_id in every row
// (0 = native "Go with the Flow" sentinel, else a real public.bundles.id).
function localProgressRows(){
  const P = window.PlayerProgress;
  const rows = [];
  if(!P) return rows;
  Object.keys(P.data).forEach(bk => {
    const bundleId = +bk;
    const bucket = P.data[bk] || {};
    Object.keys(bucket).forEach(k => {
      const n = +k; if(!n) return;
      const d = bucket[k];
      const stars = typeof d === 'number' ? d : (d && d.s) || 0;
      const rec = (d && d.rec) || 0;
      rows.push({ bundle_id:bundleId, level:n, stars, move_record:rec });
    });
  });
  return rows;
}

// Fold cloud rows back into the live PlayerProgress store + localStorage so the
// grid instantly reflects the union. Same MAX/MIN rule applied the other way.
function foldCloudIntoLocal(cloudRows){
  const P = window.PlayerProgress; if(!P) return;
  (cloudRows||[]).forEach(r => {
    const bundleId = r.bundle_id || 0;
    const bucket = P.data[bundleId] || (P.data[bundleId] = {});
    const cur = bucket[r.level];
    const curS = typeof cur === 'number' ? cur : (cur && cur.s) || 0;
    const curR = (cur && cur.rec) || 0;
    const stars = Math.max(curS, r.stars);
    // MIN non-zero record across the two
    const recs = [curR, r.move_record].filter(x => x > 0);
    const rec = recs.length ? Math.min(...recs) : 0;
    bucket[r.level] = { s: stars, rec: rec };
  });
  P.save();
}

// The full first-sign-in reconciliation: pull cloud, merge with local both ways,
// push the union back up, then repaint. Idempotent — safe to run every sign-in.
async function reconcile(userId){
  // 1. profile (qualified OR, path server-wins, lang local-wins)
  const localQual = localStorage.getItem(LS.qualified) === '1';
  const localPath = localStorage.getItem(LS.path) || null;
  const localLang = localStorage.getItem(LS.lang) || 'en';
  const { data: prof } = await supabase
    .from('profiles').select('qualified,path,lang').eq('id', userId).maybeSingle();
  const mergedProfile = {
    qualified: (prof && prof.qualified) || localQual,           // OR
    path:      (prof && prof.path) || localPath,                // server wins if set
    lang:      localLang || (prof && prof.lang) || 'en'         // local wins (device pref)
  };
  await supabase.from('profiles').update(mergedProfile).eq('id', userId);
  // reflect a server-set path/qualified back onto this device so routing agrees
  if(mergedProfile.qualified) localStorage.setItem(LS.qualified, '1');
  if(mergedProfile.path) localStorage.setItem(LS.path, mergedProfile.path);

  // 2. progress — pull cloud, fold into local, push the union up
  const { data: cloudRows } = await supabase
    .from('progress').select('bundle_id,level,stars,move_record').eq('user_id', userId);
  foldCloudIntoLocal(cloudRows);
  const union = localProgressRows().map(r => ({
    user_id: userId, bundle_id: r.bundle_id, level: r.level, stars: r.stars, move_record: r.move_record
  }));
  if(union.length){
    // onConflict on the (user_id, bundle_id, level) PK (db/003) — one authoritative
    // row per level per bundle.
    await supabase.from('progress').upsert(union, { onConflict: 'user_id,bundle_id,level' });
  }

  // 3. identity — durable handle + username (server-wins, migrate a local name up once)
  await syncIdentity(userId);

  // 4. mastery (db/018) — a player who mastered Akashic Flow on another device keeps
  // it here, even after Erase Stars emptied the grid.
  await syncMastery();
}

// Mirror the cloud's mastery stamp onto this device (index.html owns the local flag).
async function syncMastery(){
  try {
    const m = await AkashicAuth.myMastery();
    if(m && m.mastered_at && window.noteMastery) window.noteMastery(m.mastered_at, m.rank);
  } catch(e){ /* older database without db/018: nothing to learn */ }
}

// Push a single level's living state after it changes mid-play (star earned).
// bundle_id comes from PlayerProgress's own ambient .bundle — whoever opened
// this play session (native or community) already set it there.
async function pushLevel(n){
  const u = AkashicAuth.user; if(!u) return;
  const P = window.PlayerProgress; if(!P) return;
  const row = { user_id: u.id, bundle_id: P.bundle||0, level: n, stars: P.stars(n), move_record: P.record(n) };
  const { error } = await supabase.from('progress').upsert(row, { onConflict: 'user_id,bundle_id,level' });
  if(error) console.warn('[auth] progress push failed', error.message); // localStorage already has it; non-fatal
}

// An Edge Function's error body ({error:"…"}) hides inside error.context — dig it out
// so the player sees "sign in with your email first", not "non-2xx status code".
async function fnError(error){
  try { const b = await error.context.json(); if(b && b.error) return b.error; } catch(e){}
  return error.message || String(error);
}

// ── the public surface the game calls ────────────────────────────────────────
const AkashicAuth = {
  user: null,   // Supabase user object when signed in, else null
  ready: false, // true once the initial session check has resolved

  // Open the magic-link modal. Rebuilt fresh each open so its strings always
  // match the current language (LANG can change between opens).
  open(){
    const existing = document.getElementById('authbox');
    if(existing) existing.remove();
    buildModal();
    document.getElementById('authbox').classList.add('open');
    setTimeout(() => { const i = document.getElementById('auth-email'); if(i) i.focus(); }, 30);
  },
  close(){ const b = document.getElementById('authbox'); if(b) b.classList.remove('open'); },

  async sendLink(){
    const input = document.getElementById('auth-email');
    const status = document.getElementById('auth-status');
    const email = (input.value || '').trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ status.textContent = TXT('auth_bad_email'); return; }
    status.textContent = TXT('auth_sending');
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // Return to whatever origin+path we're on — works for localhost AND
      // akashictimes.com, provided both are in Supabase's allowed redirect list.
      options: { emailRedirectTo: window.location.origin + window.location.pathname }
    });
    // Show Supabase's reason with the failure (e.g. "email rate limit exceeded") so a
    // stuck sign-in explains itself on screen — no console needed.
    status.textContent = error ? TXT('auth_err') + ' (' + error.message + ')' : TXT('auth_sent')(email);
    // The same email carries a code (Supabase template {{ .Token }}). Show the code
    // row so an Architect whose email lives on their PHONE can sign in on a tablet
    // that has no mail app signed in — the link only signs in the device that opens it.
    if(!error){
      const row = document.getElementById('auth-code-row');
      if(row){ row.style.display = 'flex'; setTimeout(() => { const c = document.getElementById('auth-code'); if(c) c.focus(); }, 30); }
    }
  },

  // Sign in with the code from the email instead of the link (Jed 2026-11-17: his
  // Fire Tablet doesn't know his Gmail password, so a link in Gmail can't reach it).
  // Success fires onAuthStateChange exactly as the link does, so stars merge, drafts
  // sync, and the page repaints through the same path.
  async verifyCode(){
    const email = (document.getElementById('auth-email').value || '').trim();
    const code = (document.getElementById('auth-code').value || '').replace(/\D/g, '');  // digits only; pasted spaces are fine
    const status = document.getElementById('auth-status');
    if(code.length < 6){ status.textContent = TXT('auth_code_bad'); return; }
    status.textContent = TXT('auth_verifying');
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    if(error){ status.textContent = TXT('auth_code_bad') + ' (' + error.message + ')'; return; }
    this.close();
  },

  async signOut(){
    await supabase.auth.signOut();
    // user cleared via onAuthStateChange; localStorage stars stay put (base tier)
  },

  // ── Leaderboard layer (db/002: standings() + profiles.stars_public) ──────────
  // The board is the ONE global ranking: opted-in players by total stars, then
  // reach (current level). standings() is a SECURITY DEFINER read, open to all so
  // the board can be previewed; appearing on it is the player's own opt-in below.
  async standings(){
    const { data, error } = await supabase.rpc('standings');
    if(error){ console.warn('[auth] standings failed', error.message); return []; }
    return data || [];
  },
  // Read the signed-in player's board visibility (default private). No user (auth
  // not ready / disabled) → treat as private.
  async getStarsPublic(){
    const u = this.user; if(!u) return false;
    const { data, error } = await supabase.from('profiles')
      .select('stars_public').eq('id', u.id).maybeSingle();
    if(error){ console.warn('[auth] stars_public read failed', error.message); return false; }
    return !!(data && data.stars_public);
  },
  // Flip the opt-in. RLS ("update own profile") scopes this to the caller's row.
  // Returns true on success so the UI can revert the checkbox if the write fails.
  async setStarsPublic(on){
    const u = this.user; if(!u) return false;
    const { error } = await supabase.from('profiles')
      .update({ stars_public: !!on }).eq('id', u.id);
    if(error){ console.warn('[auth] stars_public write failed', error.message); return false; }
    return true;
  },

  // ── DAILY PUZZLE LEADERBOARD (db/025, Jed 2026-12-18) ───────────────────────
  // submitDaily records a win (the server keeps the player's best run of the day)
  // and returns {my_rank, players}; null when there is no signed-in user (off
  // production, where no anonymous user is minted) or the call fails.
  async submitDaily(date, moves, boosters, seconds){
    if(!this.user) return null;
    const { data, error } = await supabase.rpc('submit_daily_result',
      { p_date: date, p_moves: moves, p_boosters: boosters, p_seconds: seconds });
    if(error){ console.warn('[auth] daily submit failed', error.message); return null; }
    return (data && data[0]) || null;
  },
  // The day's top N, plus the caller's own row when it falls outside them.
  async dailyBoard(date, limit){
    const { data, error } = await supabase.rpc('daily_board', { p_date: date, p_limit: limit || 10 });
    if(error){ console.warn('[auth] daily board failed', error.message); return null; }
    return data || [];
  },

  // ── MASTERY + ERASE STARS (db/018, Jed 2026-11-26) ──────────────────────────
  // 75/75 on Akashic Flow is permanent: record_mastery() stamps the first time the
  // cloud's BEST stars add up to 75 and returns {mastered_at, rank}. The device's rows
  // are pushed first, so the 75th star is in the cloud before the check reads it.
  async recordMastery(){
    if(!this.user) return null;
    const rows = localProgressRows().filter(r => r.bundle_id === 0)
      .map(r => ({ user_id: this.user.id, bundle_id: 0, level: r.level, stars: r.stars, move_record: r.move_record }));
    if(rows.length){
      const { error } = await supabase.from('progress').upsert(rows, { onConflict: 'user_id,bundle_id,level' });
      if(error) console.warn('[auth] mastery push failed', error.message);
    }
    const { data, error } = await supabase.rpc('record_mastery');
    if(error){ console.warn('[auth] record_mastery failed', error.message); return null; }
    return (data && data[0]) || null;
  },
  // What the cloud already knows about this player's mastery (null = not mastered).
  async myMastery(){
    if(!this.user) return null;
    const { data, error } = await supabase.rpc('my_mastery');
    if(error){ console.warn('[auth] my_mastery failed', error.message); return null; }
    return (data && data[0]) || null;
  },
  // Erase stars in the cloud too — a whole bundle (level omitted) or one level — so
  // the next sign-in can't fold the old stars back in. Best-ever stars (the board)
  // are kept by the database. Not signed in = nothing to erase up there.
  async eraseStars(bundleId, level){
    if(!this.user) return { ok:true, rows:0 };
    const args = { p_bundle: bundleId || 0 };
    if(level) args.p_level = level;
    const { data, error } = await supabase.rpc('erase_stars', args);
    if(error){ console.warn('[auth] erase_stars failed', error.message); return { ok:false, error:error.message }; }
    return { ok:true, rows:data || 0 };
  },

  // ── MASTERY VOUCHER (db/019, Jed 2026-11-26) ────────────────────────────────
  // A free Akashic Window for the first 25 (non-admin) Masters. The DATABASE checks
  // mastery, the slot and email sign-in; claiming also turns board visibility on.
  // {slots_left, mine: claimed|eligible|too_late|none}, or null when the database is
  // older than 019 (the button then stays hidden).
  async voucherInfo(){
    const { data, error } = await supabase.rpc('voucher_info');
    if(error){ console.warn('[auth] voucher_info failed', error.message); return null; }
    return data || null;
  },
  // Claim it. Returns {status, rank?, bundle_id?} — see db/019 for the statuses.
  async claimMasteryVoucher(){
    if(!this.user) return { status: 'sign_in' };
    // Push the device's Akashic Flow stars first so the 75th is in the cloud.
    await this.recordMastery();
    const { data, error } = await supabase.rpc('claim_mastery_voucher');
    if(error){ console.warn('[auth] claim_mastery_voucher failed', error.message); return { status: 'error', error: error.message }; }
    return data || { status: 'error', error: 'no response' };
  },

  // ── BUNDLE PREVIEW (db/018) ────────────────────────────────────────────────
  // One picture per level of a published bundle (anyone may look), and level 1's
  // data for the 10-move test. Admins write the pictures when they approve a bundle.
  async getPreviews(bundleId){
    const { data, error } = await supabase.from('bundle_previews')
      .select('level,image').eq('bundle_id', bundleId).order('level');
    if(error){ console.warn('[auth] previews failed', error.message); return []; }
    return data || [];
  },
  async savePreviews(bundleId, pics){
    const rows = pics.map((image, i) => ({ bundle_id: bundleId, level: i + 1, image }));
    const { error } = await supabase.from('bundle_previews').upsert(rows, { onConflict: 'bundle_id,level' });
    return error ? { ok:false, error:error.message } : { ok:true };
  },
  async getPreviewLevel(bundleId){
    const { data, error } = await supabase.rpc('bundle_preview_level', { p_id: bundleId });
    if(error){ console.warn('[auth] preview level failed', error.message); return null; }
    return data || null;
  },

  // ── Marketplace submission (schema.sql's public.bundles, live since v1 —
  // never wired to a UI until now). Inserts a DRAFT row: published defaults to
  // false, so it's invisible to everyone but its author until Jed hand-approves
  // it (Wizard-of-Oz moderation, [[project_marketplace_pivot]]) by flipping
  // `published` in the Supabase SQL editor — no admin UI needed at this volume.
  // `levels` = the array of canonical serializeLevel() outputs already written
  // to the architect's local bundle folder; `data` just carries them as-is.
  // `family` = bundle.json's {name, seq} (Jed 2026-11-14, family first) and `orientation`
  // the bundle's folder. They're a REQUEST: publish_bundle (db/015) checks the family is
  // this author's (or new) and that the chapter slot is free, then places it.
  async submitBundle({ title, levels, family, orientation }){
    const u = this.user; if(!u) return { ok:false, error:'not signed in' };
    if(!title || !levels || !levels.length) return { ok:false, error:'nothing to submit' };
    const row = { author: u.id, title: title.slice(0,80), data: levels, published: false };
    if(family && family.name){ row.req_family = String(family.name).slice(0,60); row.req_family_seq = Number(family.seq)||1; }
    if(orientation === 'landscape' || orientation === 'portrait') row.req_orientation = orientation;
    const { data, error } = await supabase.from('bundles')
      .insert(row)
      .select('id').maybeSingle();
    if(error){ console.warn('[auth] submitBundle failed', error.message); return { ok:false, error: error.message }; }
    return { ok:true, id: data && data.id };
  },

  // ── CLOUD DRAFTS (db/016, Jed 2026-11-15 "everything is moving towards the cloud") ──
  // The network half of editor/cloud-drafts.js, which owns the on-device copy and
  // decides WHAT to send. These four calls only move rows; RLS keeps them the author's.
  // Every call returns { ok, ... } and never throws, so an offline device just retries later.

  // Everything of mine that reached the server after `since` (ISO, or null = all).
  // Pages through draft_files 1000 rows at a time (PostgREST's default cap).
  async draftsPull(since){
    const u = this.user; if(!u) return { ok:false, error:'not signed in' };
    const d = await supabase.from('drafts').select('id,orientation,created_at');
    if(d.error) return { ok:false, error: d.error.message };
    const files = [];
    for(let from = 0; ; from += 1000){
      let q = supabase.from('draft_files').select('draft_id,name,body,edited_at,updated_at')
        .order('updated_at', { ascending:true }).range(from, from + 999);
      if(since) q = q.gt('updated_at', since);
      const r = await q;
      if(r.error) return { ok:false, error: r.error.message };
      files.push(...(r.data || []));
      if(!r.data || r.data.length < 1000) break;
    }
    return { ok:true, drafts: d.data || [], files };
  },
  // Create the draft's row (idempotent: the id was minted on the device).
  async draftUpsert({ id, orientation }){
    const u = this.user; if(!u) return { ok:false, error:'not signed in' };
    const { error } = await supabase.from('drafts')
      .upsert({ id, author: u.id, orientation }, { onConflict:'id', ignoreDuplicates:true });
    return error ? { ok:false, error: error.message } : { ok:true };
  },
  // Save one file; { ok, saved:false } = the server already has a NEWER edit of it.
  async draftFileSave({ draftId, name, body, editedAt }){
    const u = this.user; if(!u) return { ok:false, error:'not signed in' };
    const { data, error } = await supabase.rpc('save_draft_file',
      { p_draft: draftId, p_name: name, p_body: body, p_edited_at: editedAt });
    return error ? { ok:false, error: error.message } : { ok:true, saved: !!data };
  },

  // Draft / In review / Published for the architect's LOCAL bundle folders: each
  // folder's bundle.json remembers the row ids its submissions created, and this
  // reads back their `published` flag. RLS ("read published or own") lets an author
  // see their own drafts; signed out, only published rows come back — a missing id
  // just stays "In review". Returns { id: published }.
  async bundleStatuses(ids){
    if(!ids || !ids.length) return {};
    const { data, error } = await supabase.from('bundles').select('id,published').in('id', ids);
    if(error){ console.warn('[auth] bundleStatuses failed', error.message); return {}; }
    const out = {}; (data || []).forEach(r => { out[r.id] = !!r.published; }); return out;
  },

  // ── Marketplace browse (Explore → community bundles, [[project_marketplace_pivot]]).
  // Read side of the submission pipeline above: list every APPROVED bundle
  // (published=true — Jed's hand-flip is the only path to true) so a real
  // player can find and play one. `author` FK → profiles makes the embedded
  // select work; profiles are already public-readable (schema.sql).
  // PAYWALL (db/007, 2026-10-27): paid bundles are no longer readable from the table.
  // storefront() returns every published bundle with its price and whether THIS caller
  // owns it (free / theirs / bought / admin) — never the level data.
  async listPublishedBundles(){
    const { data, error } = await supabase.rpc('storefront');
    if(error){ console.warn('[auth] storefront failed', error.message); return []; }
    return data || [];
  },
  // Full level data for one bundle (its `data` jsonb = the canonical level-JSON
  // array, already in level order — submitUserBundle sorts filenames first).
  // bundle_levels() refuses a paid bundle the caller hasn't bought (→ null here).
  async getBundle(id, title){
    const { data, error } = await supabase.rpc('bundle_levels', { p_id: id });
    if(error){ console.warn('[auth] getBundle failed', error.message); return null; }
    return { id, title: title || '', data };
  },

  // ── CHECKOUT (the `stripe` Edge Function, supabase/functions/stripe) ─────────
  // Buyers sign in with an EMAIL first (Jed 2026-10-27) so a purchase follows them to
  // any device — an anonymous session's purchase would die with the browser.
  isEmailUser(){ return !!(this.user && !this.user.is_anonymous && this.user.email); },
  // Start a purchase: the function creates a Stripe Checkout Session and we go there.
  // Returns { url } | { owned:true } | { error }.
  async buyBundle(id){
    const { data, error } = await supabase.functions.invoke('stripe', {
      body: { action: 'checkout', bundle_id: id, return_url: location.origin + location.pathname }
    });
    if(error) return { error: await fnError(error) };
    return data || { error: 'no response' };
  },
  // Back from Stripe with ?session_id=…: record the purchase (the webhook may already have).
  async confirmPurchase(sessionId){
    const { data, error } = await supabase.functions.invoke('stripe', { body: { action: 'confirm', session_id: sessionId } });
    if(error) return { ok:false, error: await fnError(error) };
    return data || { ok:false, error: 'no response' };
  },

  // ── ARCHITECT PAYOUTS (db/012 + the `stripe` function, 2026-11-12) ──────────
  // Earnings totals come from the database (my_earnings: totals + per-bundle counts,
  // never who bought). Everything Stripe-side goes through the Edge Function, which
  // holds the secret key; this page never talks to Stripe directly.
  async myEarnings(){
    const { data, error } = await supabase.rpc('my_earnings');
    if(error) return { error: error.message };
    return data || { earned_cents:0, paid_cents:0, sales:0, threshold_cents:2500, bundles:[], payouts:[] };
  },
  // Generic call to the stripe function → its JSON, or { error }.
  async _stripeCall(body){
    const { data, error } = await supabase.functions.invoke('stripe', { body });
    if(error) return { error: await fnError(error) };
    return data || { error: 'no response' };
  },
  connectStatus(){ return this._stripeCall({ action:'connect_status' }); },
  // → { url } of Stripe's onboarding form; Stripe sends them back with ?connect=return
  connectOnboard(){ return this._stripeCall({ action:'connect_onboard', return_url: location.origin + location.pathname }); },
  connectDashboard(){ return this._stripeCall({ action:'connect_dashboard' }); },
  payoutsPreview(){ return this._stripeCall({ action:'payouts_preview' }); },   // admin
  payoutsRun(){ return this._stripeCall({ action:'payouts_run' }); },           // admin

  // ── ADMIN (migration 005, Jed 2026-10-24) ────────────────────────────────────
  // The Admin panel's data layer. NONE of this is the security: is_admin(), the
  // admins-only RLS policies and the publish/return functions refuse a non-admin in
  // the DATABASE, so a visitor who opens the panel gets empty lists and refusals.
  async isAdmin(){
    if(!this.user) return false;
    const { data, error } = await supabase.rpc('is_admin');
    if(error){ console.warn('[auth] is_admin failed', error.message); return false; }
    return !!data;
  },
  // Every submission still waiting (published=false), oldest first, with its author.
  async listReviewQueue(){
    const { data, error } = await supabase.from('bundles')
      .select('*,profiles(username,handle)')   // * so db/015's family claim (req_family…) comes along once it exists
      .eq('published', false).order('created_at', { ascending:true });
    if(error){ console.warn('[auth] listReviewQueue failed', error.message); return { ok:false, error:error.message, rows:[] }; }
    return { ok:true, rows: data || [] };
  },
  // Admin → Drafts (db/020): every Architect's in-progress drafts, READ-ONLY. The database
  // refuses non-admins; an older database (no 020) answers with an error the panel shows.
  async adminListDrafts(){
    const { data, error } = await supabase.rpc('admin_list_drafts');
    if(error){ console.warn('[auth] adminListDrafts failed', error.message); return { ok:false, error:error.message, rows:[] }; }
    return { ok:true, rows: data || [] };
  },
  // One draft's files: [{name, body, edited_at}] — bundle.json + level-0NN.json.
  async adminDraftFiles(id){
    const { data, error } = await supabase.rpc('admin_draft_files', { p_draft: id });
    if(error) return { ok:false, error:error.message, rows:[] };
    return { ok:true, rows: data || [] };
  },
  // ── FIX A PUBLISHED LEVEL (db/023, Jed 2026-11-28) — admin only; the database refuses
  // anyone else. slot = 1-based position in the bundle (chapter level, not family number).
  async adminReplacePublishedLevel(bundleId, slot, draftId, fileName){
    const { data, error } = await supabase.rpc('admin_replace_published_level',
      { p_bundle: bundleId, p_slot: slot, p_src_draft: draftId, p_src_name: fileName });
    return error ? { ok:false, error:error.message } : Object.assign({ ok:true }, data || {});
  },
  // Put a fixed level back the way it was (logged as a fix of its own).
  async adminUndoLevelFix(fixId){
    const { data, error } = await supabase.rpc('admin_undo_level_fix', { p_fix: fixId });
    return error ? { ok:false, error:error.message } : Object.assign({ ok:true }, data || {});
  },
  // The last 50 fixes, newest first: [{id, bundle_id, title, slot, first_level, source, fixed_at}]
  async adminLevelFixes(){
    const { data, error } = await supabase.rpc('admin_level_fixes');
    if(error) return { ok:false, error:error.message, rows:[] };
    return { ok:true, rows: data || [] };
  },
  async publishBundle(id){
    const { error } = await supabase.rpc('publish_bundle', { p_id: id });
    return error ? { ok:false, error:error.message } : { ok:true };
  },
  async returnBundle(id, note){
    const { error } = await supabase.rpc('return_bundle', { p_id: id, p_note: note });
    return error ? { ok:false, error:error.message } : { ok:true };
  },
  // Review outcome of an author's OWN submissions: { id: {published, returned, note} }.
  async bundleReviews(ids){
    if(!ids || !ids.length) return {};
    const { data, error } = await supabase.from('bundles').select('id,published,returned_at,review_note').in('id', ids);
    if(error){ console.warn('[auth] bundleReviews failed', error.message); return {}; }
    const out = {};
    (data || []).forEach(r => { out[r.id] = { published: !!r.published, returned: !!r.returned_at && !r.published, note: r.review_note || '' }; });
    return out;
  },

  // ── BUG REPORTS (migration 005) — anyone files, only admins read ──────────────
  // Insert WITHOUT .select(): a non-admin can't read the row back (RLS), and asking
  // for it would turn a successful filing into an error.
  async fileBug(report){
    const row = Object.assign({}, report, { reporter: this.user ? this.user.id : null });
    const { error } = await supabase.from('bug_reports').insert(row);
    return error ? { ok:false, error:error.message } : { ok:true };
  },
  async listBugs(){
    const { data, error } = await supabase.from('bug_reports')
      .select('*').order('created_at', { ascending:false }).limit(200);
    if(error){ console.warn('[auth] listBugs failed', error.message); return { ok:false, error:error.message, rows:[] }; }
    return { ok:true, rows: data || [] };
  },
  async setBugStatus(id, status, note){
    const patch = { status, updated_at: new Date().toISOString() };
    if(note !== undefined) patch.admin_note = note || null;
    const { error } = await supabase.from('bug_reports').update(patch).eq('id', id);
    return error ? { ok:false, error:error.message } : { ok:true };
  },

  // Called from renderGrid() to paint the sign-in strip in the right state.
  stripHTML(){
    if(this.user){
      // Show the in-game ID (e.g. AbundantMind), NEVER the email: players record and
      // stream their play, and an email on screen would stop them uploading (Jed 2026-12-02).
      const name = (window.AkashicID && AkashicID.name()) || '';
      const who = String(name).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');  // a username is user text
      return '<div class="auth-strip">'
        + '<span class="auth-who">' + TXT('auth_signed_as')(who) + '</span>'
        + '<button class="auth-out" onclick="AkashicAuth.signOut()">' + TXT('auth_signout') + '</button>'
        + '</div>';
    }
    return '<div class="auth-strip">'
      + '<button class="auth-in" onclick="AkashicAuth.open()">' + TXT('auth_signin') + '</button>'
      + '</div>';
  }
};
window.AkashicAuth = AkashicAuth;

// Build the modal DOM once, injected at end of <body>, mirroring #qsurvey.
function buildModal(){
  if(document.getElementById('authbox')) return;
  const wrap = document.createElement('div');
  wrap.id = 'authbox';
  wrap.innerHTML =
    '<div class="wbox">'
    + '<h2>' + TXT('auth_title') + '</h2>'
    + '<p class="wmsg" id="auth-copy">' + TXT('auth_msg') + '</p>'
    + '<input id="auth-email" type="email" autocomplete="email" inputmode="email" placeholder="' + TXT('auth_email_ph') + '">'
    + '<div class="auth-status" id="auth-status"></div>'
    // Code row: hidden until a link is sent (see sendLink). one-time-code lets phones
    // offer the code from a text/mail notification; numeric keypad on tablets.
    + '<div id="auth-code-row" style="display:none;gap:8px;margin:8px 0;">'
    +   '<input id="auth-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="' + TXT('auth_code_ph') + '" style="flex:1;min-width:0;">'
    +   '<button class="auth-send" onclick="AkashicAuth.verifyCode()">' + TXT('auth_verify') + '</button>'
    + '</div>'
    + '<div class="auth-btns">'
    +   '<button class="auth-send" onclick="AkashicAuth.sendLink()">' + TXT('auth_send') + '</button>'
    +   '<button class="auth-no" onclick="AkashicAuth.close()">' + TXT('auth_cancel') + '</button>'
    + '</div></div>';
  document.body.appendChild(wrap);
  // Enter submits from the email field
  wrap.querySelector('#auth-email').addEventListener('keydown', e => {
    if(e.key === 'Enter'){ e.preventDefault(); AkashicAuth.sendLink(); }
  });
  // Enter submits from the code field too
  wrap.querySelector('#auth-code').addEventListener('keydown', e => {
    if(e.key === 'Enter'){ e.preventDefault(); AkashicAuth.verifyCode(); }
  });
}

// Repaint any live auth surface (the grid strip) after a state change. We detect
// "the Levels grid is showing" purely from the DOM — #pgrid-title exists only
// when renderGrid() painted last — since lastPView is classic-script-scoped and
// invisible to this module.
function refreshUI(){
  // Tell the page the session changed (the Admin menu entry shows only for admins).
  try{ window.dispatchEvent(new Event('akashic-auth')); }catch(e){}
  if(document.getElementById('pgrid-title') && typeof renderGrid === 'function'){
    renderGrid();
  }
  // Once a session resolves, the username override may have changed — repaint the
  // editor home + Profile menu so "Welcome back, {name}", the bundle labels, and
  // the profile name/sign-in state all reflect it.
  if(typeof window.updateHome === 'function') window.updateHome();
  if(typeof window.updateProfile === 'function') window.updateProfile();
}

// ── wire-up on load ──────────────────────────────────────────────────────────
registerStrings();

// Intercept every star write so a signed-in player's progress goes to the cloud
// too. localStorage still gets written first (original set), so logged-out and
// offline play are untouched; the cloud push is best-effort on top.
(function hookProgress(){
  const P = window.PlayerProgress; if(!P) return;
  const origSet = P.set.bind(P);
  P.set = function(n, s, rec){ origSet(n, s, rec); pushLevel(n); };
})();

// Mirror Settings edits to the display name into profiles.username for a signed-in
// user. Wraps AkashicID so index.html's Settings UI needs NO changes (same pattern
// as the PlayerProgress.set hook above). syncIdentity's own setUsername is guarded
// by applyingRemote, so adopting the server name never bounces back up.
(function hookIdentity(){
  if(!window.AkashicID) return;
  const origSet = AkashicID.setUsername.bind(AkashicID);
  AkashicID.setUsername = function(u){ origSet(u); pushUsername(u); };
  const origClear = AkashicID.clearUsername.bind(AkashicID);
  AkashicID.clearUsername = function(){ origClear(); pushUsername(null); };
})();

// React to sign-in / sign-out for the whole session lifecycle.
supabase.auth.onAuthStateChange(async (event, session) => {
  AkashicAuth.user = session ? session.user : null;
  if(event === 'SIGNED_IN' && AkashicAuth.user){
    AkashicAuth.close();
    const status = document.getElementById('auth-status');
    if(status) status.textContent = TXT('auth_syncing');
    try { await reconcile(AkashicAuth.user.id); } catch(e){ console.warn('[auth] reconcile failed', e); }
  }
  if(event === 'SIGNED_OUT' && window.AkashicID){
    AkashicID.clearUsername(); // drop the real-name override; the generated handle stays as the anon identity
  }
  refreshUI();
});

// Resolve the initial session (returning signed-in visitor, or a fresh
// magic-link redirect that the client auto-detected from the URL).
(async () => {
  let { data } = await supabase.auth.getSession();
  let freshAnon = false;
  if(!data.session){
    // No session at all → mint an ANONYMOUS one so every visitor has a real
    // server identity (auth.uid()) that can hold progress + a leaderboard seat
    // WITHOUT an email (Jed 2026-08-15). Requires Auth → Anonymous sign-ins ON.
    //
    // BUT ONLY ON PRODUCTION (Jed 2026-09-19). localhost/preview testing hits the
    // SAME live project, so auto-anon there mints a throwaway auth.users + profiles
    // row on EVERY fresh load — indistinguishable from a real anonymous player and
    // impossible to clean apart. Gate it to the real host so test loads leave ZERO
    // DB footprint (identity stays localStorage-only, exactly like a logged-out tier).
    // Escape hatch to exercise the anon path off-prod: ?anon=1 or localStorage
    // akashic-allow-anon='1'. Authed testing uses the ONE "Heffalump" account instead.
    const host = location.hostname;
    const isProd = host === 'akashictimes.com' || host.endsWith('.akashictimes.com');
    const forceAnon = /[?&]anon=1\b/.test(location.search) || (()=>{ try{ return localStorage.getItem('akashic-allow-anon')==='1'; }catch(e){ return false; } })();
    if(isProd || forceAnon){
      const { data: anon, error } = await supabase.auth.signInAnonymously();
      if(error){ console.warn('[auth] anonymous sign-in failed', error.message); }
      else if(anon && anon.session){ data = { session: anon.session }; freshAnon = true; }
      // the SIGNED_IN event fires for the fresh anon user → reconcile()+syncIdentity run there
    } else {
      console.info('[auth] anon sign-in skipped off production — no DB row created. Add ?anon=1 to test the anon path.');
    }
  }
  AkashicAuth.user = data.session ? data.session.user : null;
  // A RESTORED session (returning anon or permanent) does NOT fire SIGNED_IN, so
  // reconcile won't run — pull the durable identity here so "Welcome back, {name}"
  // reflects the server on every load. (freshAnon is already covered via SIGNED_IN.)
  if(AkashicAuth.user && !freshAnon){
    try { await syncIdentity(AkashicAuth.user.id); } catch(e){ console.warn('[auth] identity sync failed', e); }
    await syncMastery();
  }
  AkashicAuth.ready = true;
  refreshUI();
})();
