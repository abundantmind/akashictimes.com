// ═══ HONEY ART (Jed 2026-12-06) ═══════════════════════════════════════════════
// Honey: Egypt's tomb honey (the bee was Lower Egypt's emblem). It plays exactly like
// Desert Fog: a solid cell with no gem that creeps into a neighbouring gem cell after any
// move that lifts no honey (see CREEPERS in index.html). Its later container is the
// Clay Hive, which bursts and floods a 3×3 with honey.
//   honeySVG(px)     → one cell of honey (board overlay + palette swatch)
//   honeyIconSVG(px) → the goal icon (HUD, goal list, help card)
// Animation-contrast rule: a dark brown outline round a deep amber body, so it reads on
// the light sand cells; a pale gloss streak sells "sticky and wet".

// One cell of the pool, drawn the way the board draws an isolated honey cell (honeyPoolEl in
// index.html): a rounded amber square with a dark shoreline, a gloss on the top shore, a bead
// of light and a slow dark swirl. On the board, joined honey cells merge into one pool.
function honeySVG(px){
  const s=px||34, ink='#4a2806';
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">`
    +`<rect x="2" y="2" width="96" height="96" rx="28" fill="#e09a1c" stroke="${ink}" stroke-width="4.5"/>`
    +`<rect x="4" y="82" width="92" height="12" rx="6" fill="#784000" opacity=".25"/>`    // deeper amber at the bottom: thick, heavy
    +`<rect x="18" y="12" width="46" height="10" rx="5" fill="#fff2c4" opacity=".85"/>`   // gloss on the top shore
    +`<circle cx="68" cy="58" r="6" fill="#fff2c4" opacity=".7"/>`                        // a bead of light
    +`<rect x="22" y="58" width="34" height="6" rx="3" fill="#a8620a" opacity=".55"/>`    // a slow dark swirl
    +`</svg>`;
}

// The goal icon: a single honey drop, outlined, with its gloss.
function honeyIconSVG(px){
  const s=px||34, ink='#4a2806';
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">`
    +`<path d="M 50 6 C 62 28, 82 46, 82 64 C 82 84, 66 96, 50 96 C 34 96, 18 84, 18 64 C 18 46, 38 28, 50 6 Z" fill="#e09a1c" stroke="${ink}" stroke-width="6" stroke-linejoin="round"/>`
    +`<path d="M 34 60 C 34 50, 40 42, 46 36" fill="none" stroke="#fff2c4" stroke-width="7" stroke-linecap="round"/>`
    +`</svg>`;
}
