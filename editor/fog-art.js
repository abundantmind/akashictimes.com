// ═══ DESERT FOG ART (Jed 2026-11-23) ═════════════════════════════════════════
// Desert Fog is the dusty morning fog that rolls off the desert road: a solid billow
// that fills its cell, holds no gem, and creeps into a neighbouring gem cell on any
// move that leaves its region untouched.
//   fogSVG(px)     → one cell of fog (board overlay + palette swatch)
//   fogIconSVG(px) → the goal icon (HUD, goal list, help card)
// Animation-contrast rule: a dark taupe outline + mid-tone dusty body, so it reads on
// the light sand cells (pale grey fog vanished against them).

// The billow outline: four lobes round a square, so neighbouring fog cells read as one
// rolling bank. Drawn in a 100×100 box.
const FOG_BILLOW='M 18 30 C 14 14, 34 6, 44 16 C 52 4, 74 6, 78 20 C 94 20, 98 40, 88 50'
  +' C 98 62, 90 84, 74 82 C 68 96, 44 98, 38 86 C 22 94, 4 80, 12 64 C 0 56, 2 34, 18 30 Z';

// One cell of the cloud, drawn the way the board draws an isolated fog cell (creeperPoolEl in
// index.html, 2026-12-06): a round-cornered dusty taupe patch with a dark edge, a pale lit
// top edge and two drifting swirls. On the board, joined fog cells merge into one cloud.
// (The billow outline above is kept for the goal icon.)
function fogSVG(px){
  const s=px||34, ink='#4e3f28';
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">`
    +`<rect x="2" y="2" width="96" height="96" rx="40" fill="#cdbf9f" stroke="${ink}" stroke-width="4.5"/>`
    +`<rect x="18" y="12" width="46" height="10" rx="5" fill="#f3ead4" opacity=".85"/>`                  // pale lit top edge
    +`<path d="M 16 54 Q 39 38, 62 54" fill="none" stroke="#7a6848" stroke-width="7" stroke-linecap="round" opacity=".75"/>` // drifting swirls
    +`<path d="M 44 74 Q 61 62, 78 74" fill="none" stroke="#7a6848" stroke-width="7" stroke-linecap="round" opacity=".6"/>`
    +`</svg>`;
}

// The goal icon: the same billow on its own (no square base), a touch bolder.
function fogIconSVG(px){
  const s=px||34, ink='#4e3f28';
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">`
    +`<path d="${FOG_BILLOW}" fill="#cdbf9f" stroke="${ink}" stroke-width="6" stroke-linejoin="round"/>`
    +`<path d="M 26 46 C 36 36, 52 38, 56 48 C 60 58, 74 58, 78 48" fill="none" stroke="#7a6848" stroke-width="7" stroke-linecap="round"/>`
    +`<path d="M 24 28 C 30 18, 40 16, 46 24" fill="none" stroke="#f3ead4" stroke-width="6" stroke-linecap="round"/>`
    +`</svg>`;
}
