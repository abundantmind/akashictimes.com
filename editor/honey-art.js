// ═══ HONEY ART (Jed 2026-12-06) ═══════════════════════════════════════════════
// Honey: Egypt's tomb honey (the bee was Lower Egypt's emblem). It plays exactly like
// Desert Fog: a solid cell with no gem that creeps into a neighbouring gem cell after any
// move that lifts no honey (see CREEPERS in index.html). Its later container is the
// Clay Hive, which bursts and floods a 3×3 with honey.
//   honeySVG(px)     → one cell of honey (board overlay + palette swatch)
//   honeyIconSVG(px) → the goal icon (HUD, goal list, help card)
// Animation-contrast rule: a dark brown outline round a deep amber body, so it reads on
// the light sand cells; a pale gloss streak sells "sticky and wet".

// The pool outline: a rounded square whose bottom edge sags into two drips, so
// neighbouring honey cells read as one spreading spill. Drawn in a 100×100 box.
const HONEY_POOL='M 14 16 C 14 8, 22 6, 30 6 L 70 6 C 80 6, 94 8, 94 18 L 94 70'
  +' C 94 80, 88 84, 82 84 C 80 94, 70 96, 68 86 C 60 88, 48 88, 40 86'
  +' C 38 98, 24 98, 24 86 C 14 86, 6 80, 6 70 L 6 22 C 6 16, 10 16, 14 16 Z';

function honeySVG(px){
  const s=px||34, ink='#4a2806';
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">`
    // a square base under the pool so a honey region has no sand gaps between cells
    +`<rect x="2" y="2" width="96" height="96" rx="10" fill="#b8740e"/>`
    // the pool itself — deep amber, dark outline
    +`<path d="${HONEY_POOL}" fill="#e09a1c" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`
    // a darker inner swirl: the honey is thick and slowly moving
    +`<path d="M 26 52 C 36 42, 54 44, 58 54 C 62 64, 74 62, 76 52" fill="none" stroke="#a8620a" stroke-width="5" stroke-linecap="round"/>`
    // the gloss streak and a bead of light: wet, sticky
    +`<path d="M 22 26 C 30 18, 44 16, 54 20" fill="none" stroke="#fff2c4" stroke-width="6" stroke-linecap="round" opacity=".9"/>`
    +`<circle cx="70" cy="28" r="5" fill="#fff2c4" opacity=".85"/>`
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
