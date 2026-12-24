// ═══ 12 DAYS ART, Days 9 to 12 (2026-12-23) ═══════════════════════════════════
// LOOKS ONLY, asked for by a level file and never by a rule:
//   "keys":"ladies"    Ankhs drawn as dancing ladies   → ladySVG(px)
//   "hoppers":"lords"  Grasshoppers wearing a crown     → lordCrown(s), added inside puSVG
//   "tires":"drums"    tires drawn as toy drums         → drumSVG(hp, px)
//   "paint":"gold"     clover drawn as gold (index.html, paintHex)
//   finale stars: lady, lord, piper, drummer            → ladySVG, lordSVG, piperSVG, drummerSVG
// Animation-contrast rule: dark outlines and saturated bodies, so they read on the light sand.
const DAYS_INK='#22141c';
const daysSVG=(px,art)=>`<svg width="${px}" height="${px}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><g stroke="${DAYS_INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${art}</g></svg>`;
// A plain face, centred on (x,y): skin, two eyes, a smile. Hair and hats go on top.
const daysFace=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#f2c39b"/>`
  +`<circle cx="${x-r*.36}" cy="${y+r*.05}" r="${r*.13}" fill="${DAYS_INK}" stroke="none"/><circle cx="${x+r*.36}" cy="${y+r*.05}" r="${r*.13}" fill="${DAYS_INK}" stroke="none"/>`
  +`<path d="M ${x-r*.35} ${y+r*.42} Q ${x} ${y+r*.75} ${x+r*.35} ${y+r*.42}" fill="none" stroke-width="2"/>`;

// DAY 9: a lady mid-twirl, arms up, in a violet gown (no violet gems on her board)
function ladySVG(px){
  return daysSVG(px||44,
    `<path d="M40 44 Q24 34 30 14 M60 44 Q76 34 70 14" fill="none" stroke="${DAYS_INK}" stroke-width="9"/>`          // arms, outlined
    +`<path d="M40 44 Q24 34 30 14 M60 44 Q76 34 70 14" fill="none" stroke="#f2c39b" stroke-width="4.5"/>`
    +`<path d="M41 42 L59 42 L61 58 Q82 70 92 90 Q72 98 50 92 Q28 98 8 90 Q18 70 39 58 Z" fill="#7d3cb5"/>`           // gown
    +`<path d="M39 58 Q50 63 61 58" fill="none" stroke="#f0c23c" stroke-width="4"/>`                                   // gold sash
    +`<path d="M36 66 Q30 80 27 92 M50 64 L50 91 M64 66 Q70 80 73 92" fill="none" stroke="#4f2080" stroke-width="2.5"/>` // folds
    +`<path d="M36 26 Q34 8 50 8 Q66 8 64 26 Q64 36 58 36 L42 36 Q36 36 36 26 Z" fill="#5a2f14"/><circle cx="50" cy="7" r="5.5" fill="#5a2f14"/>` // hair and bun
    +daysFace(50,27,11)+`<path d="M39 22 Q50 12 61 22 Q50 18 39 22 Z" fill="#5a2f14" stroke-width="1.5"/>`);
}

// DAY 10: a gold crown over the Grasshopper's head, in puSVG's own size-s coordinates
function lordCrown(s){
  const p=(x,y)=>(s*x).toFixed(2)+' '+(s*y).toFixed(2);
  return `<path d="M${p(.10,.35)} L${p(.04,.13)} L${p(.16,.23)} L${p(.25,.06)} L${p(.34,.23)} L${p(.46,.13)} L${p(.40,.35)} Z" fill="#f2b91f" stroke="#5e3d00" stroke-width="${Math.max(1,s*.03)}" stroke-linejoin="round"/>`
    +`<circle cx="${s*.25}" cy="${s*.28}" r="${s*.03}" fill="#c0182b"/>`
    +`<path d="M${p(.36,.50)} Q${p(.60,.36)} ${p(.92,.52)} Q${p(.84,.66)} ${p(.90,.78)} Q${p(.62,.62)} ${p(.38,.60)} Z" fill="#c0182b" stroke="#5a0a14" stroke-width="${Math.max(1,s*.02)}" stroke-linejoin="round"/>`; // cape
}
// The finale's lord: the same crowned Grasshopper, whatever level is open
function lordSVG(px){ const keep=levelHoppers; levelHoppers='lords'; try{ return puSVG('helicopter',px||44); } finally { levelHoppers=keep; } }

// DAY 11: a piper in a green tunic and a feathered cap, playing his pipe
function piperSVG(px){
  return daysSVG(px||44,
    `<path d="M32 60 Q50 48 68 60 L76 96 L24 96 Z" fill="#1f7a45"/><path d="M27 82 L73 82" stroke="#f0c23c" stroke-width="5"/>`  // tunic and belt
    +daysFace(50,36,15)
    +`<path d="M32 28 Q34 10 58 12 Q72 14 70 28 Q50 20 32 28 Z" fill="#a8202e"/><path d="M62 15 Q74 0 90 4 Q82 16 66 20 Z" fill="#ffffff" stroke-width="2.5"/>` // cap and feather
    +`<path d="M48 46 L18 68" stroke="${DAYS_INK}" stroke-width="10"/><path d="M48 46 L18 68" stroke="#e8b23a" stroke-width="5.5"/>`  // the pipe
    +`<circle cx="34" cy="59" r="5" fill="#f2c39b"/><circle cx="26" cy="66" r="5" fill="#f2c39b"/>`                               // hands
    +`<path d="M10 52 L10 38 L20 35 L20 48" fill="none" stroke-width="2.5"/><circle cx="7.5" cy="52" r="3" fill="${DAYS_INK}"/><circle cx="17.5" cy="48.5" r="3" fill="${DAYS_INK}"/>`); // the tune
}

// DAY 12: a toy drum. Three hits left = a cap of snow; two = quiet, sticks at rest; one = sounding
function drumArt(hp){
  let g=`<path d="M12 34 L16 82 Q50 98 84 82 L88 34 Z" fill="#c0202c"/>`                                                        // shell
    +`<path d="M14 40 L27 85 L38 45 L50 90 L62 45 L73 85 L86 40" fill="none" stroke="#ffd24a" stroke-width="3.5"/>`              // cords
    +`<path d="M15 76 Q50 93 85 76 L84 85 Q50 101 16 85 Z" fill="#22418f"/>`                                                    // bottom hoop
    +`<ellipse cx="50" cy="33" rx="40" ry="14" fill="#22418f"/><ellipse cx="50" cy="30" rx="35" ry="10.5" fill="${hp===1?'#ffe38a':'#fbf3df'}"/>`; // top hoop and skin
  if(hp>=3)g+=`<path d="M12 28 Q24 8 50 10 Q76 8 88 28 Q74 36 64 29 Q50 40 38 30 Q24 38 12 28 Z" fill="#ffffff"/>`;
  if(hp===2)g+=`<path d="M28 34 L70 14 M72 34 L30 14" stroke-width="7"/><path d="M28 34 L70 14 M72 34 L30 14" stroke="#c98a3f" stroke-width="3.5"/>`;
  if(hp===1)g+=`<path d="M38 16 L33 5 M50 14 L50 2 M62 16 L67 5" stroke="#b5560a" stroke-width="4"/>`;                           // the beat
  return g;
}
const drumSVG=(hp,px)=>daysSVG(px||44,drumArt(Math.max(1,Math.min(3,hp||1))));
// The finale's drummer: a toy soldier behind his drum
function drummerSVG(px){
  return daysSVG(px||44,
    `<path d="M28 92 L30 52 Q50 42 70 52 L72 92 Z" fill="#22418f"/>`                                                            // coat
    +daysFace(50,35,13)
    +`<path d="M36 27 L37 5 Q50 0 63 5 L64 27 Q50 21 36 27 Z" fill="#20202c"/><path d="M34 27 Q50 20 66 27" fill="none" stroke="#f0c23c" stroke-width="4"/>` // shako
    +`<g transform="translate(24 52) scale(.52)">${drumArt(1).replace(/<path d="M38 16[^>]*>/,'')}</g>`                        // the drum, without its beat lines
    +`<path d="M24 52 L44 66 M76 52 L56 66" stroke-width="7"/><path d="M24 52 L44 66 M76 52 L56 66" stroke="#c98a3f" stroke-width="3.5"/>`
    +`<circle cx="24" cy="52" r="6" fill="#f2c39b"/><circle cx="76" cy="52" r="6" fill="#f2c39b"/>`);
}
