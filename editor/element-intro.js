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
  // A row of tiles with a small caption under it.
  const line=(tiles,cap)=>'<span style="display:flex;flex-direction:column;align-items:center">'+row(...tiles)+'<span class="ei-colcap">'+cap+'</span></span>';
  // Before ↓ after: two captioned rows stacked (side by side they overflow the card).
  const stack=(before,after)=>'<span style="display:inline-flex;flex-direction:column;align-items:center;gap:4px">'+before+'<span class="ei-arrow">↓</span>'+after+'</span>';
  // A window mouth on a tile edge: blue Exit on the bottom, orange Re-entry on the top.
  const mouth=exit=>'<span class="ei-mouth" style="background:'+(exit?'#2f6fe0':'#f07a1a')+';'+(exit?'bottom:-1px':'top:-1px')+'"></span>';
  // Two tiles with a barrier on the seam between them (yellow, or the black/yellow stripe).
  const barrier=(striped,a=1,b=3)=>'<span class="ei-row ei-seam">'+tile(gem(a))
    +'<span class="ei-bar'+(striped?' ei-bar-stripe':'')+'"></span>'+tile(gem(b))+'</span>';

  // ── the catalog — order = the order cards appear on a level ─────────────────
  // has(cd) is asked of every ACTIVE cell; goals = goal kinds that also count
  // (a clover goal introduces clover even before any is painted).
  const CATALOG=[
    {id:'piper', title:'Pipers Piping',                             // Day 11: gold clover in walled pipes
     text:'Gems never cross the walls, so they only swap up and down. But a match counts straight through the walls. Make one across the pipes with gold under any of its gems, and the gold spreads under all of them.',
     has:()=>levelPaint==='gold', goals:[],
     art:()=>{ const G='#d99a1c', wall='<span class="ei-bar ei-bar-stripe"></span>', r=()=>gem(1);
       const three=(a,b,c)=>'<span class="ei-row ei-seam">'+tile(r(),a)+wall+tile(r(),b)+wall+tile(r(),c)+'</span>';
       return stack(line([three(G)],'match across the walls'),line([three(G,G,G)],'the tune carries')); }},
    {id:'clover', title:'Clover',
     text:'Match a gem standing on clover and clover spreads under every gem in that match. Power-up blasts that touch clover plant their whole area.',
     has:cd=>cd.sub==='clover', goals:['plant'], dressed:()=>levelPaint==='gold',   // the pipes have their own card
     // Before ↓ after, stacked: a row of three RED gems (red reads on green; a green
     // gem vanished on clover) with clover under only the first — then all three
     // cells clover. Rows stack because two 3-tile rows side by side overflow the card.
     // On a rose level the ground is red, so the gems are blue instead.
     // On the French-flag level each tile takes its own stripe, under green gems.
     art:()=>{ const CL=i=>paintHex(Math.floor((i+.5)*C/3)), r=()=>gem(levelPaint==='rose'||levelPaint==='gold'?1:levelPaint==='tricolore'?2:0);
       return stack(line([tile(r(),CL(0)),tile(r()),tile(r())],paintWords('match on clover')),
                    line([tile('',CL(0)),tile('',CL(1)),tile('',CL(2))],paintWords('clover spreads'))); }},
    {id:'chain', title:'Chains',
     text:'A chained gem can’t move. Match it, or hit it with a power-up, to break a link. Heavier chains take more hits.',
     has:cd=>/^bind/.test(cd.obs||''),
     // Before ↓ after (Jed's layout): red gems in 1, 2 and 3 chains each take one hit —
     // the 1-chain breaks free and that red is gone (a new blue gem has fallen in), the
     // 2-chain drops to 1, the 3-chain drops to 2.
     art:()=>{ const ch=n=>tile(gem(0)+over(overlaySVG('bind'+n,T)));
       return stack(line([ch(1),ch(2),ch(3)],'each takes one hit'),
                    line([tile(gem(1)),ch(1),ch(2)],'one link breaks')); }},
    {id:'natron', title:'Natron',
     text:'Natron is a salt crust. A gem, Ankh or power-up under it is frozen in place, but a gem still matches through it. Matching the gem under it cracks one layer, and so does a power-up blast that covers it. Matches beside it do nothing.',
     has:cd=>/^natron/.test(cd.obs||''),
     // Before ↓ after, like Chains: a gem under a 1-layer crust, an Ankh and a Dragonfly under
     // 2-layer crusts (all three can sit under Natron). One hit each: the gem is free, the
     // other two are down to the half crust.
     art:()=>{ const nt=(inner,n)=>tile(inner+over(overlaySVG('natron'+n,T)));
       const A=obsSVG(OBS_BYID.key,Math.round(T*0.8)), P=puSVG('rocket_h',Math.round(T*0.8));
       return stack(line([nt(gem(0),1),nt(A,2),nt(P,2)],'match it or blast it'),
                    line([tile(gem(0)),nt(A,1),nt(P,1)],'one layer cracks')); }},
    {id:'cover', title:'Covers',
     text:'A cover holds the gem beneath it. Match right next to it, or hit it with a power-up, to tear it away. Darker covers take more hits.',
     has:cd=>/^leaf/.test(cd.obs||''),                              // internal id stays 'leaf' (saved levels)
     // Before ↓ after: red gems under 1, 2 and 3-hit covers (a gem sits under every cover,
     // peeking past the lighter ones, as on the board) each take one hit — the 1-hit cover
     // tears off and frees its red gem IN PLACE (a covered gem can't match, so it isn't
     // cleared), the 2-hit drops to 1, the 3-hit drops to 2.
     art:()=>{ const cv=n=>tile(gem(0)+over(overlaySVG('leaf'+n,T)));
       return stack(line([cv(1),cv(2),cv(3)],'match beside or blast'),
                    line([tile(gem(0)),cv(1),cv(2)],'one layer tears off')); }},
    {id:'egg', title:'Easter Eggs',
     text:'Easter eggs hide under covers. Tear the cover away and the egg is yours.',
     has:cd=>cd.item==='egg', goals:['egg'],
     // Before ↓ after, like Covers: a dyed egg (a BOARD look, not the golden goal icon)
     // peeking past a 1-hit cover and another under a 2-hit cover. After one hit each, the
     // first egg is free and collected (gold glow, like the Ankh card); the second is down to 1.
     art:()=>{ const E=look=>eggSVG(look,Math.round(T*0.8)), eg=(look,n)=>tile(E(look)+over(overlaySVG('leaf'+n,T)));
       const got=tile(E(EGG_BOARD_LOOKS[0])).replace('class="ei-tile"','class="ei-tile ei-got"');
       return stack(line([eg(EGG_BOARD_LOOKS[0],1),eg(EGG_BOARD_LOOKS[1],2)],'tear the cover'),
                    line([got,eg(EGG_BOARD_LOOKS[1],1)],'egg collected!')); }},
    {id:'swan', title:'Swans a-Swimming',                             // Day 7: Ankhs drawn as swans
     text:'The current carries every swan toward the pool in the middle. Clear the gems ahead of her and she swims forward. Clearing gems behind her does nothing. You can also swap her with the gem beside her, even into another lane.',
     has:cd=>levelKeys==='swans'&&cd.item==='key', goals:[],
     // Along the current, before ↓ after: three gems ahead of her clear, and she has swum past them.
     art:()=>{ const t=46, g=i=>tile(gemSVG(i,Math.round(t*0.8))), S=tile(swanSVG(Math.round(t*0.86)));
       return '<span class="ei-small">'+stack(line([S,g(2),g(2),g(2)],'clear the gems ahead'),
                    line([g(4),g(0),g(3),S],'she swims forward'))+'</span>'; }},
    {id:'lady', title:'Ladies Dancing',                               // Day 9: Ankhs drawn as ladies
     text:'The lanes run in opposite directions, side by side. A lady moves the way her lane flows when the gems ahead of her are cleared, and she leaves from a purple square with gold corners. Her own lane ends at the wall. The lane beside her does not.',
     has:cd=>levelKeys==='ladies'&&cd.item==='key', goals:[],
     // Two lanes side by side, one down and one up: swapped across, she is at the open end.
     art:()=>{ const t=44, g=i=>tile(gemSVG(i,Math.round(t*0.8))), L=tile(ladySVG(Math.round(t*0.88)));
       const lane=(a,b,cap)=>'<span style="display:inline-flex;flex-direction:column;align-items:center"><span class="ei-col">'+a+b+'</span><span class="ei-colcap">'+cap+'</span></span>';
       return row(lane(L,g(1),'flows ↓'),lane(g(2),g(0),'flows ↑'),arrow,lane(g(2),g(1),'flows ↓'),lane(L.replace('class="ei-tile"','class="ei-tile way-out" style="background:#4a1f63"').replace('</span>','<span class="way-out-mark"></span></span>'),g(0),'she leaves')); }},
    {id:'ankh', title:'Ankhs',
     text:'Ankhs fall with the gems but never match. Clear the gems beneath one, and when it reaches the bottom of the board it’s collected.',
     has:cd=>cd.item==='key', goals:['key'], dressed:()=>!!levelKeys,       // swans and ladies have their own cards
     // One board column, before → after: the Ankh up top with gems beneath it, then those gems
     // cleared and the Ankh at the bottom edge, glowing gold = collected. (The black board Ankh —
     // the gold goal icon vanishes on sand.)
     art:()=>{ const A=obsSVG(OBS_BYID.key,Math.round(44*0.8)), g=i=>gemSVG(i,Math.round(44*0.8));
       const col=(tiles,cap)=>'<span style="display:inline-flex;flex-direction:column;align-items:center">'
         +'<span class="ei-col">'+tiles.join('')+'</span><span class="ei-colcap">'+cap+'</span></span>';
       return row(col([tile(A),tile(g(1)),tile(g(3))],'match below'),arrow,
                  col([tile(g(0)),tile(g(2)),tile(A).replace('class="ei-tile"','class="ei-tile ei-got"')],'collected!')); }},
    {id:'crate', title:'Crates',
     text:'Crates are solid — no gem inside. Match right next to one, or hit it with a power-up, to crack it. Tougher crates take several hits.',
     has:cd=>/^crate/.test(cd.obs||''), goals:['crate'],
     // Before ↓ after, like Chains/Covers: 1, 2 and 3-hit crates each take one hit — the
     // 1-hit crate breaks and its cell opens (a gem flows in), the 2-hit drops to 1, the 3-hit to 2.
     art:()=>{ const cr=n=>tile(over(overlaySVG('crate'+n,T)));
       return stack(line([cr(1),cr(2),cr(3)],'match beside or blast'),
                    line([tile(gem(1)),cr(1),cr(2)],'one crack each')); }},
    {id:'ring', title:'Gold Rings',                                  // tires wearing Day 5's look
     text:'Gold rings fall with the gems but never match. Match next to one, or hit it with a power-up, to polish off some tarnish. A hit on a shining ring collects it.',
     has:cd=>levelTires==='rings'&&/^tire/.test(cd.item||''), goals:[],
     art:()=>{ const ri=n=>tile(ringSVG(n,Math.round(T*0.8)));
       return stack(line([ri(3),ri(2),ri(1)],'match beside or blast'),
                    line([ri(2),ri(1),tile(gem(1))],'one polish each')); }},
    {id:'goose', title:'Geese a-Laying',                             // Day 6: generators that lay eggs
     text:'Clear the space in front of a goose and she drops in a new gem. Keep clearing and she lays one golden egg. Match beside the egg, or blast it, until it cracks, then once more to collect it. A goose with her eyes shut has laid.',
     has:cd=>levelTires==='eggs'&&!!cd.gen&&/^tire/.test(cd.gen.emit), goals:[],
     art:()=>{ const z=Math.round(T*0.8), e=n=>tile(tireSVG(n,z)), G=laid=>tile(genHTML({emit:'tire2',every:9,limit:1,laid},'down',z));
       return stack(line([G(0),tile(gem(1)),tile(gem(4))],'keep clearing'),
                    line([G(1),e(3),e(2),e(1)],'one egg each')); }},
    {id:'drum', title:'Drummers Drumming',                          // tires wearing Day 12's look
     text:'Each hit is one beat, and two beats collect a drum. A gem cleared right beside a drum hits it, however it was cleared, and so does a power-up. One sweep hits every drum it touches, all at once.',
     has:cd=>levelTires==='drums'&&/^tire/.test(cd.item||''), goals:[],
     art:()=>{ const z=Math.round(T*0.86), d=n=>tile(drumSVG(n,z));
       return stack(line([d(2),d(2),d(2)],'one beat'),line([d(1),d(1),d(1)],'one more collects them')); }},
    {id:'lord', title:'Lords a-Leaping',                            // Day 10: Grasshoppers with crowns
     text:'A lord is a Grasshopper with a crown. Tap him twice and pick where he lands. Taking off, he hits the four spaces around him, and landing he hits one more. Every hit on a frozen lord cracks one layer of his salt.',
     has:cd=>levelHoppers==='lords'&&cd.pu==='helicopter', goals:[],
     art:()=>{ const P=puSVG('helicopter',Math.round(T*0.86)), fr=n=>tile(P+over(overlaySVG('natron'+n,T)));
       return stack(line([fr(2),tile(P),fr(2)],'he takes off'),line([fr(1),tile(''),fr(1)],'both beside him crack')); }},
    {id:'tire', title:'Tires',
     text:'Tires roll with the gems but never match. Match next to one, or hit it with a power-up, to knock off a layer. A Dragonfly stops at the first tire it meets.',
     has:cd=>/^tire/.test(cd.item||''), goals:['tire'], dressed:()=>!!levelTires,   // so do rings, goose eggs and drums
     // Before ↓ after, like Crates: 3, 2 and 1-layer tires each take one hit — the
     // 1-layer tire is knocked away (a gem flows in), the 3 drops to 2, the 2 drops to 1.
     art:()=>{ const ti=n=>tile(tireSVG(n,Math.round(T*0.8)));
       return stack(line([ti(3),ti(2),ti(1)],'match beside or blast'),
                    line([ti(2),ti(1),tile(gem(1))],'one layer off each')); }},
    {id:'window', title:'Windows',
     text:'A gem that falls into a blue window comes out of its orange partner — even across a gap in the board.',
     has:cd=>cd.source==='winExit'||cd.source==='winEntry',
     // Before → after, like the Ankh card: one board COLUMN with a gap in the board between
     // its two parts (windows join regions a gem could never fall between). Before: the purple
     // gem sits on the blue Exit at the bottom of the upper part. After: it has come out of
     // the orange Re-entry at the top of the lower part, landing on the blue gem below.
     art:()=>{ const t=44, g=i=>gemSVG(i,Math.round(t*0.8)), E=mouth(true), N=mouth(false);
       const gap='<span style="height:26px;border-left:2px dotted #6a4aaa"></span>';       // no cells here
       const col=(cells,cap)=>'<span style="display:inline-flex;flex-direction:column;align-items:center">'
         +'<span style="display:inline-flex;flex-direction:column;align-items:center;gap:3px">'
         +tile(cells[0])+tile(cells[1]+E)+gap+tile(cells[2]+N)+tile(cells[3])+'</span>'
         +'<span class="ei-colcap">'+cap+'</span></span>';
       return '<span class="ei-small">'+row(col(['',g(4),'',g(1)],'into blue'),arrow,
                  col(['','',g(4),g(1)],'out of orange'))+'</span>'; }},
    {id:'barrier', title:'Yellow Barriers',
     text:'Gems can’t swap or flow across a yellow barrier. Matches still count through it. Only a power-up blast that crosses it breaks it.',
     has:cd=>cd.wallE==='breakable'||cd.wallS==='breakable',
     // Before ↓ after: a horizontal Dragonfly beside a gem, a yellow barrier, another gem.
     // It fires along the row, the streak crosses the barrier and breaks it — after, the
     // row has refilled with new gems and no barrier is left. (Barrier on the seam = barrier().)
     art:()=>{ const pu=tile(puSVG('rocket_h',Math.round(T*0.8)));
       return stack(line(['<span class="ei-row">'+pu+barrier(false,0,3)+'</span>'],'a blast crosses it'),
                    line([tile(gem(4)),tile(gem(2)),tile(gem(0))],'barrier breaks')); }},
    {id:'stripe', title:'Striped Barriers',
     text:'Striped barriers never break. Gems can’t swap or flow across them, but power-up blasts pass right through.',
     has:cd=>cd.wallE==='unbreakable'||cd.wallS==='unbreakable',
     // Before ↓ after, the Yellow Barrier card's twin: the same Dragonfly row, but the streak
     // passes THROUGH the striped barrier — after, the row has refilled and the barrier is still there.
     art:()=>{ const pu=tile(puSVG('rocket_h',Math.round(T*0.8)));
       return stack(line(['<span class="ei-row">'+pu+barrier(true,0,3)+'</span>'],'a blast passes through'),
                    line(['<span class="ei-row">'+tile(gem(4))+barrier(true,2,0)+'</span>'],'barrier stays')); }},
    {id:'generator', title:'Generators',
     text:'A generator drops a fresh gem whenever the cell its arrow points at is empty. Every few drops it will give you whatever it is set to generate — could be a power-up or an obstacle. It never goes away.',
     has:cd=>!!cd.gen&&!(levelTires==='eggs'&&/^tire/.test(cd.gen.emit)),   // a goose has her own card
     // Three generators side by side, each set to a DIFFERENT power-up (Jed: every one but the
     // Grasshopper), each with its own power-up just dropped into the cell below it. Its ≤N
     // badge is what the board shows.
     art:()=>{ const t=44, z=Math.round(t*0.8);
       const col=emit=>'<span style="display:inline-flex;flex-direction:column;align-items:center">'
         +'<span style="display:inline-flex;flex-direction:column;gap:3px">'
         +tile(genHTML({emit,every:5},'down',z))+tile(puSVG(emit,z))+'</span>'
         +'<span class="ei-colcap">'+GEN_NAMES[emit].replace(/ [↔↕]$/,'')+'</span></span>';
       return '<span class="ei-small">'+row(col('rocket_h'),col('bomb'),col('rainbow'))+'</span>'; }},
    {id:'fog', title:'Desert Fog',
     // Jed's locked rule (2026-11-24): ONE lift freezes ALL fog — only a move that lifts no
     // fog at all lets the fog creep ONE cell in total (Jed 2026-12-06: not one per patch).
     text:'Fog is solid. Match beside it or blast it and it lifts. But after any move that lifts no fog at all, the fog creeps into one more cell.',
     has:cd=>cd.obs==='fog', goals:['fog'],
     // Before ↓ after: fog beside two gems; a move that lifts no fog → it has crept onto the
     // middle gem.
     // Fog is drawn as one CLOUD (as on the board): after the creep, the two fog cells are one
     // cloud spanning both tiles and the gap between them.
     art:()=>{ const F=()=>tile(over(overlaySVG('fog',T)));
       const cloud2='<span style="position:relative;display:inline-block;width:'+(2*T+6)+'px;height:'+T+'px;box-sizing:border-box;'
         +'border-radius:24px;background:#cdbf9f;border:2px solid #4e3f28;box-shadow:inset 0 -5px 0 rgba(78,63,40,.18)">'
         +'<span style="position:absolute;left:12%;top:12%;width:40%;height:6px;border-radius:9px;background:#f3ead4;opacity:.85"></span>'
         +'<span style="position:absolute;left:14%;top:44%;width:34%;height:30%;border-top:4px solid #7a6848;border-radius:50%;opacity:.75"></span>'
         +'<span style="position:absolute;left:54%;top:56%;width:32%;height:26%;border-top:4px solid #7a6848;border-radius:50%;opacity:.6"></span></span>';
       return stack(line([F(),tile(gem(1)),tile(gem(3))],'a move that lifts no fog'),
                    line([cloud2,tile(gem(3))],'fog creeps')); }},
    {id:'honey', title:'Honey',
     // Honey plays by Desert Fog's creep rule (CREEPERS in index.html), on its own patches.
     text:'Honey is solid. Match beside it or blast it and it lifts. But after any move that lifts no honey at all, the honey oozes into one more cell.',
     has:cd=>cd.obs==='honey', goals:['honey'],
     // Before ↓ after, the Fog card's twin: honey beside two gems; a move that lifts no honey
     // → it has oozed onto the middle gem.
     // Honey is drawn as a POOL (as on the board): after the ooze, the two honey cells are one
     // amber pool spanning both tiles and the gap between them.
     art:()=>{ const H=()=>tile(over(overlaySVG('honey',T)));
       const pool2='<span style="position:relative;display:inline-block;width:'+(2*T+6)+'px;height:'+T+'px;box-sizing:border-box;'
         +'border-radius:16px;background:#e09a1c;border:2px solid #4a2806;box-shadow:inset 0 -5px 0 rgba(120,60,0,.25)">'
         +'<span style="position:absolute;left:12%;top:12%;width:40%;height:6px;border-radius:9px;background:#fff2c4;opacity:.85"></span>'
         +'<span style="position:absolute;left:70%;top:52%;width:7px;height:7px;border-radius:50%;background:#fff2c4;opacity:.7"></span></span>';
       return stack(line([H(),tile(gem(1)),tile(gem(3))],'a move that lifts no honey'),
                    line([pool2,tile(gem(3))],'honey oozes')); }},
    {id:'cow', title:'Maids a-Milking',                               // Day 8: Zeers drawn as cows
     text:'The first match or blast that touches a sleeping cow only wakes her. After that, every matched gem beside her gives a pail of milk. A blast crossing her stall gives more, and it reaches every cow in its path.',
     has:cd=>levelZeers==='cows'&&cd.obs==='zeer', goals:[],
     art:()=>{ const Z=(doors,jars,cap)=>'<span style="display:inline-flex;flex-direction:column;align-items:center">'
         +'<span class="ei-zeer">'+cowSVG({doors,jars},76)+'</span><span class="ei-colcap">'+cap+'</span></span>';
       return row(Z('shut',4,'match beside'),arrow,Z('open',4,'she wakes'),arrow,Z('open',2,'milk her')); }},
    {id:'zeer', title:'Shedeh Zeer',
     // Copy matches the in-game Shedeh goal help: jars go per matched gem touching the Zeer
     // (and per Zeer cell a power-up hits), and an empty Zeer opens its space to the flow.
     text:'A clay cooler with 8 jars of Shedeh. The first match beside it opens the doors. After that, every matched gem touching it, or power-up hit, takes out a jar. Empty it and gems flow into its space.',
     has:cd=>cd.obs==='zeer', goals:['shedeh'], dressed:()=>!!levelZeers,       // and cows
     // Three frames, like the Generators card: doors shut (8 jars) → the first match opens
     // them → later matches have taken jars out (5 left). Same zeerSVG the board draws.
     art:()=>{ const Z=(doors,jars,cap)=>'<span style="display:inline-flex;flex-direction:column;align-items:center">'
         +'<span class="ei-zeer">'+zeerSVG({doors,jars},76)+'</span><span class="ei-colcap">'+cap+'</span></span>';
       return row(Z('shut',8,'match beside'),arrow,Z('open',8,'doors open'),arrow,Z('open',5,'jars come out')); }},
  ];

  // ── seen set (this device) ──────────────────────────────────────────────────
  function seen(){ try{ return new Set(JSON.parse(localStorage.getItem(SEEN_KEY)||'[]')); }catch(e){ return new Set(); } }
  function markSeen(id){ const s=seen(); s.add(id); try{ localStorage.setItem(SEEN_KEY,JSON.stringify([...s])); }catch(e){} }

  // Every catalog element on the CURRENT board (whole board — a flyover's later
  // stages included, since its opening pan shows the player all of it) or named by a goal.
  function present(){
    const goalKinds=new Set((typeof playerGoals!=='undefined'&&playerGoals||[]).map(g=>g.kind)); // bare name: a classic-script let isn't on window
    return CATALOG.filter(el=>{
      // DRESSED UP (2026-12-23): on a level that draws this element as something else, its ordinary card stays
      // away. Asked first, because the goal alone used to bring it back: Day 7 showed Swans, then Ankhs.
      if(el.dressed&&el.dressed())return false;
      if(el.goals&&el.goals.some(k=>goalKinds.has(k)))return true;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; if(cd&&cd.active&&el.has(cd))return true; }
      return false;
    });
  }
  // The elements on this level the player has NOT met yet.
  // The level's own tip, if it has one, always comes last: the card nearest the first move.
  function fresh(){ const s=seen(); return present().filter(el=>!s.has(el.id)).concat(tipCard()); }
  // The level's "tip" as a card. Never marked seen: it shows on every play of that level.
  function tipCard(){
    if(typeof levelTip==='undefined'||!levelTip)return [];
    const pic=CATALOG.find(el=>el.id===levelTip.element);
    return [{id:null,tip:true,title:levelTip.title,text:levelTip.text,art:()=>!pic?'':!levelTip.word?pic.art()
      // the tip may rename the element ("word":"snow" for Desert Fog): captions under the picture follow
      :pic.art().replace(/(ei-colcap">)([^<]*)/g,(m,tag,cap)=>tag+cap.replace(new RegExp('\\b'+levelTip.element+'\\b','g'),()=>levelTip.word))}];
  }

  // ── the card sequence ───────────────────────────────────────────────────────
  let queue=[],idx=0,onDone=null,replaying=false; // replaying = opened from the HUD button, not a first meeting
  function paint(){
    const el=queue[idx];
    document.getElementById('eintro-cap').textContent=(el.tip?'Tip':replaying?'On this board':'New element')+(queue.length>1?' · '+(idx+1)+' of '+queue.length:'');
    document.getElementById('eintro-title').textContent=paintWords(el.title);   // a rose level calls its clover roses
    document.getElementById('eintro-art').innerHTML=el.art();
    document.getElementById('eintro-text').textContent=paintWords(el.text);
    document.getElementById('eintro-btn').textContent=idx<queue.length-1?'Next':'Got it';
  }
  // Advance: the card just closed is now SEEN (so quitting mid-sequence re-shows the rest).
  function next(){
    if(!queue.length)return;
    if(!queue[idx].tip)markSeen(queue[idx].id);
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
  function replay(){ show(tipCard().concat(present()),null,true); }   // the tip leads when asked for

  window.ElementIntro={fresh,show,next,replay,present,CATALOG,
    reset(){ localStorage.removeItem(SEEN_KEY); }};   // test/dev helper — not wired to any button
})();
