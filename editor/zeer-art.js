// ═══ SHEDEH ZEER ART (Jed 2026-11-22) ═══════════════════════════════════════
// The Zeer is Egypt's clay refrigerator; here it is a 2×2 terracotta cabinet with
// two acacia-wood doors, holding 8 sealed jars of Shedeh (the pharaohs' dark red
// pomegranate drink) on two shelves of four.
//   zeerSVG({doors:'shut'|'open', jars:0..8}, px) → one SVG that spans the 2×2 block
//   shedehJarSVG(px)                              → a single jar (goal icon / HUD)
// Animation-contrast rule: dark outlines + saturated bodies so it reads on the
// light sand cells. Jars leave in reading order (top shelf first, left to right).

// One sealed Shedeh jar, drawn in a w×h box whose top-left is (x,y). Clay body,
// pomegranate-red wax seal + band, dark outline.
function shedehJarPath(x,y,w,h){
  const cx=x+w/2, ink='#2a0e05';
  return ''
    // body: a fat amphora — shoulders, belly, narrow foot
    +`<path d="M ${cx-w*.18} ${y+h*.22} C ${cx-w*.48} ${y+h*.30}, ${cx-w*.50} ${y+h*.78}, ${cx-w*.16} ${y+h*.95}`
    +` L ${cx+w*.16} ${y+h*.95} C ${cx+w*.50} ${y+h*.78}, ${cx+w*.48} ${y+h*.30}, ${cx+w*.18} ${y+h*.22} Z"`
    +` fill="#c8743a" stroke="${ink}" stroke-width="${w*.07}" stroke-linejoin="round"/>`
    // pomegranate band round the belly — the Shedeh showing through
    +`<path d="M ${cx-w*.40} ${y+h*.55} Q ${cx} ${y+h*.64} ${cx+w*.40} ${y+h*.55} L ${cx+w*.38} ${y+h*.68} Q ${cx} ${y+h*.77} ${cx-w*.38} ${y+h*.68} Z" fill="#a0102e"/>`
    // neck
    +`<rect x="${cx-w*.14}" y="${y+h*.10}" width="${w*.28}" height="${h*.14}" fill="#b0602c" stroke="${ink}" stroke-width="${w*.06}"/>`
    // red wax seal on top
    +`<ellipse cx="${cx}" cy="${y+h*.09}" rx="${w*.22}" ry="${h*.07}" fill="#c4143c" stroke="${ink}" stroke-width="${w*.06}"/>`
    // a highlight so it reads as round clay
    +`<path d="M ${cx-w*.26} ${y+h*.40} Q ${cx-w*.30} ${y+h*.50} ${cx-w*.24} ${y+h*.62}" fill="none" stroke="#f0b27a" stroke-width="${w*.06}" stroke-linecap="round" opacity=".8"/>`;
}

// ═══ COWS (Day 8, Eight Maids a-Milking) ════════════════════════════════════
// "zeers":"cows" in a level file draws its Zeers as cows in their stalls and its jars as
// pails of milk. LOOK AND SOUND ONLY: shut = asleep, open = awake with a maid milking her.
const COW_INK='#2b1a10';
// One full pail in a w×h box whose top-left is (x,y).
function milkPailPath(x,y,w,h){
  return `<path d="M ${x+w*.14} ${y+h*.36} Q ${x+w*.5} ${y-h*.22} ${x+w*.86} ${y+h*.36}" fill="none" stroke="${COW_INK}" stroke-width="${w*.08}"/>`   // handle
    +`<path d="M ${x+w*.06} ${y+h*.36} L ${x+w*.2} ${y+h*.97} L ${x+w*.8} ${y+h*.97} L ${x+w*.94} ${y+h*.36} Z" fill="#7f9db5" stroke="${COW_INK}" stroke-width="${w*.08}" stroke-linejoin="round"/>`
    +`<path d="M ${x+w*.14} ${y+h*.62} L ${x+w*.86} ${y+h*.62}" stroke="#4f6b82" stroke-width="${w*.07}"/>`
    +`<ellipse cx="${x+w*.5}" cy="${y+h*.36}" rx="${w*.44}" ry="${h*.13}" fill="#ffffff" stroke="${COW_INK}" stroke-width="${w*.08}"/>`;               // the milk
}
function milkPailSVG(px){
  const s=px||34;
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${milkPailPath(14,14,72,82)}</svg>`;
}
// A milkmaid's head and shoulders, centred on (x,y), scaled by k. Drawn in a 40-wide space.
function maidPath(x,y,k){
  return `<g transform="translate(${x} ${y}) scale(${k})" stroke="${COW_INK}" stroke-width="2" stroke-linejoin="round">`
    +`<path d="M -17 32 Q -16 13 0 12 Q 16 13 17 32 Z" fill="#b3202c"/><path d="M -7 32 L -6 14 Q 0 19 6 14 L 7 32 Z" fill="#ffffff"/>`   // red dress, white apron
    +`<circle cx="0" cy="2" r="11" fill="#f2c39b"/><path d="M -11 0 Q -9 -7 0 -7 Q 9 -7 11 0 L 11 -4 L -11 -4 Z" fill="#8a4b1d"/>`           // face, hair
    +`<path d="M -14 -1 Q -17 -17 0 -18 Q 17 -17 14 -1 Q 8 -8 0 -8 Q -8 -8 -14 -1 Z" fill="#ffffff"/>`                                      // bonnet
    +`<circle cx="-4" cy="3" r="1.4" fill="${COW_INK}" stroke="none"/><circle cx="4" cy="3" r="1.4" fill="${COW_INK}" stroke="none"/>`
    +`<path d="M -4 7 Q 0 11 4 7" fill="none" stroke-width="1.6"/></g>`;
}
// The finale's maid: head and shoulders with her pail.
function maidSVG(px){
  const s=px||44;
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${maidPath(46,40,1.75)}${milkPailPath(54,58,38,40)}</svg>`;
}
function cowSVG(state,px){
  const s=px||96, ink=COW_INK, jars=Math.max(0,Math.min(8,state&&state.jars!=null?state.jars:8)), asleep=!!state&&state.doors==='shut';
  let g=`<rect x="3" y="3" width="94" height="94" rx="7" fill="${asleep?'#7a4a22':'#a8692f'}" stroke="${ink}" stroke-width="3"/>`;       // the stall: darker while she sleeps
  for(const x of [26,50,74])g+=`<line x1="${x}" y1="5" x2="${x}" y2="95" stroke="${ink}" stroke-opacity=".28" stroke-width="2"/>`;      // planks
  g+=`<path d="M4 84 L12 74 L20 83 L30 73 L40 83 L52 73 L62 83 L74 73 L84 83 L92 75 L96 84 L96 91 Q96 96 91 96 L9 96 Q4 96 4 91 Z" fill="#e8c25a" stroke="${ink}" stroke-width="1.5"/>`; // straw
  const crowd=!asleep&&jars>4;                                    // two rows of pails: cow and maid a little smaller and higher
  const hx=asleep?50:36, hy=asleep?46:crowd?32:38;                                                                                              // she shifts over to make room for the maid
  g+=`<g transform="translate(${hx} ${hy})${crowd?' scale(.84)':''}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round">`
    +`<path d="M-17 -20 Q-27 -26 -24 -34 Q-16 -31 -10 -24 Z M17 -20 Q27 -26 24 -34 Q16 -31 10 -24 Z" fill="#ead9b0"/>`                    // horns
    +`<path d="M-20 -12 Q-35 -20 -33 -6 Q-28 1 -18 -3 Z M20 -12 Q35 -20 33 -6 Q28 1 18 -3 Z" fill="#3a2a22"/>`                            // ears
    +`<path d="M-20 -14 Q-18 -28 0 -28 Q18 -28 20 -14 L15 16 Q0 24 -15 16 Z" fill="#ffffff"/>`                                            // head
    +`<path d="M4 -28 Q18 -27 20 -14 L18 -1 Q8 2 5 -10 Z" fill="#3a2a22"/>`                                                               // patch
    +`<ellipse cx="0" cy="15" rx="18" ry="11" fill="#f0a3a0"/><circle cx="-7" cy="14" r="2.4" fill="${ink}" stroke="none"/><circle cx="7" cy="14" r="2.4" fill="${ink}" stroke="none"/>`;  // muzzle
  g+=asleep
    ? `<path d="M-14 -6 Q-9 -2 -5 -6" fill="none"/><path d="M6 -6 Q10 -2 15 -6" fill="none" stroke="#ffffff"/>`                           // closed eyes
    : `<circle cx="-9" cy="-7" r="4" fill="${ink}" stroke="none"/><circle cx="11" cy="-7" r="4.6" fill="#ffffff" stroke="none"/><circle cx="11" cy="-7" r="3.2" fill="${ink}" stroke="none"/><circle cx="-10" cy="-8.4" r="1.3" fill="#fff" stroke="none"/>`;
  g+='</g>';
  if(asleep){
    g+=`<g font-family="Georgia,serif" font-weight="700" fill="#ffe9a8" stroke="${ink}" stroke-width=".8"><text x="76" y="30" font-size="17">z</text><text x="85" y="18" font-size="12">z</text></g>`;
    return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
  }
  g+=maidPath(76,crowd?25:32,crowd?.84:.92);
  // the pails she has left to give: one row up to four, two smaller rows past that
  const two=crowd, w=two?16:21, h=two?16:27, per=4;
  for(let i=0;i<jars;i++){ const row=Math.floor(i/per), n=Math.min(per,jars-row*per); g+=milkPailPath(50-(n*(w+2)-2)/2+(i%per)*(w+2),(two?60:67)+row*17.5,w,h); }
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
const zeersAreCows=()=>typeof levelZeers!=='undefined'&&levelZeers==='cows';   // the open level's look

function shedehJarSVG(px){
  if(zeersAreCows())return milkPailSVG(px);
  const s=px||34;
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${shedehJarPath(18,6,64,90)}</svg>`;
}

function zeerSVG(state,px){
  if(zeersAreCows())return cowSVG(state,px);
  const s=px||96, ink='#2a0e05';
  const jars=Math.max(0,Math.min(8,state&&state.jars!=null?state.jars:8));
  const shut=state&&state.doors==='shut';
  let g='';
  // ── the terracotta housing: thick clay frame, Egyptian cavetto cornice on top ──
  g+=`<rect x="3" y="9" width="94" height="88" rx="6" fill="#8a3a18" stroke="${ink}" stroke-width="3"/>`;
  g+=`<path d="M 1 13 Q 50 2 99 13 L 99 19 L 1 19 Z" fill="#6a2a10" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>`; // cornice
  g+=`<rect x="5" y="16" width="90" height="3" fill="#d9a441"/>`;                                    // gold band
  // ── the niche (dark, so the jars pop) ──
  g+=`<rect x="10" y="23" width="80" height="68" rx="3" fill="#2a1208" stroke="${ink}" stroke-width="2"/>`;
  // two shelves
  g+=`<rect x="10" y="55" width="80" height="4" fill="#6a3416"/>`;
  g+=`<rect x="10" y="87" width="80" height="4" fill="#6a3416"/>`;
  // ── 8 jars, 4 per shelf; the first (8 - jars) in reading order are gone ──
  const gone=8-jars;
  for(let i=0;i<8;i++){
    if(i<gone)continue;
    const row=Math.floor(i/4), col=i%4;
    g+=shedehJarPath(12+col*19.5, 26+row*32, 18, 29);
  }
  // ── shut doors: two acacia panels over the niche, gold ring pulls at the seam ──
  if(shut){
    for(const [x,flip] of [[10,false],[50,true]]){
      g+=`<rect x="${x}" y="23" width="40" height="68" fill="#5a3416" stroke="${ink}" stroke-width="2"/>`;
      g+=`<line x1="${x+13.3}" y1="25" x2="${x+13.3}" y2="89" stroke="#3e2410" stroke-width="1.5"/>`; // planks
      g+=`<line x1="${x+26.6}" y1="25" x2="${x+26.6}" y2="89" stroke="#3e2410" stroke-width="1.5"/>`;
      g+=`<rect x="${x+5}" y="30" width="30" height="5" fill="#2f6fb0" stroke="${ink}" stroke-width="1"/>`;  // faience inlay
      g+=`<rect x="${x+5}" y="79" width="30" height="5" fill="#2f6fb0" stroke="${ink}" stroke-width="1"/>`;
      // pomegranate badge on each door: tells you what's inside
      g+=`<circle cx="${x+20}" cy="57" r="8" fill="#a0102e" stroke="${ink}" stroke-width="2"/>`;
      g+=`<path d="M ${x+16} 50 L ${x+18} 47 L ${x+20} 50 L ${x+22} 47 L ${x+24} 50" fill="#a0102e" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>`;
      const px2=flip?x+4:x+36;                                                                     // pull sits by the seam
      g+=`<circle cx="${px2}" cy="62" r="3" fill="none" stroke="#d9a441" stroke-width="2"/>`;
    }
    g+=`<line x1="50" y1="23" x2="50" y2="91" stroke="${ink}" stroke-width="2.5"/>`;               // the seam
  }
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
