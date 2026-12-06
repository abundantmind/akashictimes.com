// ═══ NEW-ELEMENT INTRO CARDS (Jed 2026-12-05) ═══════════════════════════════════
// The first time a player meets a board element, a card introduces it before
// their first move. A level that brings several new elements shows one card per
// element, in sequence ("New element · 1 of 3"). Once a card is dismissed, that
// element is SEEN on this device and never introduced again.
//
// Jed's calls: "seen" lives on the DEVICE for now (localStorage, no account sync);
// NO cards in the editor (▶Play never calls beginPlaySession, so it never asks);
// the Qualifying level is power-up training, so it skips them too.
//
// Art is drawn by the SAME functions that paint the board (gemSVG, overlaySVG,
// obsSVG, genHTML, zeerSVG …), so a card always looks like what's on the board.
// A future element = one catalog entry below (has + art + copy), nothing else.
(function(){
  const SEEN_KEY='akashicswaps-seen-elements';   // JSON array of catalog ids
  const T=56;                                    // card tile size (px)

  // ── art helpers ─────────────────────────────────────────────────────────────
  // One sand board cell; `bg` swaps the sand for a substrate colour (clover).
  const tile=(inner,bg)=>'<span class="ei-tile"'+(bg?' style="background:'+bg+';box-shadow:0 0 0 1.5px '+bg+'"':'')+'>'+(inner||'')+'</span>';
  // Something drawn OVER the cell's contents (chain, cover, crate, fog) — same as the board's overlay layer.
  const over=svg=>'<span class="ei-over">'+svg+'</span>';
  const gem=i=>gemSVG(i,Math.round(T*0.8));
  const row=(...tiles)=>'<span class="ei-row">'+tiles.join('')+'</span>';
  const arrow='<span class="ei-arrow">→</span>';
  // A window mouth on a tile edge: blue Exit on the bottom, orange Re-entry on the top.
  const mouth=exit=>'<span class="ei-mouth" style="background:'+(exit?'#2f6fe0':'#f07a1a')+';'+(exit?'bottom:-1px':'top:-1px')+'"></span>';
  // Two tiles with a barrier on the seam between them (yellow, or the black/yellow stripe).
  const barrier=striped=>'<span class="ei-row ei-seam">'+tile(gem(1))
    +'<span class="ei-bar'+(striped?' ei-bar-stripe':'')+'"></span>'+tile(gem(3))+'</span>';

  // ── the catalog — order = the order cards appear on a level ─────────────────
  // has(cd) is asked of every ACTIVE cell; goals = goal kinds that also count
  // (a clover goal introduces clover even before any is painted).
  const CATALOG=[
    {id:'clover', title:'Clover',
     text:'Match a gem standing on clover and clover spreads under every gem in that match. Power-up blasts that touch clover plant their whole area.',
     has:cd=>cd.sub==='clover', goals:['plant'],
     art:()=>row(tile(gem(2),'#3a9a4a'),tile(gem(2),'#3a9a4a'),tile(gem(2)))},
    {id:'chain', title:'Chains',
     text:'A chained gem can’t move. Match it, or hit it with a power-up, to break a link. Heavier chains take more hits.',
     has:cd=>/^bind/.test(cd.obs||''),
     art:()=>row(tile(gem(0)+over(overlaySVG('bind1',T))),tile(gem(0)+over(overlaySVG('bind2',T))),tile(gem(0)+over(overlaySVG('bind3',T))))},
    {id:'cover', title:'Covers',
     text:'A cover holds the gem beneath it. Match right next to it, or hit it with a power-up, to tear it away. Darker covers take more hits.',
     has:cd=>/^leaf/.test(cd.obs||''),                              // internal id stays 'leaf' (saved levels)
     art:()=>row(tile(over(overlaySVG('leaf1',T))),tile(over(overlaySVG('leaf2',T))),tile(over(overlaySVG('leaf3',T))))},
    {id:'egg', title:'Easter Eggs',
     text:'Easter eggs hide under covers. Tear the cover away and the egg is yours.',
     has:cd=>cd.item==='egg', goals:['egg'],
     art:()=>row(tile(over(overlaySVG('leaf1',T))),arrow,tile(eggSVG('D',Math.round(T*0.8))))},
    {id:'ankh', title:'Ankhs',
     text:'Ankhs fall straight down. Clear the gems beneath one, and the moment it reaches the bottom it’s collected.',
     has:cd=>cd.item==='key', goals:['key'],
     art:()=>row(tile(obsSVG(OBS_BYID.key,Math.round(T*0.8))),arrow   /* the black board Ankh — the gold goal icon vanishes on sand */,tile(),arrow,tile('<span class="ei-exit">▼</span>'))},
    {id:'crate', title:'Crates',
     text:'Crates are solid — no gem inside. Match right next to one, or hit it with a power-up, to crack it. Tougher crates take several hits.',
     has:cd=>/^crate/.test(cd.obs||''), goals:['crate'],
     art:()=>row(tile(over(overlaySVG('crate1',T))),tile(over(overlaySVG('crate2',T))),tile(over(overlaySVG('crate3',T))))},
    {id:'tire', title:'Tires',
     text:'Tires roll with the gems but never match. Match next to one, or hit it with a power-up, to knock off a layer. A Dragonfly stops at the first tire it meets.',
     has:cd=>/^tire/.test(cd.item||''), goals:['tire'],
     art:()=>row(tile(tireSVG(3,Math.round(T*0.8))),tile(tireSVG(2,Math.round(T*0.8))),tile(tireSVG(1,Math.round(T*0.8))))},
    {id:'window', title:'Windows',
     text:'A gem that falls into a blue window comes out of its orange partner.',
     has:cd=>cd.source==='winExit'||cd.source==='winEntry',
     art:()=>row(tile(gem(4)+mouth(true)),arrow,tile(gem(4)+mouth(false)))},
    {id:'barrier', title:'Yellow Barriers',
     text:'Gems can’t swap or flow across a yellow barrier. Matches still count through it. Only a power-up blast that crosses it breaks it.',
     has:cd=>cd.wallE==='breakable'||cd.wallS==='breakable',
     art:()=>barrier(false)},
    {id:'stripe', title:'Striped Barriers',
     text:'Striped barriers never break. Gems can’t swap or flow across them, but power-up blasts pass right through.',
     has:cd=>cd.wallE==='unbreakable'||cd.wallS==='unbreakable',
     art:()=>barrier(true)},
    {id:'generator', title:'Generators',
     text:'A generator drops a fresh gem whenever the cell its arrow points at is empty — and now and then a power-up. It never goes away.',
     has:cd=>!!cd.gen,
     art:()=>row(tile(genHTML({emit:'helicopter',every:5},'down',Math.round(T*0.8))),arrow,tile(puSVG('helicopter',Math.round(T*0.8))))},
    {id:'fog', title:'Desert Fog',
     text:'Fog is solid. Match beside it or blast it and it lifts — but every move that leaves a patch untouched, that patch creeps into one more cell.',
     has:cd=>cd.obs==='fog', goals:['fog'],
     art:()=>row(tile(over(overlaySVG('fog',T))),arrow,tile(over(overlaySVG('fog',T))),tile(over(overlaySVG('fog',T))))},
    {id:'zeer', title:'Shedeh Zeer',
     text:'A clay cooler with 8 jars of Shedeh. The first match beside it opens the doors; after that, every match touching it takes out a jar.',
     has:cd=>cd.obs==='zeer', goals:['shedeh'],
     art:()=>'<span class="ei-zeer">'+zeerSVG({jars:8,doors:'shut'},T*2)+'</span>'},
  ];

  // ── seen set (this device) ──────────────────────────────────────────────────
  function seen(){ try{ return new Set(JSON.parse(localStorage.getItem(SEEN_KEY)||'[]')); }catch(e){ return new Set(); } }
  function markSeen(id){ const s=seen(); s.add(id); try{ localStorage.setItem(SEEN_KEY,JSON.stringify([...s])); }catch(e){} }

  // Every catalog element on the CURRENT board (whole board — a flyover's later
  // stages included, since its opening pan shows the player all of it) or named by a goal.
  function present(){
    const goalKinds=new Set((typeof playerGoals!=='undefined'&&playerGoals||[]).map(g=>g.kind)); // bare name: a classic-script let isn't on window
    return CATALOG.filter(el=>{
      if(el.goals&&el.goals.some(k=>goalKinds.has(k)))return true;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; if(cd&&cd.active&&el.has(cd))return true; }
      return false;
    });
  }
  // The elements on this level the player has NOT met yet.
  function fresh(){ const s=seen(); return present().filter(el=>!s.has(el.id)); }

  // ── the card sequence ───────────────────────────────────────────────────────
  let queue=[],idx=0,onDone=null,replaying=false; // replaying = opened from the HUD button, not a first meeting
  function paint(){
    const el=queue[idx];
    document.getElementById('eintro-cap').textContent=(replaying?'On this board':'New element')+(queue.length>1?' · '+(idx+1)+' of '+queue.length:'');
    document.getElementById('eintro-title').textContent=el.title;
    document.getElementById('eintro-art').innerHTML=el.art();
    document.getElementById('eintro-text').textContent=el.text;
    document.getElementById('eintro-btn').textContent=idx<queue.length-1?'Next':'Got it';
  }
  // Advance: the card just closed is now SEEN (so quitting mid-sequence re-shows the rest).
  function next(){
    if(!queue.length)return;
    markSeen(queue[idx].id);
    if(++idx<queue.length){ paint(); return; }
    document.getElementById('eintro').classList.remove('open');
    queue=[]; const cb=onDone; onDone=null; if(cb)cb();
  }
  function show(list,cb,isReplay){
    if(!list||!list.length){ if(cb)cb(); return; }
    queue=list.slice(); idx=0; onDone=cb||null; replaying=!!isReplay;
    paint(); document.getElementById('eintro').classList.add('open');
  }
  // Replay: every card for the current board, seen or not (no "New" bookkeeping changes).
  function replay(){ show(present(),null,true); }

  window.ElementIntro={fresh,show,next,replay,present,CATALOG,
    reset(){ localStorage.removeItem(SEEN_KEY); }};   // test/dev helper — not wired to any button
})();
