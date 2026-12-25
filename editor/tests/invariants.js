/* ══════════════════════════════════════════════════════════════════════════
   AkashicSwaps ENGINE INVARIANTS — headless regression suite.

   WHY: fixes kept introducing regressions because each was verified in isolation,
   not against the whole behavior surface. This re-checks every established rule on
   every change. Run it BEFORE committing any engine change.

   HOW (in the editor page console, or via the browser tool):
     fetch('/editor/tests/invariants.js').then(r=>r.text()).then(eval)
       .then(()=>runInvariants()).then(r=>console.log(JSON.stringify(r,null,1)));

   Returns {pass, fail, total, failures[]}. Green = fail:0.
   Add a test the moment a new rule is discovered — that's how it grows teeth.
   ══════════════════════════════════════════════════════════════════════════ */
window.runInvariants = async function(){
  // Stop the stall watchdog for the duration of the suite: its setInterval calls
  // render() on a 1s timer, which races the flow-preview DOM-timing tests and
  // makes them flaky (they assert on hint layering that a stray render() disturbs).
  // Play-only vs editor-only never collide in real use — only here. Restored below.
  try{ if(window.__stallInterval){ clearInterval(window.__stallInterval); window.__stallInterval=null; } }catch(e){}
  // THE SUITE RUNS SILENT (Jed 2026-12-04, mid-movie: chimes and thuds from a test run
  // aren't something to listen to). Mute in memory only — never touches the saved
  // mute setting — and restore whatever it was in the finally below.
  const _wasMuted=window.SFX?SFX.muted:false; if(window.SFX)SFX.muted=true;
  const results=[]; let pass=0, fail=0;
  const ok=(name,cond,detail)=>{ const p=!!cond; results.push({name,pass:p,detail}); p?pass++:fail++; };
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const _raf=window.requestAnimationFrame; window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),4);
  const errs=[]; const onerr=e=>errs.push(e.message||String(e)); window.addEventListener('error',onerr);
  // blank NxM canvas on a loaded level: all active, plain gems, nothing else
  const wipe=(gem)=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
    cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;cd.gem=(gem==null?GEM_POOL[0]:gem); } };
  const fireDet=async(pu,r,c,extra)=>{ const ph=new Set(),q=[Object.assign({pu,r,c},extra||{})]; await new Promise(res=>processDetonations(q,ph,()=>res())); await wait(80); return ph; };

  try {
    // ═══ 1. EVERY LEVEL LOADS CLEAN ═══════════════════════════════════════════
    const MAXL=(typeof MAX_BUILT_LEVEL!=='undefined')?MAX_BUILT_LEVEL:25;
    const held=(typeof HELD_LEVELS!=='undefined')?HELD_LEVELS:new Set();
    for(let L=1;L<=MAXL;L++){
      if(held.has(L))continue;
      await startPlayerLevel(L,false); await wait(45); if(window.flyover){flyStop=0;flyLock=false;}
      ok(`L${L} · 0 initial matches`, find3().length===0 && find2x2().length===0, find3().length);
      let crateGems=0,gemInHole=0,puCloverStuck=0;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
        if(cd.active&&cd.obs&&/crate/.test(cd.obs)&&cd.gem!==null)crateGems++;
        if(!cd.active&&cd.gem!==null)gemInHole++;
        if(cd.puClover)puCloverStuck++; }
      ok(`L${L} · 0 crate cells hold gems`, crateGems===0, crateGems);
      ok(`L${L} · 0 gems in inactive cells`, gemInHole===0, gemInHole);
      ok(`L${L} · no stray clover-charge at rest`, puCloverStuck===0, puCloverStuck);
      if(!flyover) ok(`L${L} · opening board has a move`, hasValidMove(), 'deadlock');
    }

    // ═══ 2. GRAVITY / FILL INVARIANTS ═════════════════════════════════════════
    // 2a. crates block gravity: no gem ever falls/spawns into a crate (L22/L23 stress)
    for(const L of [22,23]){
      await startPlayerLevel(L,false); await wait(45); if(window.flyover){flyStop=0;flyLock=false;}
      const crates=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].obs&&/crate/.test(board[r][c].obs))crates.push([r,c]);
      for(let i=0;i<12;i++){ for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].active&&board[r][c].gem!==null&&!board[r][c].item&&Math.random()<0.5)board[r][c].gem=null; gravityWithMap(); }
      ok(`L${L} · crates never receive a gem (30-pass stress)`, crates.every(([r,c])=>board[r][c].gem===null), 'a crate got a gem');
    }
    // 2b. L25 canal: startEmpty cells never SPAWN (fill only via inflow)
    await startPlayerLevel(25,false); await wait(45);
    const emptyStart=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].active&&board[r][c].gem===null&&!board[r][c].obs&&!board[r][c].item)emptyStart.push([r,c]);
    for(let r=0;r<4;r++)for(let c=0;c<4;c++) if(board[r][c].active&&board[r][c].gem!==null&&!board[r][c].obs)board[r][c].gem=null;
    gravityWithMap();
    ok('L25 · startEmpty cells do not spawn (no fill from below)', emptyStart.every(([r,c])=>board[r][c].gem===null), 'a sealed cell spawned');
    // 2c. L2 interior holes: gravity never routes a gem INTO / spawns FROM a hole
    await startPlayerLevel(2,false); await wait(45);
    const holes=new Set(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(!board[r][c].active)holes.add(r+','+c);
    let holeGem=0, flyFromHole=0;
    for(let i=0;i<12;i++){ for(let r=0;r<4;r++){ if(board[r][3].active)board[r][3].gem=null; if(board[r][4].active)board[r][4].gem=null; }
      const mv=gravityWithMap();
      for(const k of holes){const[r,c]=k.split(',').map(Number); if(board[r][c].gem!==null)holeGem++;}
      for(const m of mv){ if(!m.fadeIn && m.path && m.path.length && holes.has(m.path[0].r+','+m.path[0].c))flyFromHole++; } }
    ok('L2 · no gem ever sits in an inactive hole', holeGem===0, holeGem);
    ok('L2 · no gem flies/spawns FROM a hole', flyFromHole===0, flyFromHole);

    // 2d. GENERATORS (Jed 2026-09-29/30, Township 26-50): a permanent fixture that drops
    // into the cell its flow arrow points at EVERY time that cell is cleared — gems, plus
    // one special per cycle on a random drop from the 2nd to the Nth (N = a ceiling).
    // Pinned: the cycle bounds, "nothing ever enters it", "nothing ever breaks it",
    // "it never swaps", and the save round-trip.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const GR=2,GC=3, TR=3, TC=3;                         // generator flows DOWN into (3,3)
      const gcd=board[GR][GC]; gcd.gem=null;gcd.pu=null;gcd.obs=null;gcd.item=null;
      const clearDrops=(n)=>{ const d=[];
        for(let i=0;i<n;i++){ board[TR][TC].gem=null; board[TR][TC].pu=null; gravityWithMap();
          d.push(board[TR][TC].pu?board[TR][TC].pu:(board[TR][TC].gem!==null?'gem':'EMPTY')); }
        return d; };
      // cycle lengths = drops from one special to the next, inclusive of the special
      const cycles=(d)=>{ const out=[]; let run=0; for(const x of d){ run++; if(x!=='gem'){out.push(run);run=0;} } return out; };
      gcd.gen={emit:'bomb',every:5,n:0,k:0}; flow[GR][GC]='down';
      const d5=clearDrops(60), c5=cycles(d5);
      ok('generator · refills its target every time it is cleared (60 clears, never left empty)', !d5.includes('EMPTY'), d5.indexOf('EMPTY'));
      ok('generator · N=5 is a CEILING: every special lands on drop 2..5 of its cycle',
         c5.length>=12&&c5.every(n=>n>=2&&n<=5), c5);
      ok('generator · the special really varies within the range (not a fixed rhythm)', new Set(c5).size>=2, [...new Set(c5)]);
      ok('generator · only its chosen special is emitted', d5.every(x=>x==='gem'||x==='bomb'), [...new Set(d5)]);
      gcd.gen={emit:'bomb',every:2,n:0,k:0};
      const c2=cycles(clearDrops(20));
      ok('generator · N=2 is exact: a special on every 2nd drop', c2.length===10&&c2.every(n=>n===2), c2);
      // nothing ever falls INTO it, whatever gravity does around it
      let intoGen=0;
      for(let i=0;i<12;i++){
        for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].active&&!board[r][c].gen&&Math.random()<0.5){board[r][c].gem=null;board[r][c].pu=null;}
        gravityWithMap(); if(board[GR][GC].gem!==null||board[GR][GC].pu)intoGen++;
      }
      ok('generator · no gem or power-up ever enters the generator cell (12-pass stress)', intoGen===0, intoGen);
      // permanent: a blast over it (Scarab 3×3 centred beside it) leaves it untouched
      const ph=new Set(); for(const [r,c] of scarabCells(GR,GC+1)) clearCellD(r,c,ph,[]);
      ok('generator · a blast passes over it — still there, same settings',
         !!board[GR][GC].gen&&board[GR][GC].gen.emit==='bomb'&&board[GR][GC].gen.every===2, board[GR][GC].gen);
      // it is not a piece: no move ever swaps it
      const hm=enumerateHintMoves();
      ok('generator · never offered as a swap', hm.every(m=>m.swap.every(([r,c])=>!(r===GR&&c===GC))), hm.length);
      // saves as 'G' + its settings, loads back with the counter reset to 0
      board[GR][GC].gen.every=3; board[GR][GC].gen.n=7; board[GR][GC].gen.k=2;   // runtime state that must NOT be saved
      const ser=serializeLevel();
      const pr=(ser.props&&ser.props.contents||{})['R'+GR+'C'+GC];
      ok('generator · serializes as G with its settings in props',
         ser.layers.contents[GR][GC]==='G'&&pr&&pr.gen&&pr.gen.emit==='bomb'&&pr.gen.every===3&&pr.gen.n===undefined&&pr.gen.k===undefined, {ch:ser.layers.contents[GR][GC],pr});
      loadLevelData(JSON.parse(JSON.stringify(ser)),1);
      const lg=board[GR][GC].gen;
      ok('generator · loads back with the same settings and a fresh cycle', !!lg&&lg.emit==='bomb'&&lg.every===3&&lg.n===0&&lg.k===0, lg);
      ok('generator · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
    }
    await startPlayerLevel(1,false); await wait(45);       // leave a real level on the board

    // 2e. WINDOWS (Jed 2026-10-07): paired mouths, always 1:1. A piece resting in the BLUE
    // Exit leaves through it and comes out of the ORANGE Re-entry; an Exit's flow points
    // into a hole/off-grid and a Re-entry's upstream is a hole/off-grid. Pinned: the jump
    // (colour kept, path carries a jump), "a Re-entry fills ONLY through its window",
    // keys ride through instead of being collected, the placement rule, save round-trip.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      // carve a hole column at C=3: left side (cols 0-2) is fed by painted inlets on its
      // top row; the right side's col 5 gets gems ONLY through window 1.
      const HC=3, ER=R-1, EC=1, NR=0, NC=5;
      for(let r=0;r<R;r++){ board[r][HC].active=false; board[r][HC].gem=null; board[r][HC].pu=null; board[r][HC].item=null; }
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ flow[r][c]='down'; const cd=board[r][c]; cd.obs=null; cd.item=null; cd.pu=null; cd.source=null; cd.win=null; cd.startEmpty=false; cd.gen=null; }
      for(let c=0;c<HC;c++) board[0][c].source='inlet';
      board[ER][EC].source='winExit'; board[ER][EC].win=1;
      board[NR][NC].source='winEntry'; board[NR][NC].win=1;
      ok('window · placement rule: bottom-row Exit / top-row Re-entry are open', winMouthOpen(ER,EC,'winExit')&&winMouthOpen(NR,NC,'winEntry'));
      ok('window · placement rule: an interior cell is NOT a legal Exit', !winMouthOpen(2,EC,'winExit'));
      ok('window · a complete, well-placed pair has no problems', windowProblems().length===0, windowProblems());
      // 1. the jump: a gem resting in the Exit comes out of the Re-entry, same colour
      for(let r=0;r<R;r++) board[r][NC].gem=null;
      board[ER][EC].gem=2;
      const mv=gravityWithMap();
      const jm=mv.find(m=>m.fr===ER&&m.fc===EC);
      ok('window · the Exit gem leaves through the window (path carries a jump)', !!jm&&jm.path.some(p=>p.jump), jm&&jm.path);
      ok('window · it keeps its colour on the far side', !!jm&&jm.gem===2, jm&&jm.gem);
      // 2. drain the right column repeatedly: every gem landing in col 5 came THROUGH the window
      let notViaWindow=0, refills=0;
      for(let i=0;i<10;i++){
        for(let r=0;r<R;r++) board[r][NC].gem=null;
        for(let k=0;k<40;k++){ const ms=gravityWithMap(); if(!ms.length)break;
          ms.forEach(m=>{ if(m.tc===NC&&m.tr>=0){ if(!m.path.some(p=>p.jump)&&!(m.fc===NC)) notViaWindow++; } }); }
        if(board[R-1][NC].gem!==null) refills++;
      }
      ok('window · the Re-entry column refills through the window (10 drains)', refills===10, refills);
      ok('window · nothing reaches it any other way (no spawn, no slip)', notViaWindow===0, notViaWindow);
      // 3. a Re-entry is never filled diagonally: Exit plugged (chained), neighbours resting
      for(let r=0;r<R;r++) board[r][NC].gem=null;
      board[ER][EC].gem=1; board[ER][EC].obs='bind1';              // the Exit's gem is chained in place
      for(const c of [4,6]) for(let r=0;r<R;r++) board[r][c].gem=0;
      for(let k=0;k<20;k++) gravityWithMap();
      ok('window · a Re-entry with a plugged Exit stays EMPTY (never slip-fed)', board[NR][NC].gem===null, board[NR][NC].gem);
      // 3b. ...but the column BELOW it doesn't wait on a window that can't send anything
      // (Jed 2026-11-07, Akashic Window L17: Exit under a crate → the Re-entry column sat
      // empty above one gem). It slip-fills from its neighbours; the mouth alone waits.
      board[ER][EC].obs='crate'; board[ER][EC].gem=null;           // the Exit is boxed in by a crate
      for(let r=0;r<R-1;r++) board[r][NC].gem=null;                // one gem left at the bottom
      board[R-1][NC].gem=3;
      // the neighbours stay topped up (in L17 they have their own window; this test board gives them no feed)
      for(let k=0;k<20;k++){ for(const c of [4,6]) for(let r=0;r<R;r++) if(board[r][c].gem===null) board[r][c].gem=0; gravityWithMap(); }
      let colFull=true; for(let r=1;r<R;r++) if(board[r][NC].gem===null) colFull=false;
      ok('window · a crated Exit: the Re-entry column slip-fills below the mouth', colFull&&board[NR][NC].gem===null, board.map(row=>row[NC].gem));
      board[ER][EC].obs=null; board[ER][EC].gem=1;
      for(let k=0;k<20;k++) gravityWithMap();
      ok('window · crate gone: the window delivers into the mouth again', board[NR][NC].gem!==null, board[NR][NC].gem);
      // 3c. a crate ON the Re-entry itself (L17's R0C4/R0C6): the Exit is live, but nothing
      // can come out of a boxed mouth — the cells under it slip-fill from the side. A crate
      // holds no gem, so the walk used to read the crated mouth as "empty, window coming".
      board[NR][NC].obs='crate'; board[NR][NC].gem=null;
      for(let r=1;r<R;r++) board[r][NC].gem=null;
      for(let k=0;k<20;k++){ for(const c of [4,6]) for(let r=0;r<R;r++) if(board[r][c].gem===null) board[r][c].gem=0; gravityWithMap(); }
      let underFull=true; for(let r=1;r<R;r++) if(board[r][NC].gem===null) underFull=false;
      ok('window · a crate ON the Re-entry: the column under it slip-fills', underFull, board.map(row=>row[NC].gem));
      board[NR][NC].obs=null;
      board[ER][EC].obs=null;
      // 4. keys ride through a paired Exit instead of being collected there
      for(let r=0;r<R;r++) board[r][NC].gem=null;
      board[ER][EC].gem=null; board[ER][EC].item='key';
      playerGoals=[{kind:'key',need:1,have:0,name:'key'}];
      const got0=collectExitedKeys();
      ok('window · a key in a paired Exit is NOT collected there', got0===0&&board[ER][EC].item==='key', got0);
      gravityWithMap();
      const keyAt=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].item==='key') keyAt.push([r,c]);
      ok('window · the key rides through to the far side', keyAt.length===1&&keyAt[0][1]===NC, keyAt);
      for(let k=0;k<20;k++){ gravityWithMap(); collectExitedKeys(); }
      ok('window · and is collected at the far side\'s dead end', playerGoals[0].have===1, playerGoals[0].have);
      // 5. problems an architect must fix before saving
      board[NR][NC].source=null; board[NR][NC].win=null;
      ok('window · an Exit with no Re-entry is reported', windowProblems().some(t=>/no Re-entry/.test(t)), windowProblems());
      board[NR][NC].source='winEntry'; board[NR][NC].win=1;
      flow[ER][EC]='up';
      ok('window · an Exit that flows into an active cell is reported', windowProblems().some(t=>/flows into an active cell/.test(t)), windowProblems());
      flow[ER][EC]='down';
      // 6. save round-trip: E / R in the Source layer, the pair number in props.source
      const ser=serializeLevel();
      ok('window · serializes as E + R with the pair in props.source',
         ser.layers.source[ER][EC]==='E'&&ser.layers.source[NR][NC]==='R'&&ser.props.source&&ser.props.source['R'+ER+'C'+EC].pair===1&&ser.props.source['R'+NR+'C'+NC].pair===1,
         {src:ser.layers.source, ps:ser.props.source});
      loadLevelData(JSON.parse(JSON.stringify(ser)),1);
      ok('window · loads back as the same pair', board[ER][EC].source==='winExit'&&board[ER][EC].win===1&&board[NR][NC].source==='winEntry'&&board[NR][NC].win===1);
      ok('window · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
    }
    await startPlayerLevel(1,false); await wait(45);
    ok('window · a level with no windows saves no props.source (old files unchanged)', !('source' in (serializeLevel().props||{})));
    // a window whose Exit and Re-entry share a COLUMN must still jump — the path
    // compressor used to merge exit→off-grid→entry into one straight flight up the board
    playing=false;
    {
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ flow[r][c]='down'; const cd=board[r][c]; cd.obs=null; cd.item=null; cd.pu=null; cd.source=null; cd.win=null; cd.startEmpty=false; }
      board[R-1][2].source='winExit'; board[R-1][2].win=4; board[0][2].source='winEntry'; board[0][2].win=4;
      for(let r=0;r<R;r++) board[r][2].gem=null;
      board[R-1][2].gem=3;
      const ms=gravityWithMap(), w=ms.find(m=>m.fr===R-1&&m.fc===2);
      ok('window · same-column pair still JUMPS (never a straight flight back up)', !!w&&w.path.some(p=>p.jump), w&&w.path);
    }
    // L41 (Jed 2026-10-07): "gems above the exit fall even though the gem directly above
    // the exit point hasn't started moving". Every gem LEAVING a cell must launch no later
    // than the gem LANDING in that cell — through a window too. Left half drains through
    // 5 bottom-row Exits into the right half's top-row Re-entries; clear right-hand cells.
    {
      const HC=5;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=(c!==HC); cd.source=null; cd.win=null; cd.gem=cd.active?randGem():null; flow[r][c]='down'; }
      const LW=Math.min(HC,C-HC-1);
      for(let i=0;i<LW;i++){ board[R-1][i].source='winExit'; board[R-1][i].win=i+1; board[0][HC+1+i].source='winEntry'; board[0][HC+1+i].win=i+1; }
      let bad=[];
      for(let trial=0;trial<8;trial++){
        for(let r=0;r<R;r++)for(let c=HC+1;c<C;c++) if(Math.random()<0.4) board[r][c].gem=null;
        const plan=fallFlightPlan(gravityWithMap());
        const leave=new Map(); plan.forEach(p=>{ const m=p.move; if(!m.isNew&&(m.fr!==m.tr||m.fc!==m.tc)) leave.set(m.fr+','+m.fc,p); });
        plan.forEach(p=>{ const L=leave.get(p.move.tr+','+p.move.tc); if(L&&L!==p&&L.delay>p.delay) bad.push(`${L.move.fr},${L.move.fc} leaves at ${L.delay|0}ms but ${p.move.fr},${p.move.fc} lands there at ${p.delay|0}ms`); });
        for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].active&&board[r][c].gem===null&&!board[r][c].item) board[r][c].gem=randGem();
      }
      ok('window · no gem launches into a cell before its occupant leaves (through windows too)', bad.length===0, bad.slice(0,3));
    }

    // BOTH MOUTHS IN ONE CELL (Jed 2026-12-05, Township L58): a cell with a hole above AND
    // below is Re-entry 1 (gems arrive from Exit 1) and Exit 2 (they leave for Re-entry 2).
    // Column 2: holes at rows 1 and 3; Exit 1 = R0, both = R2, Re-entry 2 = R4 (Level 1 is 6 rows).
    await startPlayerLevel(1,false); await wait(45);
    playing=false;
    {
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.source=null; cd.win=null; cd.winIn=null; cd.startEmpty=false; cd.gen=null; cd.wallE=null; cd.wallS=null; cd.gem=randGem(); flow[r][c]='down'; }
      board[1][2].active=false; board[1][2].gem=null; board[3][2].active=false; board[3][2].gem=null;
      board[0][2].source='winExit'; board[0][2].win=1;
      board[2][2].source='winExit'; board[2][2].win=2; board[2][2].winIn=1;   // the both-mouths cell
      board[4][2].source='winEntry'; board[4][2].win=2;
      const wp=windowPairs(), p1=wp.get(1), p2=wp.get(2);
      ok('window · both-mouths cell is Re-entry 1 AND Exit 2', p1&&p2&&p1.exit+''==='0,2'&&p1.entry+''==='2,2'&&p2.exit+''==='2,2'&&p2.entry+''==='4,2', {p1,p2});
      ok('window · both-mouths board has no save problems', windowProblems().length===0, windowProblems());
      const ser=serializeLevel();
      ok('window · both-mouths cell serializes as W with both pair numbers', ser.layers.source[2][2]==='W'&&ser.props.source['R2C2'].pair===2&&ser.props.source['R2C2'].entry===1, ser.props.source);
      loadLevelData(JSON.parse(JSON.stringify(ser)),1);
      ok('window · both-mouths cell loads back with both mouths', board[2][2].source==='winExit'&&board[2][2].win===2&&board[2][2].winIn===1);
      ok('window · both-mouths serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
      // a gem resting in Exit 1 rides through BOTH windows to the bottom of column 2
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].active) board[r][c].gem=randGem();
      for(let r=2;r<R;r++) if(board[r][2].active) board[r][2].gem=null;   // the both cell and everything below it empty
      board[0][2].gem=3;                                                   // a gem resting in Exit 1 (top row)
      const ms=gravityWithMap(), m=ms.find(x=>x.fr===0&&x.fc===2);
      const jumps=m?m.path.filter(q=>q.jump).length:0;
      ok('window · a gem passes THROUGH a both-mouths cell (two window jumps)', !!m&&jumps===2&&m.tr===R-1&&m.tc===2, m&&{to:[m.tr,m.tc],jumps});
    }

    // SIDE-FLOWING UPSTREAM SLIPS (Jed 2026-11-14, Akashic Portrait Window L26): a column
    // whose top cell has NO feeder — the cell above it flows SIDEWAYS — must slip-fill from
    // the diagonals, not sit empty waiting on a gem that never comes. Board: row 0 runs
    // right along cols 0–2 and turns down at col 3; column 2 below row 0 flows down but
    // nothing points into R1C2. Empty that column; one gravity fixpoint must fill it.
    await startPlayerLevel(1,false); await wait(45);
    {
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.source=null; cd.win=null; cd.startEmpty=false; cd.gen=null; cd.wallE=null; cd.wallS=null; cd.gem=randGem(); flow[r][c]='down'; }
      flow[0][0]='right'; flow[0][1]='right'; flow[0][2]='right';      // the top run turns down at col 3
      for(let r=1;r<R;r++) board[r][2].gem=null;                      // the unfed column, emptied
      for(let i=0;i<60;i++){ if(!gravityWithMap().length) break; }
      const stillEmpty=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===null&&!board[r][c].pu) stillEmpty.push('R'+r+'C'+c);
      ok('gravity · a column under a side-flowing cell slip-fills (no feeder ≠ wait forever)', stillEmpty.length===0, stillEmpty.slice(0,6));
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) flow[r][c]='down';      // leave plain flow for the tests below
    }

    // FLOW NEVER CREATES EMPTY CELLS — EVERY LEVEL (Jed 2026-11-14, CELL-ENGINE.md I11).
    // Slip-fill is the guard. Leaves, eggs, crates and breakable barriers can hold a cell
    // empty only until they're cleared, so the test clears them first. Holes, flow
    // arrows, windows, sources, generators and unbreakable barriers stay, because those
    // are the level's plumbing. Then every cell is emptied and gravity (spawns included)
    // runs until nothing moves. Any cell still empty is one the flow can never refill.
    {
      // Strip one loaded level down to its plumbing, drain it, refill it; return the empty cells.
      const drainAndRefill=()=>{
        playing=false;
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
          cd.obs=null; cd.item=null; cd.pu=null; cd.puClover=false;      // everything clearable goes
          if(cd.wallE==='breakable') cd.wallE=null;                       // breakable barriers break
          if(cd.wallS==='breakable') cd.wallS=null;
          cd.gem=null; }                                                  // the whole board drains
        for(let i=0;i<500;i++){ if(!gravityWithMap().length) break; }    // refill to a fixpoint
        // VAULTS stay empty by design (Jed 2026-11-14): a compartment walled off by
        // UNBREAKABLE barriers takes no slip in. Compartments = active cells flood-filled
        // without crossing an unbreakable seam. A vault is one that touches an unbreakable
        // seam and holds no spring of its own (open sky, a painted Inlet, a generator, a
        // window Re-entry). Its cells are skipped; every other cell must still fill.
        const comp=board.map(row=>row.map(()=>-1)), vault=new Set();
        const reentry=new Set(); windowPairs().forEach(p=>{ if(p.exit&&p.entry) reentry.add(p.entry.join(',')); });
        for(let r0=0,id=0;r0<R;r0++)for(let c0=0;c0<C;c0++){
          if(!board[r0][c0].active||comp[r0][c0]!==-1) continue;
          const cells=[[r0,c0]]; comp[r0][c0]=id; let walled=false, spring=false;
          for(let k=0;k<cells.length;k++){ const [r,c]=cells[k], cd=board[r][c];
            const [dr,dc]=FLOW_VEC[flow[r][c]||'down'];
            if(!(r-dr>=0&&r-dr<R&&c-dc>=0&&c-dc<C)||cd.source==='inlet'||cd.gen||reentry.has(r+','+c)) spring=true;
            for(const [nr,nc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]){
              if(nr<0||nr>=R||nc<0||nc>=C||!board[nr][nc].active) continue;
              if(wallBetween(r,c,nr,nc)==='unbreakable'){ walled=true; continue; }   // breakables were stripped above
              if(comp[nr][nc]===-1){ comp[nr][nc]=id; cells.push([nr,nc]); } } }
          if(walled&&!spring) vault.add(id);
          id++;
        }
        const empty=[];
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
          if(!cd.active||isSolid(r,c)) continue;                          // holes + generators never hold gems
          if(vault.has(comp[r][c])) continue;                             // sealed vault: empty by design
          // VAULT SHADOW (Jed 2026-11-14, "THAT cell cannot be fed from above"): an
          // unbreakable barrier sits on this cell's upstream seam, and both diagonals it
          // could slip from are holes or vault cells. Nothing can reach it; empty by design.
          { const [dr,dc]=FLOW_VEC[flow[r][c]||'down'], ur=r-dr, uc=c-dc;
            if(ur>=0&&ur<R&&uc>=0&&uc<C&&wallBetween(r,c,ur,uc)==='unbreakable'){
              const diag=dr!==0?[[ur,uc-1],[ur,uc+1]]:[[ur-1,uc],[ur+1,uc]];
              if(diag.every(([pr,pc])=>pr<0||pr>=R||pc<0||pc>=C||!board[pr][pc].active||vault.has(comp[pr][pc]))) continue; } }
          if(cd.gem===null&&!cd.pu&&!cd.item) empty.push('R'+r+'C'+c); }
        return empty;
      };
      // The shipped levels, 1..MAX_BUILT_LEVEL.
      const MAXL=(typeof MAX_BUILT_LEVEL!=='undefined')?MAX_BUILT_LEVEL:25;
      for(let L=1;L<=MAXL;L++){
        await startPlayerLevel(L,false); await wait(45); if(window.flyover){flyStop=0;flyLock=false;}
        const empty=drainAndRefill();
        ok(`L${L} · flow leaves no cell empty (drained + refilled)`, empty.length===0, empty.slice(0,8));
      }
      // Local bundles (editor/Bundles/ is gitignored, so this runs only where they exist:
      // the dev server lists folders; production 404s and the block is skipped).
      const listDir=async url=>{ try{ const res=await fetch(url,{cache:'no-cache'}); if(!res.ok) return [];
        const html=await res.text(); return [...html.matchAll(/href="([^"?#]+)"/g)].map(m=>decodeURIComponent(m[1])); }catch(e){ return []; } };
      for(const orient of ['Landscape','Portrait']){
        const base='/editor/Bundles/'+orient+'/';
        for(const dir of (await listDir(base)).filter(h=>h.endsWith('/')&&!h.startsWith('/')&&!h.startsWith('..'))){
          const files=(await listDir(base+encodeURI(dir))).filter(h=>/^level-\d+\.json$/.test(h)).sort();
          if(!files.length) continue;
          const bad=[];
          for(const f of files){
            let j; try{ j=await (await fetch(base+encodeURI(dir)+f,{cache:'no-cache'})).json(); }catch(e){ bad.push(f+': unreadable'); continue; }
            try{ loadLevelData(j,1); }catch(e){ bad.push(f+': load failed'); continue; }
            // ISLANDS (2026-12-23): two of the 12 Days keep pieces where no gem can ever reach, on purpose: Day 10's
            // lords (rows 0-2) and Day 12's drum stands (rows 0-2 and 10-12). Named one by one: anything else still fails.
            const isle=dir!=='Twelve-Days/'?null:f==='level-010.json'?/^R[0-2]C/:f==='level-012.json'?/^R([0-2]|1[0-2])C/:null;
            const empty=drainAndRefill().filter(k=>!(isle&&isle.test(k)));
            if(empty.length) bad.push(f+': '+empty.slice(0,6).join(' '));
          }
          ok(`bundle ${orient}/${dir.replace(/\/$/,'')} · flow leaves no cell empty (${files.length} levels)`, bad.length===0, bad.slice(0,6));
        }
      }
      await startPlayerLevel(1,false); await wait(45);       // leave a real level on the board
    }

    // KEY RESPAWN (Jed 2026-10-07, Township L28/L41): while the board holds fewer keys
    // than the run started with AND collected + on-board < the goal, the next spawn is a key.
    await startPlayerLevel(1,false); await wait(45);
    {
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ flow[r][c]='down'; const cd=board[r][c]; cd.obs=null; cd.item=null; cd.pu=null; cd.source=null; cd.startEmpty=false; }
      const keysOn=()=>{ let n=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].item==='key')n++; return n; };
      playing=true; runKeyCap=1;
      playerGoals=[{kind:'key',need:3,have:1,name:'key'}];            // one key already collected, none on board
      board[0][0].gem=null; gravityWithMap();
      ok('key respawn · a key collected and goal unmet → the next spawn is a key', keysOn()===1, keysOn());
      board[0][1].gem=null; gravityWithMap();
      ok('key respawn · never more keys on board than the run started with', keysOn()===1, keysOn());
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].item==='key')board[r][c].item=null;
      playerGoals[0].have=3; board[0][2].gem=null; gravityWithMap();
      ok('key respawn · goal met → no more keys', keysOn()===0, keysOn());
      playerGoals=[{kind:'key',need:2,have:1,name:'key'}]; runKeyCap=1;
      board[0][3].gem=null; board[0][3].item='key';                     // last key still on its way
      board[0][4].gem=null; gravityWithMap();
      ok('key respawn · goal covered by the key on board → no extra key', keysOn()===1, keysOn());
      playing=false; playerGoals=[];
    }
    await startPlayerLevel(1,false); await wait(45);

    // BARRIERS (Jed 2026-10-07/08) — Layer 7 seams. Gems never FLOW or SWAP across one;
    // matches count THROUGH it and don't damage it; a detonation that crosses a YELLOW one
    // breaks it and keeps going; STRIPED ones are permanent and never stop a blast.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ flow[r][c]='down'; const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.source=null; cd.win=null; cd.startEmpty=false; cd.gen=null; cd.wallE=null; cd.wallS=null; cd.sub=null; if(cd.gem===null)cd.gem=randGem(); } };
      // 1. no straight fall through a barrier; the cell below fills diagonally round its END
      reset(); board[2][3].wallS='breakable'; const g23=board[2][3].gem; board[3][3].gem=null;
      const mv=gravityWithMap();
      const into=mv.find(m=>m.tr===3&&m.tc===3);
      ok('barrier · nothing falls straight through it', board[2][3].gem===g23&&!(into&&into.fr===2&&into.fc===3), into&&[into.fr,into.fc]);
      ok('barrier · the cell below fills diagonally round the barrier\'s end', !!into&&into.fr===2&&Math.abs(into.fc-3)===1, into&&[into.fr,into.fc]);
      // 2. a barrier LINE across the whole row seals the gap: no slip through the corners
      reset(); for(let c=0;c<C;c++) board[2][c].wallS='unbreakable'; board[3][3].gem=null;
      for(let k=0;k<10;k++) gravityWithMap();
      ok('barrier · a full barrier line seals it — the cell below stays empty', board[3][3].gem===null, board[3][3].gem);
      // 3. never a swap across a barrier (hints/valid-move agree with the swap guard)
      reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++){ if(Math.random()<0.35)board[r][c].wallE='breakable'; if(Math.random()<0.35)board[r][c].wallS='unbreakable'; }
      const hm=enumerateHintMoves();
      ok('barrier · no hint ever swaps across a barrier', hm.every(m=>!(m.swap.length===2&&wallBetween(m.swap[0][0],m.swap[0][1],m.swap[1][0],m.swap[1][1]))), hm.length);
      // 4. a match counts THROUGH a barrier
      reset(); board[1][1].wallE='unbreakable'; board[1][0].gem=board[1][1].gem=board[1][2].gem=0; board[0][1].gem=1; board[2][1].gem=2; board[1][3].gem=3;
      const f3=find3();
      const hit=(rr,cc)=>f3.some(x=>Array.isArray(x)&&x.length===2&&typeof x[0]==='number'?(x[0]===rr&&x[1]===cc):(x.cells||[]).some(([r,c])=>r===rr&&c===cc));
      ok('barrier · a 3-in-a-row through a barrier still matches', hit(1,1)&&hit(1,2), f3.length);
      // 5. a horizontal beam breaks the YELLOW seams it crosses, leaves STRIPED ones and parallel ones
      reset(); const BR=3;
      board[BR][1].wallE='breakable'; board[BR][4].wallE='unbreakable'; board[BR-1][2].wallS='breakable'; // the last is PARALLEL to the beam
      await fireDet('rocket_h',BR,3);
      ok('barrier · a beam breaks the yellow barrier it crosses', board[BR][1].wallE==null, board[BR][1].wallE);
      ok('barrier · a striped barrier survives the beam', board[BR][4].wallE==='unbreakable', board[BR][4].wallE);
      ok('barrier · a barrier PARALLEL to the beam is untouched', board[BR-1][2].wallS==='breakable', board[BR-1][2].wallS);
      // 6. a Scarab's 3×3 breaks its inner yellow seams; striped survive
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      board[2][2].wallE='breakable'; board[2][2].wallS='unbreakable'; board[1][2].wallS='breakable';
      await fireDet('bomb',2,2);
      ok('barrier · a Scarab breaks the yellow barriers inside its 3×3', board[2][2].wallE==null&&board[1][2].wallS==null, [board[2][2].wallE,board[1][2].wallS]);
      ok('barrier · ...and the striped one survives', board[2][2].wallS==='unbreakable', board[2][2].wallS);
      // 7. save round-trip: borders [{seam,type}]; no barriers → borders []
      await startPlayerLevel(1,false); await wait(45); playing=false;
      ok('barrier · a level with no barriers saves borders: []', Array.isArray(serializeLevel().borders)&&serializeLevel().borders.length===0);
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ board[r][c].wallE=null; board[r][c].wallS=null; }
      board[1][1].wallE='breakable'; board[2][3].wallS='unbreakable';
      const ser=serializeLevel();
      ok('barrier · serializes each seam with its type',
         ser.borders.length===2&&ser.borders.some(b=>b.seam==='v:R1C1'&&b.type==='breakable')&&ser.borders.some(b=>b.seam==='h:R2C3'&&b.type==='unbreakable'), ser.borders);
      loadLevelData(JSON.parse(JSON.stringify(ser)),1);
      ok('barrier · loads back onto the same seams', board[1][1].wallE==='breakable'&&board[2][3].wallS==='unbreakable');
      ok('barrier · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
    }
    // NATRON (Jed 2026-12-06) — the salt crust (this game's ice): 2 HP, semi-transparent overlay
    // over a gem / Ankh / power-up. Its contents are FROZEN (chain machinery) but a gem under it
    // still MATCHES. NO SPLASH (Jed 2026-12-06): a match BESIDE it does nothing — only DIRECT hits
    // crack a layer: a match of the gem under it, or a power-up blast area covering it (Dragonfly
    // path, Scarab / Grasshopper area), never the gems a blast clears beside it.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.wallE=null; cd.wallS=null; cd.source=null; cd.win=null; cd.winIn=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=(r+2*c)%4; } flow.forEach(row=>row.fill('down')); };
      const no4=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0; };
      // 1. a gem UNDER Natron matches; the crust loses one layer and the gem survives (like a chain)
      reset(); no4(); board[3][0].gem=board[3][1].gem=board[3][2].gem=4; board[3][1].obs='natron2';
      ok('natron · a gem under Natron still matches (matchGem sees its colour)', matchGem(3,1)===4, matchGem(3,1));
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('natron · a match ON it cracks exactly one layer (2 → 1)', board[3][1].obs==='natron1', board[3][1].obs);
      ok('natron · ...and the gem under it survives', board[3][1].gem===4, board[3][1].gem);
      await wait(1500);
      // 2. a match BESIDE it does nothing (no splash at all)
      reset(); no4(); board[3][0].gem=board[3][1].gem=board[3][2].gem=4; board[2][1].obs='natron2';
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('natron · a match BESIDE it leaves it alone (no splash)', board[2][1].obs==='natron2', board[2][1].obs);
      await wait(1500);
      // 3. two crusted gems in the same match = ONE hit each (its own gem's match, nothing from the neighbour)
      // (fresh level first: test 2's cascade may still hold cells — Still Water would skip the match)
      await startPlayerLevel(1,false); await wait(45); playing=false; reset(); no4(); board[3][0].gem=board[3][1].gem=board[3][2].gem=4; board[3][1].obs='natron2'; board[3][2].obs='natron2';
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('natron · two crusted gems in one match each crack exactly one layer', board[3][1].obs==='natron1'&&board[3][2].obs==='natron1', [board[3][1].obs,board[3][2].obs]);
      await wait(1500);
      // 4. a blast clearing the gem BESIDE it leaves it alone (hard); a beam THROUGH it cracks one layer
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      board[2][2].obs='natron2'; board[4][3].obs='natron2';
      await fireDet('rocket_v',0,3);
      ok('natron · a Dragonfly clearing the gem beside it leaves it alone (hard)', board[2][2].obs==='natron2', board[2][2].obs);
      ok('natron · a Dragonfly whose PATH crosses it cracks exactly one layer', board[4][3].obs==='natron1', board[4][3].obs);
      ok('natron · ...and the gem under the beam survives', board[4][3].gem!==null, board[4][3].gem);
      // 5. a Scarab's blast area cracks it (direct hit); a gem cleared beside the area doesn't
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      board[2][3].obs='natron2'; board[0][2].obs='natron2';             // (2,3) inside the 3×3 at (2,2); (0,2) just above it, beside the cleared (1,2)
      await fireDet('bomb',2,2);
      ok('natron · a Scarab blast covering it cracks exactly one layer', board[2][3].obs==='natron1', board[2][3].obs);
      ok('natron · a Scarab blast that only clears the gem beside it leaves it alone', board[0][2].obs==='natron2', board[0][2].obs);
      // 6. frozen: it can't be swapped, and an Ankh under it isn't collected at the bottom edge
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      board[2][2].obs='natron1';
      ok('natron · a gem under Natron is frozen (isChained → no swap, no fall)', isChained(2,2));
      board[R-1][1].item='key'; board[R-1][1].gem=null; board[R-1][1].obs='natron1';
      playerGoals=[{kind:'key',need:1,have:0}];
      const got=collectExitedKeys();
      ok('natron · an Ankh frozen in Natron at the bottom edge is NOT collected yet', got===0&&board[R-1][1].item==='key', got);
      board[R-1][1].obs=null;
      ok('natron · ...and is collected once the crust is gone', collectExitedKeys()===1);
      playerGoals=[];
      // 7. save/load: overlay 'N' + hp prop; Natron over an Ankh and a power-up round-trips
      reset();
      board[1][1].obs='natron2'; board[1][3].obs='natron1';
      board[2][2].item='key'; board[2][2].gem=null; board[2][2].obs='natron2';
      board[3][3].pu='bomb'; board[3][3].gem=null; board[3][3].obs='natron1';
      const ser=serializeLevel();
      ok('natron · serializes as overlay N, 2 HP in props, 1 HP omitted',
         ser.layers.overlay[1][1]==='N'&&ser.layers.overlay[1][3]==='N'&&ser.props.overlay['R1C1'].hp===2&&!ser.props.overlay['R1C3'], ser.props.overlay);
      loadLevelData(JSON.parse(JSON.stringify(ser)),1);
      ok('natron · loads back over a gem, an Ankh and a power-up',
         board[1][1].obs==='natron2'&&board[1][3].obs==='natron1'&&board[2][2].item==='key'&&board[2][2].obs==='natron2'&&board[3][3].pu==='bomb'&&board[3][3].obs==='natron1');
      ok('natron · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
    }

    await startPlayerLevel(1,false); await wait(45);

    // SPLASH + ENCLOSURES (Jed 2026-10-09, Akashic Window L6):
    //  · a BLAST never splashes leaves — only an adjacent MATCH knocks a hit off a leaf, once;
    //  · no splash crosses a barrier;
    //  · an area boxed in by barriers is never refilled — no diagonal slide round its corners.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      // colours (r+2c)%4: no three alike in any row or column, and colour 4 is free for the test match
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.wallE=null; cd.wallS=null; cd.source=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=(r+2*c)%4; } flow.forEach(row=>row.fill('down')); };
      // 1. GEM SPLASH TEARS LEAVES (Jed 2026-11-29 "same goes for leaves", reversing 2026-10-09):
      // a V-Dragonfly down a column of gems takes ONE hit off each leaf beside its path —
      // 2-hit leaves drop to 1, eggs stay put.
      reset(); for(let r=0;r<R;r++)for(const c of [2,4]){ board[r][c].obs='leaf2'; board[r][c].item='egg'; board[r][c].gem=null; }
      await fireDet('rocket_v',0,3);
      const side=[]; for(let r=0;r<R;r++)for(const c of [2,4]) side.push(board[r][c].obs==='leaf1'&&board[r][c].item==='egg');
      ok('splash · a beam through gems takes exactly one hit off each leaf beside its path', side.every(Boolean), side.filter(x=>!x).length+' wrong');
      // HARD vs SOFT (Jed 2026-11-29): a blast splashes only SOFT elements (leaf, fog). Crates and
      // tires are HARD — Jed's repro: a Dragonfly fired between two columns of crates must not
      // touch them. A beam THROUGH a crate still cracks it, exactly once.
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      for(let r=0;r<R;r++)for(const c of [2,4]){ board[r][c].obs='crate1'; board[r][c].gem=null; }
      board[4][3].obs='crate3'; board[4][3].gem=null;
      await fireDet('rocket_v',0,3);
      let crackedSide=0; for(let r=0;r<R;r++)for(const c of [2,4]) if(board[r][c].obs!=='crate1')crackedSide++;
      ok('splash · a Dragonfly between two columns of crates cracks none of them (crates are hard)', crackedSide===0, crackedSide+' cracked');
      ok('splash · a beam THROUGH a crate cracks it exactly once', board[4][3].obs==='crate2', board[4][3].obs);
      // ...soft fog beside the beam lifts; a hard tire beside it is untouched
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      board[2][2].obs='fog'; board[2][2].gem=null; board[5][2].item='tire3'; board[5][2].gem=null;
      await fireDet('rocket_v',0,3);
      ok('splash · a beam clearing the gem beside Desert Fog lifts it (soft)', board[2][2].obs===null, board[2][2].obs);
      ok('splash · a beam beside a tire leaves it alone (hard)', board[5][2].item==='tire3', board[5][2].item);
      // ...never across a barrier
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      board[2][2].obs='fog'; board[2][2].gem=null; board[2][2].wallE='unbreakable';
      await fireDet('rocket_v',0,3);
      ok('splash · a blast-cleared gem does not lift fog across a barrier', board[2][2].obs==='fog', board[2][2].obs);
      // THE BALL'S COLOUR SWEEP IS MATCH-LIKE: it splashes hard elements too (a tire here)
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][3].item='tire3'; board[3][3].gem=null; board[2][3].gem=4; board[3][4].gem=4;
      await fireDet('rainbow',6,6,{color:4});
      ok('splash · a Ball sweep beside a tire knocks exactly one HP off (match-like, once per event)', board[3][3].item==='tire2', board[3][3].item);
      // 2. a plain match takes exactly ONE hit off an adjacent leaf, and ONE off an adjacent crate
      // (play stays OFF: with it on, the game's own sweep would ALSO resolve this match — two events)
      reset(); playing=false;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; board[2][1].obs='leaf3'; board[4][1].obs='crate3'; board[4][1].gem=null;
      const ch=Motion.newChain('test'); resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,ch);
      ok('splash · a match knocks exactly one hit off an adjacent leaf', board[2][1].obs==='leaf2', board[2][1].obs);
      ok('splash · ...and exactly one off an adjacent crate', board[4][1].obs==='crate2', board[4][1].obs);
      await wait(1500);
      // 3. ...but not through a barrier
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; board[2][1].obs='leaf3'; board[2][1].wallS='unbreakable';
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('splash · a match does not splash a leaf on the far side of a barrier', board[2][1].obs==='leaf3', board[2][1].obs);
      await wait(1500);
      // 4. a 3×3 boxed in by barriers is NEVER refilled — straight, diagonal or by spawn
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      const T0=1,L0=2;                                               // the box: rows 1-3, cols 2-4
      for(let c=L0;c<L0+3;c++){ board[T0-1][c].wallS='unbreakable'; board[T0+2][c].wallS='unbreakable'; }
      for(let r=T0;r<T0+3;r++){ board[r][L0-1].wallE='unbreakable'; board[r][L0+2].wallE='unbreakable'; }
      for(let r=T0;r<T0+3;r++)for(let c=L0;c<L0+3;c++) board[r][c].gem=null;   // the blast emptied the box
      for(let k=0;k<30;k++) gravityWithMap();
      let leaked=0; for(let r=T0;r<T0+3;r++)for(let c=L0;c<L0+3;c++) if(board[r][c].gem!==null)leaked++;
      ok('barrier · an area boxed in by barriers is never refilled (no slide round its corners)', leaked===0, leaked+' cells refilled');
      // ...while a single barrier segment is still slid round (unchanged)
      reset(); board[2][3].wallS='breakable'; board[3][3].gem=null; gravityWithMap();
      ok('barrier · a lone barrier segment is still slid round diagonally', board[3][3].gem!==null, board[3][3].gem);
    }
    await startPlayerLevel(1,false); await wait(45);

    // FLYOVER WINDOW HAS NO PADDING (Jed 2026-11-29, Houses of the Hollow L105): the camera
    // window is exactly viewCols cells wide, so every column of every stop is fully on screen.
    { const fj=await fetch('/editor/Bundles/Landscape/Houses-Of-The-Hollow/level-005.json').then(r=>r.ok?r.json():null).catch(()=>null);
      if(fj&&fj.flyover){ const cb=curBundle; curBundle={id:'__fly',title:'fly',levels:[fj],first_level:101}; startCommunityLevel(1); await wait(200);
        const wr=document.getElementById('board-wrap'), wb=wr.getBoundingClientRect(); let clipped=0;
        for(let st=0;st<flyover.stops.length;st++){ flyGo(st,0);
          document.querySelectorAll('#board .cell').forEach(e=>{ const q=e.getBoundingClientRect(); if(q.right>wb.left+1&&q.left<wb.right-1&&(q.left<wb.left-0.5||q.right>wb.right+0.5))clipped++; }); }
        ok('flyover · camera window has no padding and clips no column at any stop', getComputedStyle(wr).paddingLeft==='0px'&&clipped===0, {pad:getComputedStyle(wr).paddingLeft,clipped});
        // GRASSHOPPERS NEVER AIM OFF CAMERA (Jed 2026-11-29, L105: a middle-stage blast sent one
        // to a crate on the hidden final stage). Camera on the middle stop, crate goal open:
        // every pick — goal, combo swarm, random fallback, Ball colour — stays in the window.
        { flyGo(1,0); flyLock=false; const lo=flyover.stops[1], hi=lo+flyover.viewCols-1, mid=lo+5;
          const inW=t=>!t||(t[1]>=lo&&t[1]<=hi);
          const pg=playerGoals; playerGoals=[{kind:'crate',need:99,have:0,name:'crate'}];
          const ph=new Set(), picks=[];
          for(let i=0;i<40;i++) picks.push(autoGrasshopperTarget(4,mid,ph));
          for(let i=0;i<40;i++) picks.push(autoGrasshopperTarget(4,mid,ph,'combo'));
          for(let i=0;i<40;i++) picks.push(randomHopperTarget(4,mid,new Set()));
          ok('flyover · no Grasshopper target lands outside the camera window (goal, combo, random)', picks.every(inW), picks.filter(t=>!inW(t)));
          playerGoals=pg; }
        // STAGE TURNS AT REST (Jed 2026-11-29): a settle never moves the camera (only boardQuiet
        // does, once everything has stopped); a pan locks input and hands back after it rests.
        ok('flyover · a settle mid-cascade never turns the stage', !/flyScrollCheck\(\)/.test(settleAndCascade.toString()));
        ok('flyover · the at-rest check (boardQuiet) is what turns it', /flyScrollCheck\(\)/.test(boardQuiet.toString()));
        { flyGo(0,0); flyLock=false; const pm=playerMode; playerMode=true;
          for(let r=0;r<R;r++)for(let c=0;c<flyover.viewCols;c++){ const cd=board[r][c]; if(holdsStage(r,c)){ cd.obs=null; cd.item=null; } } // stage 1 emptied of residents
          const went=flyScrollCheck();
          ok('flyover · a finished stage pans with input locked', went===true&&flyStop>=1&&flyLock===true, {went,flyStop,flyLock});
          await wait(1100);
          ok('flyover · ...and the board is live again once the camera rests', flyLock===false, flyLock);
          playerMode=pm; }
        curBundle=cb; } }
    await wait(300); flyover=null; flyLock=false;

    // BUGGING L6 (Jed 2026-12-05, Township L58 rebuild): a TALL two-stage level whose windows
    // join stage 1 to stage 2, where stage 2 has its OWN Ankh from the start. The first swap
    // used to fly the camera down with every stage-1 goal open. Stage 1 = rows 0–8.
    {
      const fj=await (await fetch('/editor/tests/fixtures/bugging-l6.json?'+Date.now())).json();
      const cb=curBundle; curBundle={id:'__l58',title:'l58',levels:[fj],first_level:101}; startCommunityLevel(1); await wait(200);
      flyGo(0,0);                                   // camera arrives at stage 1 ONCE (records the Ankh baseline)
      const stay=()=>{ flyLock=false; return flyScrollCheck(); };
      ok('flyover · L58: a stage-2 Ankh joined by windows does NOT turn stage 1 at the start', stay()===false&&flyStop===0, flyStop);
      // ONE Ankh through the window, every egg freed — the other Ankh is still up top (take 2)
      const eggs=[]; for(let r=0;r<=8;r++)for(let c=0;c<C;c++) if(board[r][c].item==='egg') eggs.push([r,c,board[r][c].obs]);
      eggs.forEach(([r,c])=>{ board[r][c].item=null; board[r][c].obs=null; board[r][c].gem=randGem(); });
      board[0][0].item=null; board[0][0].gem=randGem(); board[12][2].item='key'; board[12][2].gem=null;
      ok('flyover · L58: one Ankh through, the other still up top — the camera WAITS', stay()===false&&flyStop===0, flyStop);
      eggs.forEach(([r,c,o])=>{ board[r][c].item='egg'; board[r][c].obs=o; board[r][c].gem=null; });   // put the eggs back
      board[12][2].item=null; board[12][2].gem=randGem(); board[0][0].item='key'; board[0][0].gem=null;
      // the stage-1 Ankhs leave through the windows, but eggs are still under the covers
      board[0][0].item=null; board[0][0].gem=randGem(); board[0][10].item=null; board[0][10].gem=randGem();
      board[12][2].item='key'; board[12][2].gem=null; board[12][8].item='key'; board[12][8].gem=null;
      ok('flyover · L58: Ankhs gone but eggs left — the camera WAITS for the eggs', stay()===false&&flyStop===0, flyStop);
      for(let r=0;r<=8;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; if(cd.item==='egg'){ cd.item=null; cd.obs=null; cd.gem=randGem(); } }
      ok('flyover · L58: Ankhs out + eggs freed — stage 1 turns', flyScrollCheck()===true&&flyStop===1, flyStop);
      await wait(1200); flyover=null; flyLock=false; curBundle=cb;
    }
    await startPlayerLevel(1,false); await wait(45);

    // ═══ SHEDEH ZEER IN PLAY (Jed 2026-11-22/23) ═══════════════════════════════
    // The splash rule: every hit takes one point per Zeer cell a blast covers, or per
    // matched gem touching it. Shut doors: the first point opens them, the rest take jars.
    // The last jar out opens the 2×2 to gems. Each jar ticks the Shedeh goal.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; delete cd.zeer; delete cd.zeerOf; cd.item=null; cd.pu=null; cd.wallE=null; cd.wallS=null; cd.source=null; cd.win=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=(r+2*c)%4; } flow.forEach(row=>row.fill('down')); };
      const z=()=>board[2][2].zeer;
      const pm=playerMode, pg=playerGoals; playerMode=true;
      // The ring of cells touching the Zeer is emptied for the COVERAGE tests, so only cells a
      // blast covers count (a gem cleared on the ring would splash it too — 2026-11-29, below).
      const ring=()=>[[1,2],[1,3],[4,2],[4,3],[2,1],[3,1],[2,4],[3,4]].forEach(([r,c])=>board[r][c].gem=null);
      reset(); placeZeer(2,2); ring(); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
      await fireDet('bomb',2,1);                                   // 3×3 beside it covers 2 of its cells
      // A SHUT ZEER ONLY OPENS (Jed 2026-11-29): 2 cells covered, still no jar out
      ok('zeer · a Scarab on a SHUT Zeer only opens it (2 cells covered, no Shedeh)', z()&&z().open&&z().jars===8, z()&&{...z()});
      await fireDet('rocket_h',2,5);                               // a row beam runs through 2 of its cells
      ok('zeer · Dragonfly crossing the OPEN Zeer: −2', z()&&z().jars===6, z()&&{...z()});
      ok('zeer · each jar out ticks the Shedeh goal', playerGoals[0].have===2, playerGoals[0].have);
      await fireDet('bomb',2,4,{rad:2});                           // Scarab×Scarab 5×5 covers all four
      ok('zeer · Scarab×Scarab 5×5 covering it: −4', z()&&z().jars===2, z()&&{...z()});
      await fireDet('bomb',2,1);
      ok('zeer · the last jar out opens the 2×2 — no Zeer left on any of its cells', ![[2,2],[2,3],[3,2],[3,3]].some(([r,c])=>isZeer(r,c)), z());
      ok('zeer · ...and the goal is met', playerGoals[0].have===8&&goalDone(playerGoals[0]), playerGoals[0].have);
      reset(); placeZeer(2,2); ring(); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
      await fireDet('bomb',4,4);                                   // 3×3 touches it only at its corner cell
      ok('zeer · a Scarab touching only its corner (1 cell) just opens the doors', z()&&z().open&&z().jars===8, z()&&{...z()});
      // The Zeer is HARD: gems a Scarab clears on the ring score NOTHING — only the 2 cells it
      // covers count (open + 1), the same as with the ring empty.
      reset(); placeZeer(2,2); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
      await fireDet('bomb',2,1);
      ok('zeer · Scarab beside a shut Zeer with gems around: touching gems add nothing (hard), it only opens', z()&&z().open&&z().jars===8, z()&&{...z()});
      reset(); placeZeer(2,2); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
      board[1][2].gem=board[1][3].gem=board[1][4].gem=4;          // a row-1 match: 2 of its gems sit on the Zeer's top edge
      resolve(findPatterns(1,3,1,3),1,3,JSON.parse(JSON.stringify(board)),1,3,Motion.newChain('test'));
      ok('zeer · a match with 2 gems touching a shut Zeer only opens it', z()&&z().open&&z().jars===8, z()&&{...z()});
      await wait(1500);
      // GEM SPLASH (Jed 2026-11-29, Township L51 milk fridge): gems an Akasha Ball sweeps away
      // beside the Zeer score exactly like matched gems would — one point per gem touching it.
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      reset(); placeZeer(2,2); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
      board[1][2].gem=board[1][3].gem=board[4][2].gem=4;          // three colour-4 gems on the Zeer's edges, none elsewhere
      await fireDet('rainbow',6,6,{color:4});
      ok('zeer · a Ball clearing 3 gems touching a shut Zeer only opens it', z()&&z().open&&z().jars===8, z()&&{...z()});
      board[1][2].gem=board[1][3].gem=board[4][2].gem=4;          // same again on the now-OPEN Zeer
      await fireDet('rainbow',6,6,{color:4});
      ok('zeer · ...the same Ball on the OPEN Zeer: 3 touching gems = 3 jars', z()&&z().jars===5, z()&&{...z()});
      // ONE HIT PER DETONATION (Jed 2026-11-29): in a chain, the FIRST detonation opens a shut
      // Zeer and every later one takes jars; two Dragonflies in one line BOTH damage a crate.
      { const fireQ=async q=>{ const ph=new Set(); await new Promise(res=>processDetonations(q,ph,()=>res())); await wait(80); return ph; };
        reset(); placeZeer(2,2); ring(); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
        await fireQ([{pu:'bomb',r:2,c:1},{pu:'bomb',r:2,c:1}]);     // two Scarabs, one move, 2 cells each
        ok('zeer · chain of two blasts on a shut Zeer: the first opens, the second takes 2 jars', z()&&z().open&&z().jars===6, z()&&{...z()});
        reset(); placeZeer(2,2); ring(); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
        const ph=new Set(); for(let i=0;i<3;i++) clearCellD(3,3,hitScope(ph),[]);   // a swarm: three landings, one move
        ok('zeer · a swarm landing 3 times on a shut Zeer: open, then 1 jar each', z()&&z().open&&z().jars===6, z()&&{...z()});
        reset(); board[3][3].obs='crate3'; board[3][3].gem=null; board[3][1].gem=null; board[3][1].pu='rocket_h';
        await fireDet('rocket_h',3,0);                            // its beam catches the 2nd Dragonfly at (3,1)
        await wait(400);
        ok('dragonfly · two Dragonflies lined up in one row BOTH crack the crate in their path', board[3][3].obs==='crate1', board[3][3].obs);
        reset(); board[3][3].obs='crate3'; board[3][3].gem=null;
        await fireDet('rocket_h',3,0);
        ok('dragonfly · ...a lone Dragonfly cracks it once', board[3][3].obs==='crate2', board[3][3].obs); }
      // BALL×BALL (Jed 2026-11-29): every cell takes one direct hit — 1-HP objects gone, the rest
      // −1 HP — and a Zeer loses ONE point (shut → open; open → 1 jar), not one per cell.
      { reset(); placeZeer(2,2); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
        board[0][0].obs='crate1'; board[0][0].gem=null; board[0][2].obs='crate3'; board[0][2].gem=null;
        board[0][4].item='tire3'; board[0][4].gem=null; board[5][0].obs='leaf2'; board[5][2].obs='fog'; board[5][2].gem=null;
        const all=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++)all.push([r,c]);
        applyEffects(all,6,6,[],Motion.newChain('test'),{zeerOnce:true}); await wait(60);
        ok('ball×ball · 1-HP objects gone, others −1 HP', board[0][0].obs===null&&board[0][2].obs==='crate2'&&board[0][4].item==='tire2'&&board[5][0].obs==='leaf1'&&board[5][2].obs===null,
           [board[0][0].obs,board[0][2].obs,board[0][4].item,board[5][0].obs,board[5][2].obs]);
        ok('ball×ball · a shut Zeer only opens (one point, not four)', z()&&z().open&&z().jars===8, z()&&{...z()});
        applyEffects(all,6,6,[],Motion.newChain('test'),{zeerOnce:true}); await wait(60);
        ok('ball×ball · an open Zeer gives up exactly one jar', z()&&z().jars===7, z()&&{...z()});
        await wait(1500); await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true; }
      // NO CLOVER UNDER A COVER (Jed 2026-11-29): a clear touching clover plants its set, but
      // skips cells under a Crate, Fog, Tire or Zeer; once the cover is gone and a gem fills
      // the cell, a later clear plants it.
      reset(); placeZeer(2,2);
      board[0][0].sub='clover'; board[0][1].obs='crate1'; board[0][1].gem=null; board[1][0].obs='fog'; board[1][0].gem=null; board[1][1].item='tire2'; board[1][1].gem=null;
      plantClover([[0,0],[0,1],[1,0],[1,1],[2,2],[3,3],[0,2]]);
      ok('clover · never plants under a crate, fog, tire or Zeer', [[0,1],[1,0],[1,1],[2,2],[3,3]].every(([r,c])=>board[r][c].sub!=='clover'), [[0,1],[1,0],[1,1],[2,2],[3,3]].map(([r,c])=>board[r][c].sub));
      ok('clover · ...while the plain gem cell in the same clear is planted', board[0][2].sub==='clover', board[0][2].sub);
      board[0][1].obs=null; board[0][1].gem=1;                    // crate gone, a gem has fallen in
      plantClover([[0,0],[0,1]]);
      ok('clover · once the cover is gone and a gem fills the cell, clover reaches it', board[0][1].sub==='clover', board[0][1].sub);
      // A CHAINED GEM PLANTS NOTHING (Jed 2026-12-07): no clover goes under a chained gem, and
      // clover already under one does not spread into the clear — until the chain is off.
      board[4][0].sub='clover'; board[4][1].obs='bind1';
      plantClover([[4,0],[4,1],[4,2]]);
      ok('clover · never plants under a chained gem', board[4][1].sub!=='clover'&&board[4][2].sub==='clover', [board[4][1].sub,board[4][2].sub]);
      board[5][1].sub='clover'; board[5][1].obs='bind2';
      plantClover([[5,0],[5,1],[5,2]]);
      ok('clover · clover under a chained gem does not spread into its match', board[5][0].sub!=='clover'&&board[5][2].sub!=='clover', [board[5][0].sub,board[5][2].sub]);
      board[5][1].obs=null; plantClover([[5,0],[5,1],[5,2]]);
      ok('clover · ...and spreads normally once the chain is off', board[5][0].sub==='clover'&&board[5][2].sub==='clover', [board[5][0].sub,board[5][2].sub]);
      await wait(600);
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      reset(); placeZeer(2,2); playerGoals=[{kind:'shedeh',need:8,have:0,name:'shedeh'}];
      const _t=autoGrasshopperTarget(5,6,new Set());
      ok('zeer · a Shedeh goal sends Grasshoppers to a Zeer cell', _t&&isZeer(_t[0],_t[1]), _t);
      const _ph=new Set(), _picks=[0,1,2].map(()=>autoGrasshopperTarget(5,6,_ph));
      ok('zeer · a swarm spreads over the Zeer\'s cells', new Set(_picks.map(t=>t&&t.join(','))).size===3&&_picks.every(t=>t&&isZeer(t[0],t[1])), _picks);
      // COMBO HOPPERS AIM TOO (Jed 2026-11-28, L55): a Ball×Grasshopper swarm on a Shedeh-only
      // level goes for the Zeer — random among its cells, doubling up once all four are taken.
      const _cp=new Set(), _cpicks=[0,1,2,3,4,5].map(()=>autoGrasshopperTarget(5,6,_cp,'combo'));
      ok('zeer · Ball×Grasshopper swarm: every combo hopper lands on the Zeer', _cpicks.every(t=>t&&isZeer(t[0],t[1])), _cpicks);
      ok('zeer · ...the first four spread over all four of its cells', new Set(_cpicks.slice(0,4).map(t=>t.join(','))).size===4, _cpicks);
      { const g=playerGoals; playerGoals=[]; const _r=autoGrasshopperTarget(5,6,new Set(),'combo');
        ok('hopper · combo with no goals keeps the random pick (a gem, not nothing)', _r&&(board[_r[0]][_r[1]].gem!==null||board[_r[0]][_r[1]].pu), _r); playerGoals=g; }
      // FAMILY NUMBERS WHILE EDITING (Jed 2026-11-28): chapter 2's level 17 reads as 42
      { const fake={id:'__famtest',name:'Fam Test',family:{name:'Ground Zero',seq:2,firstLevel:26}};
        USER_BUNDLES.push(fake);
        const st=saveTargetBundle, sp=editorSandboxPlay, cn=curLevelNum;
        ok('family numbers · chapter 2 offsets by 25', bundleLevelOffset(fake)===25&&bundleLevelOffset({family:{firstLevel:1}})===0&&bundleLevelOffset(null)===0);
        saveTargetBundle='__famtest'; editorSandboxPlay=true; curLevelNum=17;
        ok('family numbers · an editor test run of chapter 2 level 17 says Level 42', dispLevel(17)===42, dispLevel(17));
        saveTargetBundle=st; editorSandboxPlay=sp; curLevelNum=cn; USER_BUNDLES.splice(USER_BUNDLES.indexOf(fake),1); }
      { const pl=playing, ly=layer; layer='flow'; playing=true;
        const el=buildCellEl(0,0);
        ok('flow layer · while playing, cells show gems, not flow arrows', !!el.querySelector('.gem-inner'), el.innerHTML.slice(0,80));
        playing=false; const el2=buildCellEl(0,0);
        ok('flow layer · ...and in the editor the arrows are back', !el2.querySelector('.gem-inner'), el2.innerHTML.slice(0,80));
        playing=pl; layer=ly; }
      ok('reticle · the target reticle draws above the Zeer picture', (()=>{ const rule=[...document.styleSheets].flatMap(ss=>{try{return [...ss.cssRules];}catch(e){return [];}}).find(x=>x.selectorText&&x.selectorText.includes('.cell.hopper-pick:hover::after')); return rule&&+rule.style.zIndex>6; })());
      const _lp=new Set(); clearCellD(3,3,_lp,[]); clearCellD(3,3,new Set(),[]);
      ok('zeer · a Grasshopper landing on a shut Zeer opens it; the next landing takes a jar', z()&&z().open&&z().jars===7, z());
      ok('zeer · a Zeer holds its stage while the Shedeh goal is open', holdsStage(2,3));
      playerMode=pm; playerGoals=pg;
    }
    await startPlayerLevel(1,false); await wait(45);

    // ═══ DESERT FOG (Jed 2026-11-23) ═══════════════════════════════════════════
    // A solid 1-hit cell (no gem), lifted by an adjacent match or any blast. Once per move that
    // lifts no fog, the fog creeps into ONE neighbouring cell in total (not one per patch), and the
    // fog goal's target rises by one. Fog never takes a power-up/key/tire cell, never crosses
    // a barrier, and leaves clover underneath alone.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; delete cd.zeer; delete cd.zeerOf; cd.item=null; cd.pu=null; cd.wallE=null; cd.wallS=null; cd.source=null; cd.win=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=(r+2*c)%4; } flow.forEach(row=>row.fill('down')); fogHits.clear(); };
      const fog=(r,c)=>{ board[r][c].gem=null; board[r][c].obs='fog'; };
      const fogs=()=>{ const o=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(isFog(r,c))o.push(r+','+c); return o; };
      // one fog turn = one new move, then the turn (playing must be on for fogTurn)
      const turn=()=>{ const pl=playing; playing=true; fogMoveSeen=moves; moves++; const n=fogTurn(); playing=pl; return n; };
      const pm=playerMode, pg=playerGoals; playerMode=true;
      reset(); fog(3,3); playerGoals=[{kind:'fog',need:1,have:0,name:'fog'}];
      ok('fog · a fog cell is solid (gems route round it, it can\'t be swapped)', isSolid(3,3));
      await fireDet('bomb',3,2);
      ok('fog · a Scarab blast covering it lifts it', !isFog(3,3), board[3][3].obs);
      ok('fog · ...and ticks the fog goal', playerGoals[0].have===1, playerGoals[0].have);
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; fog(4,1);
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('fog · a match right beside it lifts it (1 hit)', !isFog(4,1), board[4][1].obs);
      await wait(1500);
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      // GEM PATTERNS (Jed 2026-12-07): cells with the same pattern number start the same colour,
      // different numbers start different colours, the colours are dealt fresh on each start,
      // and the marks ride the save as props.contents.R#C#.pat (seeding:'pattern').
      { reset(); const pool=GEM_POOL; GEM_POOL=[0,1,2,3];
        ok('pattern · a level with no marks still saves as seeding:random, no pat', (()=>{ const j=serializeLevel(); return j.seeding==='random'&&!JSON.stringify(j.props).includes('pat'); })());
        // an L-shaped opening: three 1s with one of them a swap away, plus two 2s
        [[2,2],[2,3],[3,4]].forEach(([r,c])=>board[r][c].pat=1); [[5,0],[5,1]].forEach(([r,c])=>board[r][c].pat=2);
        const deals=new Set(); let alike=true, differ=true, kept=true, clean0=true;
        for(let i=0;i<40;i++){ seedGems(true);
          const a=board[2][2].gem, b=board[5][0].gem; deals.add(a+'/'+b);
          if(!(board[2][3].gem===a&&board[3][4].gem===a&&board[5][1].gem===b))alike=false;
          if(a===b)differ=false;
          scanFullBoard=true; if(find3().length||find2x2().length)clean0=false; scanFullBoard=false; }
        ok('pattern · same number = same start colour', alike);
        ok('pattern · different numbers = different colours', differ);
        ok('pattern · colours are dealt fresh each start (not fixed colours)', deals.size>3, [...deals]);
        ok('pattern · the start board still has no pre-made match', clean0);
        const j=serializeLevel();
        ok('pattern · saved as seeding:pattern + props.contents pat', j.seeding==='pattern'&&j.props.contents.R2C2&&j.props.contents.R2C2.pat===1&&j.props.contents.R5C1.pat===2&&j.layers.contents[2][2]==='g', [j.seeding,j.props.contents]);
        const keepR=R, keepC=C; loadCanonicalLayers(j);
        ok('pattern · the marks survive save → load', board[2][2].pat===1&&board[2][3].pat===1&&board[3][4].pat===1&&board[5][0].pat===2&&!board[0][0].pat, [board[2][2].pat,board[5][0].pat,board[0][0].pat]);
        ok('pattern · save → load → save is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(j));
        // the level PICTURE (Fix a level, store previews) must show the pattern too (Jed 2026-12-09:
        // his L85 rework picture showed random colours). Spy on gemSVG to read each cell's colour.
        if(typeof levelPictureSVG==='function'){
          const realG=gemSVG, pats={}; Object.entries(j.props.contents).forEach(([k,v])=>{ if(v.pat)pats[k]=v.pat; });
          let alikeP=true, differP=true;
          try{
            gemSVG=(i)=>'<svg data-g="'+i+'"></svg>';
            for(let t=0;t<12;t++){
              const pic=levelPictureSVG(j), col={};
              for(const m of pic.svg.matchAll(/<svg x="([\d.]+)" y="([\d.]+)" data-g="(\d+)"/g)) col['R'+Math.round((+m[2]-13)/39)+'C'+Math.round((+m[1]-13)/39)]=+m[3];
              const byNum={}; Object.entries(pats).forEach(([k,n])=>{ (byNum[n]=byNum[n]||new Set()).add(col[k]); });
              if(Object.values(byNum).some(set=>set.size!==1))alikeP=false;
              const firsts=Object.values(byNum).map(set=>[...set][0]); if(new Set(firsts).size!==firsts.length)differP=false;
            }
          } finally { gemSVG=realG; }
          ok('pattern · the level picture shows same number = same colour', alikeP);
          ok('pattern · the level picture shows different numbers = different colours', differP);
        }
        // a mark under something that isn't a plain gem is not written, and a pre-made match is reported
        board[5][0].obs='crate1'; board[5][0].gem=null;
        ok('pattern · a mark is not saved on a cell that no longer holds a gem', !serializeLevel().props.contents.R5C0||!serializeLevel().props.contents.R5C0.pat, serializeLevel().props.contents.R5C0);
        board[2][4].pat=1; seedGems(true);
        ok('pattern · three of one number in a row is reported, and kept as authored', patternWarnings().some(w=>/already makes a match/.test(w))&&board[2][2].gem===board[2][4].gem, patternWarnings());
        // a paused run that resumes must not re-deal
        delete board[2][4].pat; seedGems(true); const was=board[2][2].gem; let same=true;
        for(let i=0;i<20;i++){ seedGems(false,false); if(board[2][2].gem!==was)same=false; }
        ok('pattern · resuming a run never re-deals the pattern', same);
        GEM_POOL=pool; await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true; }
      // A CHAINED GEM IN A MATCH LIFTS NO FOG (Jed 2026-12-07): the chain took the hit, the gem
      // stayed — only fog beside a gem that really cleared lifts.
      reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; board[3][1].obs='bind1'; fog(4,1); fog(4,0);
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('fog · a chained gem in a match does not lift the fog beside it', isFog(4,1), board[4][1].obs);
      ok('fog · ...the chain took its hit and the gem stayed', board[3][1].obs===null&&board[3][1].gem===4, [board[3][1].obs,board[3][1].gem]);
      ok('fog · ...while fog beside a gem that cleared in the same match lifts', !isFog(4,0), board[4][0].obs);
      await wait(1500);
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      // THE CREEP
      reset(); fog(3,3); playerGoals=[{kind:'fog',need:1,have:0,name:'fog'}];
      const n1=turn();
      ok('fog · an untouched patch creeps into exactly one neighbouring cell', n1===1&&fogs().length===2, fogs());
      ok('fog · ...the new cell touches the old one', fogs().some(k=>['2,3','4,3','3,2','3,4'].includes(k)), fogs());
      ok('fog · ...and the fog goal\'s count goes UP by one', playerGoals[0].need===2, playerGoals[0].need);
      reset(); fog(1,1); fog(1,2); fog(5,5); fogHits.add('1,0');      // the left patch lost a cell this move
      turn();
      ok('fog · a move that lifts fog in ONE patch freezes EVERY patch (Jed\'s "12" level)', fogs().length===3&&isFog(1,1)&&isFog(1,2)&&isFog(5,5), fogs());
      reset(); fog(1,1); fog(5,5); fog(3,6);
      ok('fog · a move that lifts no fog adds ONE cell in total, not one per patch (Jed 2026-12-06)', turn()===1&&fogs().length===4, fogs());
      reset(); fog(3,3); fogMoveSeen=moves; { const pl=playing; playing=true; fogTurn(); playing=pl; }
      ok('fog · no new move, no creep', fogs().length===1, fogs());
      reset(); fog(3,3); board[2][3].pu='bomb'; board[2][3].gem=null; board[4][3].item='key'; board[4][3].gem=null; board[3][2].item='tire1'; board[3][2].gem=null; board[3][4].obs='crate1'; board[3][4].gem=null;
      turn();
      ok('fog · it never creeps onto a key or tire — but it DOES cover a power-up, and the PU is lost', isFog(2,3)&&!board[2][3].pu&&fogs().length===2&&board[4][3].item==='key'&&board[3][2].item==='tire1', fogs());
      // ...and lifting that fog does NOT bring the PU back: the cell is filled by flow.
      reset(); board[2][3].pu='rainbow'; board[2][3].gem=null; fog(3,3);
      for(const k of ['4,3','3,2','3,4']){ const [r,c]=k.split(',').map(Number); board[r][c].obs='crate1'; board[r][c].gem=null; }
      turn();
      { const covered=isFog(2,3); await fireDet('bomb',1,3);
        ok('fog · a covered power-up stays lost when the fog lifts — flow fills the cell', covered&&!isFog(2,3)&&board[2][3].pu!=='rainbow', {covered,cell:board[2][3]}); }
      reset(); fog(3,3); [[2,3],[4,3],[3,2],[3,4]].forEach(([r,c])=>{board[r][c].obs='crate1';board[r][c].gem=null;});
      ok('fog · boxed in by crates: nowhere to creep', turn()===0&&fogs().length===1, fogs());
      reset(); fog(3,3); board[3][3].wallS='unbreakable'; board[3][3].wallE='breakable'; board[2][3].wallS='breakable'; board[3][2].wallE='breakable';
      ok('fog · it never creeps across a barrier', turn()===0, fogs());
      reset(); fog(3,3); for(const [r,c] of [[2,3],[4,3],[3,2]]){ board[r][c].obs='crate1'; board[r][c].gem=null; } board[3][4].sub='clover';
      turn();
      ok('fog · creeping onto a clovered cell keeps the clover under it', isFog(3,4)&&board[3][4].sub==='clover', board[3][4]);
      // goals, Grasshoppers, stages, save/load
      reset(); fog(1,1); fog(1,2); fog(2,1); playerGoals=[{kind:'fog',need:3,have:0,name:'fog'}];
      const _t=autoGrasshopperTarget(5,5,new Set());
      ok('fog · a fog goal sends Grasshoppers to the fog', _t&&isFog(_t[0],_t[1]), _t);
      const _ph=new Set(), _picks=[0,1,2].map(()=>autoGrasshopperTarget(5,5,_ph));
      ok('fog · a swarm spreads over different fog cells', new Set(_picks.map(t=>t&&t.join(','))).size===3, _picks);
      ok('fog · fog holds its stage while the fog goal is open', holdsStage(1,1));
      { const eo=editorObjectives; editorObjectives=[]; addObjective('fog');
        ok('fog goal · + Fog seeds its count from the board', editorObjectives[0].type==='clear'&&editorObjectives[0].obstacle==='fog'&&editorObjectives[0].count===3, editorObjectives[0]);
        const ser=serializeLevel();
        ok('fog · saves as contents "f"', ser.layers.contents[1][1]==='f'&&ser.layers.contents[2][1]==='f', ser.layers.contents.slice(0,3));
        reset(); loadLevelData(JSON.parse(JSON.stringify(ser)),1);
        ok('fog · loads back as fog', isFog(1,1)&&isFog(1,2)&&isFog(2,1)&&board[1][1].gem===null, fogs());
        ok('fog · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
        editorObjectives=eo; }
      playerMode=pm; playerGoals=pg;
    }
    // HONEY (Jed 2026-12-06): Desert Fog's creep rule under its own name and look — a separate
    // creeper kind (CREEPERS) with its own patches, goal and "lifted this move" set.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; delete cd.zeer; delete cd.zeerOf; cd.item=null; cd.pu=null; cd.wallE=null; cd.wallS=null; cd.source=null; cd.win=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=(r+2*c)%4; } flow.forEach(row=>row.fill('down')); Object.values(creepHits).forEach(h=>h.clear()); };
      const put=(r,c,k)=>{ board[r][c].gem=null; board[r][c].obs=k; };
      const cells=k=>{ const o=[]; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].obs===k)o.push(r+','+c); return o; };
      const turn=()=>{ const pl=playing; playing=true; fogMoveSeen=moves; moves++; const n=fogTurn(); playing=pl; return n; };
      const pm=playerMode, pg=playerGoals; playerMode=true;
      reset(); put(3,3,'honey'); playerGoals=[{kind:'honey',need:1,have:0,name:'honey'}];
      ok('honey · a honey cell is solid', isSolid(3,3));
      await fireDet('bomb',3,2);
      ok('honey · a Scarab blast covering it lifts it and ticks the honey goal', !isHoney(3,3)&&playerGoals[0].have===1, [board[3][3].obs,playerGoals[0].have]);
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; put(4,1,'honey');
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('honey · a match right beside it lifts it (soft, 1 hit)', !isHoney(4,1), board[4][1].obs);
      await wait(1500);
      await startPlayerLevel(1,false); await wait(45); playing=false; playerMode=true;
      reset(); put(3,3,'honey'); playerGoals=[{kind:'honey',need:1,have:0,name:'honey'}];
      const n1=turn();
      ok('honey · an untouched patch oozes into exactly one neighbouring cell, goal count UP', n1===1&&cells('honey').length===2&&playerGoals[0].need===2, [cells('honey'),playerGoals[0].need]);
      // its own rule: lifting HONEY freezes all honey, but not the fog (and vice versa)
      reset(); put(1,1,'honey'); put(5,5,'honey'); put(1,4,'fog'); playerGoals=[];
      creepHits.honey.add('9,9');                                  // this move lifted some honey
      turn();
      ok('honey · a move that lifts honey freezes EVERY honey patch…', cells('honey').length===2, cells('honey'));
      ok('honey · …while untouched fog still creeps (each creeper keeps its own rule)', cells('fog').length===2, cells('fog'));
      reset(); put(1,1,'honey'); put(5,5,'honey'); put(1,5,'fog'); put(5,1,'fog'); playerGoals=[];
      ok('honey · two honey + two fog patches: ONE new honey and ONE new fog per move', turn()===2&&cells('honey').length===3&&cells('fog').length===3, [cells('honey'),cells('fog')]);
      // FOG/HONEY GOALS READ THE BOARD (Jed 2026-12-06, Bugging L5: fireworks with fog left).
      { reset(); put(2,2,'fog'); put(4,4,'honey');
        const gf={kind:'fog',need:1,have:1,name:'fog'}, gh={kind:'honey',need:3,have:0,name:'honey'};
        playerGoals=[gf,gh];
        ok('goal · a fog goal whose count says "done" is NOT done while fog is still on the board', !goalDone(gf)&&gf.need===2, gf);
        board[2][2].obs=null; board[2][2].gem=0;
        ok('goal · …and IS done once the last fog cell is gone', goalDone(gf), gf);
        ok('goal · a honey goal\'s need = cleared + cells still on the board (stale count 3 → 1)', !goalDone(gh)&&gh.need===1, gh);
        // editor: painting / erasing fog moves the objective's count; it is written from the board
        const eo=editorObjectives; editorObjectives=[{type:'clear',obstacle:'fog',count:1},{type:'clear',obstacle:'honey',count:9}];
        put(1,1,'fog'); put(1,2,'fog'); put(1,3,'fog'); syncCreeperObjectives();
        ok('editor · painting 3 fog cells sets the fog goal to 3 (and honey to its 1 cell)', editorObjectives[0].count===3&&editorObjectives[1].count===1, editorObjectives);
        board[1][3].obs=null; board[1][3].gem=0; syncCreeperObjectives();
        ok('editor · erasing one drops it to 2', editorObjectives[0].count===2, editorObjectives[0]);
        board[1][2].obs=null; board[1][2].gem=0;
        const ser=serializeLevel(); const so=ser.objectives.find(o=>o.obstacle==='fog');
        ok('editor · the saved level carries the board count, not a stale one', so&&so.count===1, ser.objectives);
        editorObjectives=eo; playerGoals=[]; }
      // CREEP WAITS FOR TRUE REST (Jed 2026-12-06): a swapped Grasshopper that has not been aimed
      // yet means the move is still going — the board's quiet event must not creep fog or honey.
      { reset(); put(1,1,'fog'); put(5,5,'honey');
        const pl=playing, pmode=playerMode; playing=true; playerMode=false; fogMoveSeen=moves; moves++;
        window._pendingHopperChoose={r:3,c:3,excluded:new Set(),orthCells:[],chain:'test-pending'};
        boardQuiet();
        const held=cells('fog').length===1&&cells('honey').length===1;
        window._pendingHopperChoose=null;               // the hopper has flown and its cascade settled
        boardQuiet();
        const crept=cells('fog').length===2&&cells('honey').length===2;
        playing=pl; playerMode=pmode;
        ok('creep · a Grasshopper still waiting to be aimed holds fog AND honey still', held, [cells('fog'),cells('honey')]);
        ok('creep · …and they creep once the move truly comes to rest', crept, [cells('fog'),cells('honey')]); }
      reset(); put(1,1,'honey'); put(1,2,'honey'); put(2,1,'honey'); playerGoals=[{kind:'honey',need:3,have:0,name:'honey'}];
      const _t=autoGrasshopperTarget(5,5,new Set()); ok('honey · a honey goal sends Grasshoppers to the honey', _t&&isHoney(_t[0],_t[1]), _t);
      ok('honey · honey holds its stage while the honey goal is open', holdsStage(1,1));
      { const eo=editorObjectives; editorObjectives=[]; addObjective('honey');
        ok('honey goal · + Honey seeds its count from the board', editorObjectives[0].type==='clear'&&editorObjectives[0].obstacle==='honey'&&editorObjectives[0].count===3, editorObjectives[0]);
        const ser=serializeLevel();
        ok('honey · saves as contents "h"', ser.layers.contents[1][1]==='h'&&ser.layers.contents[2][1]==='h', ser.layers.contents.slice(0,3));
        reset(); loadLevelData(JSON.parse(JSON.stringify(ser)),1);
        ok('honey · loads back as honey', isHoney(1,1)&&isHoney(1,2)&&isHoney(2,1)&&board[1][1].gem===null, cells('honey'));
        ok('honey · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
        editorObjectives=eo; }
      playerMode=pm; playerGoals=pg;
    }
    // BUGGING L5 (Jed 2026-12-06): 3 fog + 3 honey. A Grasshopper made from the top-left 2×2 —
    // nowhere near either — must creep ONE fog and ONE honey, on EVERY run. The creep clock used
    // to keep the last run's move count, so after a restart the first move read as "no new move".
    {
      const fj=await (await fetch('/editor/tests/fixtures/bugging-l5.json?'+Date.now())).json();
      const cnt=k=>{ let n=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].obs===k)n++; return n; };
      const runs=[];
      for(let run=0;run<2;run++){
        curBundle={id:'__bug5',title:'bug5',levels:[fj],first_level:101}; startCommunityLevel(1); await wait(600);
        // PIN THE WHOLE BOARD (pattern indices into GEM_POOL): rows 0-1 set so one swap ((1,1)⇄(1,2))
        // makes a 2×2 of colour 0 and nothing else; every other row (2r+c+2)%5, which holds no match.
        // The refill is pinned too (Math.random=0.5 → pool index 2, which matches nothing it lands
        // beside) — a random refill could cascade beside a fog and lift it, a different outcome.
        const top=[[0,0,1,2,3,1,2,3,1,2,3],[0,1,0,3,2,3,1,2,3,1,2]];
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
          if(cd.gem!==null&&!cd.pu) cd.gem=GEM_POOL[r<2?top[r][c]:(2*r+c+2)%5]; }   // +2: row 2 must not repeat colour 0 under the square
        render();
        const rnd=Math.random; Math.random=()=>0.5;
        try{ playTap(1,1); playTap(1,2); await wait(2500); } finally { Math.random=rnd; }
        runs.push({gh:board[1][1].pu, fog:cnt('fog'), honey:cnt('honey')});
      }
      ok('bugging L5 · a Grasshopper made away from fog/honey creeps one of each (first run)', runs[0].gh==='helicopter'&&runs[0].fog===4&&runs[0].honey===4, runs[0]);
      ok('bugging L5 · …and again after a RESTART (the creep clock rewinds with the move count)', runs[1].gh==='helicopter'&&runs[1].fog===4&&runs[1].honey===4, runs[1]);
      playing=false; curBundle=null;
    }
    // EDITOR "RANDOM" (Jed 2026-12-06, found chasing the Akashic Beverages L65 report): it wrote a
    // gem into EVERY cell, so tires, Ankhs, crates, fog, honey, holes and Empty cells all carried
    // a hidden gem the save never recorded — ▶ Play then matched and hinted through them.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const pm=playerMode; playerMode=false;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=0; delete cd.zeer; delete cd.zeerOf; }
      const noGem=[[0,0,cd=>{cd.active=false;}],[0,1,cd=>{cd.item='tire2';}],[0,2,cd=>{cd.item='key';}],[0,3,cd=>{cd.obs='crate1';}],
                   [0,4,cd=>{cd.obs='fog';}],[0,5,cd=>{cd.obs='honey';}],[1,0,cd=>{cd.startEmpty=true;}],[1,1,cd=>{cd.item='egg';cd.obs='leaf1';}]];
      noGem.forEach(([r,c,f])=>{ f(board[r][c]); board[r][c].gem=3; });   // each starts with a hidden gem already under it
      board[2][2].obs='bind1'; board[2][3].obs='natron2'; board[2][4].obs='leaf1';   // overlays sit OVER a gem: these keep one
      doRandom();
      const hidden=noGem.filter(([r,c])=>board[r][c].gem!==null).map(([r,c])=>r+','+c);
      ok('editor Random · no gem is left under a hole, tire, Ankh, egg, crate, fog, honey or Empty cell', hidden.length===0, hidden);
      ok('editor Random · what was painted there is untouched',
         !board[0][0].active&&board[0][1].item==='tire2'&&board[0][2].item==='key'&&board[0][3].obs==='crate1'&&board[0][4].obs==='fog'&&board[0][5].obs==='honey'&&board[1][0].startEmpty&&board[1][1].item==='egg');
      let bare=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(gemCell(r,c)&&board[r][c].gem===null)bare++;
      ok('editor Random · every cell that holds a gem gets one (chained, Natron and leaf cells included)', bare===0&&board[2][2].gem!==null&&board[2][3].gem!==null&&board[2][4].gem!==null, bare);
      ok('editor Random · the board it leaves has no match on it', find3().length===0&&find2x2().length===0, find3().length);
      undoQ.length=0; playerMode=pm;
    }
    // SPAWN VEIL (Jed 2026-12-06, Akashic Beverages L68): two arms start back-to-back across a
    // one-cell hole and flow AWAY from each other. A source's queue is staged straight back
    // behind it, so the right arm's waiting gems sat on the LEFT arm's cells — and were drawn
    // sliding left-to-right across cells that flow right-to-left. A spawn is unseen until it
    // reaches its own entry.
    {
      const fj=await (await fetch('/editor/tests/fixtures/back-to-back-arms.json?'+Date.now())).json();
      curBundle={id:'__arms',title:'arms',levels:[fj],first_level:101}; startCommunityLevel(1); await wait(900);
      for(const c of [6,7,8,9]) board[8][c].gem=null;            // open the right arm's bottom row: its queue goes 2 deep
      const mv=gravityWithMap(), plan=fallFlightPlan(mv);
      const deep=mv.filter(m=>m.isNew&&m.lead>=2);
      ok('spawn veil · the case exists: a queued gem is staged on the OTHER arm\'s cell', deep.length>0&&deep.every(m=>m.fc<5&&board[m.fr][m.fc].active), deep.map(m=>[m.fr,m.fc,m.lead]));
      ok('spawn veil · the flight plan hides every cell of a spawn\'s approach (veil = lead − 1)', plan.filter(p=>p.move.isNew).every(p=>p.veil===p.move.lead-1), plan.filter(p=>p.move.isNew).map(p=>[p.move.lead,p.veil]));
      ok('spawn veil · a gem that merely falls has no veil', plan.filter(p=>!p.move.isNew).every(p=>p.veil===0));
      // …and on screen: sample every frame of the real animation over the LEFT arm's bottom cells
      const box=(r,c)=>document.querySelector(`[data-r="${r}"][data-c="${c}"]`).getBoundingClientRect();
      const leftArm=[[7,2],[7,3],[7,4],[8,1],[8,2],[8,3],[8,4]].map(([r,c])=>box(r,c));
      const over=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>3&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>3;
      let shown=0, unseen=0, emerged=0, fin=false;
      (function samp(){
        document.querySelectorAll('#fly-layer > div').forEach(f=>{
          if(f.style.clipPath&&f.style.clipPath!=='none')emerged++;                 // partly across its entry's edge
          if(leftArm.some(l=>over(f.getBoundingClientRect(),l))){ if(f.style.visibility==='hidden')unseen++; else shown++; } });
        if(!fin)requestAnimationFrame(samp); })();
      await new Promise(res=>animateFall(mv,res)); fin=true;
      ok('spawn veil · no right-arm gem is ever drawn over the left arm', shown===0&&unseen>0, {shown,unseen});
      ok('spawn veil · the gem emerges from its entry\'s edge, then lands fully visible',
         emerged>0&&[...document.querySelectorAll('.gem-inner')].every(e=>e.style.visibility!=='hidden')&&!document.querySelector('#fly-layer > div'), emerged);
      playing=false; curBundle=null;
    }
    await startPlayerLevel(1,false); await wait(45);

    // TIRES (Jed 2026-10-10/12): 1-3 HP items (tire1/2/3) that FLOW like gems, slide aside in a
    // swap like keys, never match; detonations AND adjacent matches (like crates) take one HP per
    // hit, gone at 0 (cell cleared).
    // A Dragonfly beam STOPS at the first tire on each arm; that tire takes the hit.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      const reset=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.active=true; cd.obs=null; cd.item=null; cd.pu=null; cd.wallE=null; cd.wallS=null; cd.source=null; cd.win=null; cd.gen=null; cd.startEmpty=false; cd.sub=null; cd.gem=(r+2*c)%4; } flow.forEach(row=>row.fill('down')); };
      const tire=(r,c,hp)=>{ board[r][c].gem=null; board[r][c].item='tire'+hp; };
      const tires=()=>{ let n=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(isTire(r,c))n++; return n; };
      // 1. the beam stops AT the first tire: it takes one hit, the gems behind it are shielded
      reset(); tire(3,3,2); const behind=[]; for(let r=4;r<R;r++) behind.push(board[r][3].gem);
      ok('tire · a V-beam\'s reach ends at the first tire', dragonflyCells(0,3,'v').every(([r])=>r<=3)&&dragonflyCells(0,3,'v').some(([r])=>r===3));
      await fireDet('rocket_v',0,3);
      ok('tire · the tire the beam hits loses ONE hit point (2 → 1)', board[3][3].item==='tire1', board[3][3].item);
      ok('tire · the gems behind it are shielded', [...Array(R-4).keys()].every(i=>board[4+i][3].gem===behind[i]), behind);
      ok('tire · the gems in front of it are cleared', board[1][3].gem===null&&board[2][3].gem===null, [board[1][3].gem,board[2][3].gem]);
      // ...each arm independently: an H-beam from the middle stops at a tire on EACH side
      reset(); tire(2,1,1); tire(2,5,1); const far=[board[2][0].gem,board[2][6]&&board[2][6].gem];
      await fireDet('rocket_h',2,3);
      ok('tire · each beam arm stops at its own first tire (both 1-HP tires gone)', !isTire(2,1)&&!isTire(2,5), [board[2][1].item,board[2][5].item]);
      ok('tire · ...and the cells past them on both sides survive', board[2][0].gem===far[0]&&(C<7||board[2][6].gem===far[1]), [board[2][0].gem,C>6&&board[2][6].gem]);
      // 2. a Scarab ringed by eight 1-HP tires removes all eight; a 3-HP tire steps down to 2
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++) if(dr||dc) tire(3+dr,3+dc,1);
      await fireDet('bomb',3,3);
      ok('tire · a Scarab surrounded by 8 tires removes all 8', tires()===0, tires());
      reset(); tire(3,4,3); await fireDet('bomb',3,3);
      ok('tire · a hit turns a 3-HP tire into a 2-HP tire', board[3][4].item==='tire2', board[3][4].item);
      // 3. a match beside a tire splashes it one HP, like a crate (never across a barrier)
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; tire(2,1,1); tire(4,1,1);   // one above, one below the match
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('tire · a match beside 1-HP tires clears them, same as crates', tires()===0, tires()+' tires left');
      await wait(1500);
      await startPlayerLevel(1,false); await wait(45); playing=false;   // a fresh board: the last cascade may still be landing
      reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; tire(4,1,3);
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('tire · a match takes exactly ONE hit off an adjacent 3-HP tire', board[4][1].item==='tire2', board[4][1].item);
      await wait(1500);
      await startPlayerLevel(1,false); await wait(45); playing=false;
      reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=board[3][2].gem=4; tire(4,1,2); board[3][1].wallS='unbreakable';
      resolve(findPatterns(3,1,3,1),3,1,JSON.parse(JSON.stringify(board)),3,1,Motion.newChain('test'));
      ok('tire · ...but never through a barrier', board[4][1].item==='tire2', board[4][1].item);
      await wait(1500);
      // ...but a tire SLIDES ASIDE like a key (Jed 2026-10-12): swapping it with a gem can make the match
      await startPlayerLevel(1,false); await wait(45); playing=false; reset(); for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
      board[3][0].gem=board[3][1].gem=4; tire(3,2,2); board[2][2].gem=4;     // swap R2C2 ⇄ R3C2 → 4 4 4 on row 3
      const hm=enumerateHintMoves();
      ok('tire · swapping a tire with a gem is a move when it makes a match', hm.some(m=>m.swap.length===2&&m.swap[0][0]===2&&m.swap[0][1]===2&&m.swap[1][0]===3&&m.swap[1][1]===2), hm.length);
      // a Grasshopper may land on a tire
      choosingGrasshopper={r:0,c:0,excluded:new Set(),orthCells:[]}; render();
      const pick=document.querySelector('#board [data-r="3"][data-c="2"]');
      ok('tire · a tire is a legal Grasshopper landing', !!pick&&pick.classList.contains('hopper-pick'), pick&&pick.className);
      choosingGrasshopper=null; render();
      // a KEY goal sends cascade Grasshoppers down the key's path — at its tires first (Akashic Window L6)
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      { const pm=playerMode, pg=playerGoals; playerMode=true; playerGoals=[{kind:'key',need:3,have:0,name:'key'}];
        board[0][4].gem=null; board[0][4].item='key';
        tire(3,4,3); tire(5,4,1); tire(4,1,1);                       // R4C1 is NOT on the key's path
        const t1=autoGrasshopperTarget(2,1);
        ok('hopper · key goal: targets the weakest tire IN the key\'s path, not the key', t1&&t1[0]===5&&t1[1]===4, t1);
        board[3][4].item=null; board[3][4].gem=0; board[5][4].item=null; board[5][4].gem=1;
        const t2=autoGrasshopperTarget(2,1);
        ok('hopper · key goal, nothing in the way: clears a cell in the key\'s column (the key drops)', t2&&t2[1]===4&&t2[0]>0, t2);
        playerMode=pm; playerGoals=pg; }
      // a CLEAR-TIRES goal (Jed 2026-10-12: "Tires must definitely be Goals"): only a tire that is GONE counts
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      { const pm=playerMode, pg=playerGoals; playerMode=true; playerGoals=[{kind:'tire',need:3,have:0,name:'tire'}];
        tire(2,2,1); tire(2,4,1); tire(3,3,2);
        await fireDet('bomb',2,3);                                    // 3×3 round R2C3: all three take a hit
        ok('tire goal · a destroyed tire counts, a dented one does not (2 of 3)', playerGoals[0].have===2, playerGoals[0].have);
        const t=autoGrasshopperTarget(0,0);
        ok('tire goal · a cascade Grasshopper hunts the remaining tire', t&&t[0]===3&&t[1]===3, t);
        playerMode=pm; playerGoals=pg; }
      { const eo=editorObjectives; editorObjectives=[]; addObjective('tire');
        ok('tire goal · + Tire seeds its count from the board', editorObjectives[0].type==='clear'&&editorObjectives[0].obstacle==='tire'&&editorObjectives[0].count===tires(), editorObjectives[0]);
        const ser=serializeLevel();
        ok('tire goal · saves as {type:"clear", obstacle:"tire"}', ser.objectives.some(o=>o.type==='clear'&&o.obstacle==='tire'), ser.objectives);
        editorObjectives=eo; renderObjectives(); }
      // HIT-ONLY GOALS FIRST (Jed 2026-11-27, Akashic Window L4): with crates AND clover to do, a cascade
      // Grasshopper goes for a crate even though clover has more left — clover spreads by itself.
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      { const pm=playerMode, pg=playerGoals; playerMode=true;
        playerGoals=[{kind:'plant',need:50,have:0,name:'clover'},{kind:'crate',need:2,have:0,name:'crate'}];
        board[4][6].gem=null; board[4][6].obs='crate1';
        const t=autoGrasshopperTarget(0,0);
        ok('hopper · crates + clover: it goes for the crate, not the bigger clover count', t&&t[0]===4&&t[1]===6, t);
        playerGoals[1].have=2;                                         // crates done → clover again
        const t2=autoGrasshopperTarget(0,0);
        ok('hopper · ...and once the crates are done, back to clover', t2&&!(t2[0]===4&&t2[1]===6)&&board[t2[0]][t2[1]].sub!=='clover', t2);
        playerMode=pm; playerGoals=pg; }
      // LEAVES HOLD THEIR GEM (Jed 2026-11-27): a gem under a leaf never joins a match; a chained one still does.
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      { for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
        board[2][3].gem=board[3][3].gem=board[4][3].gem=4; board[4][3].obs='leaf2';
        ok('leaf · two gems above a leafed gem of the same colour are NOT a match', !find3().some(([r,c])=>c===3&&r>=2&&r<=4), find3());
        ok('leaf · ...and no pattern forms through it', !findPatterns(3,3,3,3).some(p=>p.cells.some(([r,c])=>r===4&&c===3)));
        board[4][3].obs='bind1';
        ok('leaf · a CHAINED gem in the same spot still matches (that is how a chain breaks)', find3().some(([r,c])=>r===4&&c===3), find3());
        board[4][3].obs='leaf1'; board[2][3].gem=1;
        board[4][1].gem=board[4][2].gem=4;                              // 4 4 [4 under leaf] across row 4
        ok('leaf · a leafed gem can\'t complete a row either', !find3().some(([r,c])=>r===4), find3());
        board[4][3].obs=null; }
      // Ball + power-up combo: a chosen-colour gem under a leaf is hit, not converted.
      await startPlayerLevel(1,false); await wait(45); playing=false; reset();
      { for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem===4) board[r][c].gem=0;
        board[1][1].gem=4; board[5][5].gem=4; board[5][5].obs='leaf2';
        const lc=rainbowCells(4).length;
        playing=true;
        comboConvertAndDetonate({r:0,c:0,convertTo:'bomb'},4);
        await wait(250*(lc+2));                                         // the laser sweep: ~110ms a tile
        ok('leaf · Ball+PU combo never turns a leafed gem into a power-up', board[5][5].pu!=='bomb'&&board[5][5].obs==='leaf1', {pu:board[5][5].pu,obs:board[5][5].obs});
        await wait(2500); playing=false; }
      // 4. a tire FLOWS like a gem: falls straight, slides round a hole, never leaves at the bottom like a key
      reset(); tire(2,3,2); board[3][3].gem=null; board[4][3].gem=null;
      gravityWithMap();
      ok('tire · it falls into the empty cells below it, HP intact', board[4][3].item==='tire2'&&!isTire(2,3), [board[2][3].item,board[3][3].item,board[4][3].item]);
      // hole at R3C3, empty R4C3 below it: the donors are R3C2 (a resting tire) and R3C4 (an egg — static, never
      // donates; was an ankh until ankhs started slipping, 2026-11-28)
      reset(); board[3][3].active=false; board[3][3].gem=null; board[4][3].gem=null; tire(3,2,1); board[3][4].gem=null; board[3][4].item='egg'; board[3][4].obs='leaf1';
      gravityWithMap();
      ok('tire · a resting tire slides diagonally round a hole, like a gem', board[4][3].item==='tire1'&&!isTire(3,2), [board[3][2].item,board[4][3].item]);
      // ANKHS SLIP-FILL (Jed 2026-11-28): an ankh resting on a crate slides diagonally into the
      // empty cell beside the crate when nothing can feed that cell straight down.
      reset(); board[1][3].active=false; board[1][4].active=false;   // holes above the empty cell (and its far diagonal)
      board[2][2].gem=null; board[2][2].obs='crate1';                 // the crate
      board[1][2].gem=null; board[1][2].item='key';                   // the ankh sitting on it
      board[2][3].gem=null;                                           // the empty cell beside the crate
      gravityWithMap();
      ok('ankh · resting on a crate, it slip-fills the empty cell beside the crate', board[2][3].item==='key'&&board[1][2].item!=='key', {to:board[2][3].item,from:board[1][2].item});
      reset(); board[1][3].active=false; board[1][4].active=false;
      board[2][2].gem=null; board[2][2].obs='crate1'; board[1][2].gem=null; board[1][2].item='egg'; board[1][2].obs='leaf1'; board[2][3].gem=null;
      gravityWithMap();
      ok('egg · ...but an egg (static) never slips', board[1][2].item==='egg'&&board[2][3].item!=='egg', {to:board[2][3].item,from:board[1][2].item});
      reset(); tire(R-1,3,1);
      collectExitedKeys();
      ok('tire · a tire at the bottom edge stays (only keys are collected there)', isTire(R-1,3), board[R-1][3].item);
      // 5. save round-trip: Contents 't', HP > 1 in props.contents
      await startPlayerLevel(1,false); await wait(45); playing=false;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(isTire(r,c)) board[r][c].item=null;
      tire(1,1,1); tire(2,2,3);
      const ser=serializeLevel();
      ok('tire · saves as Contents "t", HP 3 in props.contents', ser.layers.contents[1][1]==='t'&&ser.layers.contents[2][2]==='t'&&((ser.props.contents||{}).R2C2||{}).hp===3&&!((ser.props.contents||{}).R1C1), ser.props.contents);
      loadLevelData(JSON.parse(JSON.stringify(ser)),1);
      ok('tire · loads back with its HP', board[1][1].item==='tire1'&&board[2][2].item==='tire3', [board[1][1].item,board[2][2].item]);
      ok('tire · serialize→load→serialize is a fixed point', JSON.stringify(serializeLevel())===JSON.stringify(ser), 'diverged');
    }
    await startPlayerLevel(1,false); await wait(45);

    // NO CLOVER UNDER AN EGG (Jed 2026-10-07, Akashic Window L5): a clear touching clover
    // plants its whole set EXCEPT egg cells; once the egg is collected the cell plants normally.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    {
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.sub=null; cd.item=null; cd.obs=null; }
      board[1][1].sub='clover';                                   // the set touches clover here
      board[1][2].item='egg'; board[1][2].obs='leaf2';          // an egg under a 2-hit leaf
      const set=[[1,1],[1,2],[1,3],[2,2]];
      plantClover(set);
      ok('clover · a clover-touching clear plants its set but NOT the egg cell',
         board[1][3].sub==='clover'&&board[2][2].sub==='clover'&&board[1][2].sub!=='clover', set.map(([r,c])=>board[r][c].sub));
      plantClover(set,true);
      ok('clover · forced plants (charged blasts, hopper landings) skip egg cells too', board[1][2].sub!=='clover', board[1][2].sub);
      board[1][2].item=null; board[1][2].obs=null;                // egg collected
      plantClover(set);
      ok('clover · once the egg is gone, the cell plants like any other', board[1][2].sub==='clover', board[1][2].sub);
    }

    // ═══ 3. CLOVER RULES (blank canvas, V-rocket = column) ═════════════════════
    const col=3, colClover=()=>[...Array(R).keys()].filter(r=>board[r][col].sub==='clover').length;
    await startPlayerLevel(14,false); await wait(45); // 8x7 rectangle canvas
    // 3a. double-tap in place, no clover in line -> plants nothing
    wipe(); board[3][col].gem=null; board[3][col].pu='rocket_v'; board[3][col].puClover=false;
    await fireDet('rocket_v',3,col); ok('clover · double-tap-in-place on bare, no clover crossed → 0', colClover()===0, colClover());
    // 3b. UNCHARGED beam crossing a MID-PATH clover seed plants the cells BEYOND
    // it (project_clover_model directional exception, piece 3): fire row3, seed at
    // row6 → the down-beam crosses row6 and keeps going, so it plants row7. The
    // up-beam and rows 4-5 (before the seed) stay bare → column holds row6+row7.
    wipe(); board[6][col].sub='clover'; board[3][col].gem=null; board[3][col].pu='rocket_v'; board[3][col].puClover=false;
    await fireDet('rocket_v',3,col); ok('clover · uncharged beam crossing a mid-path seed plants BEYOND it (row6+row7)', colClover()===2, colClover());
    // 3c. dragged off clover -> charged -> plants line even with origin ground stripped
    wipe(); board[3][col].sub='clover'; board[3][col].gem=null; board[3][col].pu='rocket_v';
    (()=>{ const sr=3,sc=col,r=4,cc=col; for(const k of ['gem','pu','item']){const t=board[sr][sc][k];board[sr][sc][k]=board[r][cc][k];board[r][cc][k]=t;}
      board[r][cc].puClover=!!board[r][cc].pu&&board[sr][sc].sub==='clover'; board[sr][sc].puClover=!!board[sr][sc].pu&&board[r][cc].sub==='clover'; })();
    const dragCharge=board[4][col].puClover===true; board[3][col].sub=null;
    await fireDet('rocket_v',4,col); ok('clover · dragged-off-clover charges the PU', dragCharge, dragCharge);
    ok('clover · charged PU plants its whole line (bare ground)', colClover()===R, colClover());
    // 3d. chain-caught (never dragged) bare -> plants nothing
    wipe(); board[3][col].gem=null; board[3][col].pu='rocket_v'; board[3][col].puClover=false;
    await fireDet('rocket_v',3,col); ok('clover · chain-caught bare PU → 0', colClover()===0, colClover());
    // 3e. in-place ON a clover cell -> CHARGED (project_clover_model: on-clover
    // takeoff now charges too, revising aac80b1's drag-off-ONLY rule; keyed off the
    // cell's REAL substrate, so a match-born PU on bare ground stays uncharged — 3a)
    // -> plants its WHOLE line. This is the double-tap-on-clover reversal.
    wipe(); board[3][col].sub='clover'; board[3][col].gem=null; board[3][col].pu='rocket_v'; board[3][col].puClover=false;
    await fireDet('rocket_v',3,col); ok('clover · in-place ON a clover cell charges → whole line planted', colClover()===R, colClover());
    // 3f. clover at an arm's TERMINUS (nothing beyond) plants nothing — the
    // original L7 case. Fire row3, seed at the bottom terminus (row R-1): the
    // down-beam ends ON the seed with nothing past it; the up-beam crosses none.
    wipe(); board[R-1][col].sub='clover'; board[3][col].gem=null; board[3][col].pu='rocket_v'; board[3][col].puClover=false;
    await fireDet('rocket_v',3,col); ok('clover · uncharged beam ending ON a seed (terminus) plants nothing new', colClover()===1, colClover());

    // ═══ 4. GEM SPLASH FROM AN AKASHA BALL (Jed 2026-11-29, reversing 2026-10-10) ════
    // A gem the Ball sweeps away beside a crate cracks it exactly as a match would — ONE hit
    // per crate per event, however many of its neighbours the Ball took.
    await startPlayerLevel(14,false); await wait(60); wipe(GEM_POOL[1]);
    // crate at (4,4); only its 4 neighbors are the Ball's target color — the Ball clears all 4
    board[4][4].obs='crate2'; board[4][4].gem=null;
    for(const [r,c] of [[3,4],[5,4],[4,3],[4,5]]) board[r][c].gem=GEM_POOL[0];
    await fireDet('rainbow',0,0,{color:GEM_POOL[0]});
    ok('crate · a Ball clearing every neighbour cracks the crate exactly once', board[4][4].obs==='crate1', board[4][4].obs);

    // ═══ 5. SWAP RULES ════════════════════════════════════════════════════════
    // key is swappable (guard admits item==='key')
    await startPlayerLevel(14,false); await wait(45); wipe();
    const guardAdmitsKey=(cd=>!(!cd.active||(cd.gem===null&&!cd.pu&&cd.item!=='key')))(( ()=>{board[2][2].gem=null;board[2][2].item='key';return board[2][2];})());
    ok('swap · key cell is selectable', guardAdmitsKey, guardAdmitsKey);
    // gem slides into empty active cell to make a match (yellow V-3)
    wipe(GEM_POOL[1]); const Y=GEM_POOL[0]; board[4][3].gem=null; board[3][3].gem=Y; board[2][3].gem=Y; board[4][4].gem=Y;
    (()=>{ const t=board[4][4].gem;board[4][4].gem=board[4][3].gem;board[4][3].gem=t; })(); // slide (4,4)→(4,3)
    ok('swap · gem slides into empty active cell to complete a match', find3().some(([r,c])=>r===4&&c===3), 'no match at gap');

    // ═══ 6. AUTO-SHUFFLE ══════════════════════════════════════════════════════
    await startPlayerLevel(14,false); await wait(45);
    const three=[GEM_POOL[0],GEM_POOL[1],GEM_POOL[2]];
    for(let r=0;r<R;r++)for(let c=0;c<C;c++){ board[r][c].active=true;board[r][c].obs=null;board[r][c].item=null;board[r][c].pu=null;board[r][c].startEmpty=false;board[r][c].sub=null;board[r][c].gem=three[(r+c)%3]; }
    ok('shuffle · genuine deadlock detected (no move)', !hasValidMove(), 'hasValidMove true on deadlock');
    playerMode=true; Motion.releaseAll(); maybeShuffle();
    ok('shuffle · escapes deadlock → has-move + no-match', hasValidMove()&&find3().length===0, 'still stuck');
    // no-op when a move exists
    await startPlayerLevel(2,false); await wait(45);
    const snap=board.map(row=>row.map(x=>x.gem)); maybeShuffle();
    let changed=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem!==snap[r][c])changed++;
    ok('shuffle · no-op when a move already exists', changed===0, changed+' cells changed');

    // ═══ 6b. DRILL WALKER (travel rule B) ══════════════════════════════════════
    // Six drills ride ONE direction-agnostic walker. These pin the rule Jed
    // ruled on: bore FROM the cell along the given directions ONLY; a breakable
    // takes its hit and the bore CONTINUES; an unbreakable (a hole) stops that
    // arm dead. Also pins the 8-direction capability the diagonal Grasshopper
    // will need, so nobody narrows DIR8 back to 4 without a red light here.
    await startPlayerLevel(14,false); await wait(45); wipe();
    const key=(cs)=>new Set(cs.map(([r,c])=>r+','+c));
    // 6b-i. single direction bores ONE way only
    let d=drillCells(4,4,['r']);
    ok('drill · right-only never bores left', d.every(([r,c])=>r===4&&c>=4), d.filter(([r,c])=>c<4));
    ok('drill · right-only reaches the board edge on a clear row', d.length===C-4, d.length+' of '+(C-4));
    ok('drill · includes its own impact point', key(d).has('4,4'), [...key(d)].slice(0,3));
    // 6b-ii. the four single directions are mutually exclusive
    const dl=drillCells(4,4,['l']), du=drillCells(4,4,['u']), dd=drillCells(4,4,['d']);
    ok('drill · left-only never bores right', dl.every(([r,c])=>r===4&&c<=4), dl.filter(([r,c])=>c>4));
    ok('drill · up-only never bores down',    du.every(([r,c])=>c===4&&r<=4), du.filter(([r,c])=>r>4));
    ok('drill · down-only never bores up',    dd.every(([r,c])=>c===4&&r>=4), dd.filter(([r,c])=>r<4));
    // 6b-iii. bidirectional = the union of its two arms (Horizon/Ascension)
    const dh=drillCells(4,4,['l','r']);
    ok('drill · bidirectional H = both arms, whole row', key(dh).size===C, key(dh).size+' of '+C);
    // 6b-iv. TRAVEL RULE B — a BREAKABLE is bored THROUGH (crate at (4,6) does not stop it)
    wipe(); board[4][6].obs='crate1'; board[4][6].gem=null;
    d=drillCells(4,4,['r']);
    ok('drill · travel B: bores THROUGH a breakable crate', key(d).has('4,7')||C<8, [...key(d)].join(' '));
    // 6b-v. TRAVEL RULE B — an UNBREAKABLE (inactive hole) stops the arm dead
    wipe(); board[4][6].active=false;
    d=drillCells(4,4,['r']);
    ok('drill · travel B: a hole stops the bore', !key(d).has('4,7')&&key(d).has('4,5'), [...key(d)].join(' '));
    ok('drill · never returns an inactive cell', d.every(([r,c])=>board[r][c].active), d.filter(([r,c])=>!board[r][c].active));
    // 6b-vi. all 8 directions exist — the diagonal Grasshopper's foundation
    wipe();
    ok('drill · DIR8 carries all four diagonals', ['ne','nw','se','sw'].every(k=>DIR8[k]), Object.keys(DIR8));
    const dx=drillCells(4,4,['ne','nw','se','sw']);
    ok('drill · diagonal set bores diagonally only', dx.every(([r,c])=>r===4&&c===4||Math.abs(r-4)===Math.abs(c-4)), dx.slice(0,4));
    // Diagonals can only ever touch ONE checkerboard parity — the property that
    // makes the die-five Grasshopper a different tool from the Akashic Cross.
    ok('drill · diagonals preserve (r+c) parity', dx.every(([r,c])=>((r+c)%2+2)%2===((4+4)%2+2)%2), dx.filter(([r,c])=>(r+c)%2!==0).slice(0,3));
    // 6b-vii. every catalog booster resolves (no drill ships without directions)
    ok('drill · every BOOSTERS entry has a known id + valid dirs', BOOSTERS.every(b=>b.id&&(!b.dirs||b.dirs.every(k=>DIR8[k]))), BOOSTERS.map(b=>b.id));
    ok('drill · catalog is ungated (no intro levels remain)', BOOSTERS.every(b=>b.intro===undefined), BOOSTERS.filter(b=>b.intro!==undefined));
    // No booster ships nameless or iconless in ANY language — the lesson from the
    // goal-icon bug that had to be fixed in four places (Session 24). A missing
    // i18n key renders as the raw key; a missing icon silently renders a padlock,
    // which reads to the player as "locked" rather than "we forgot".
    ['en','ko','es'].forEach(lg=>{
      const miss=BOOSTERS.filter(b=>!(window.I18N&&I18N[lg]&&I18N[lg]['booster_'+b.id]));
      ok('drill · every booster is named in '+lg, miss.length===0, miss.map(b=>b.id));
    });
    const noArt=BOOSTERS.filter(b=>/<svg/.test(boosterSVG(b.id,40))===false||boosterSVG(b.id,40)===padlockSVG(40));
    ok('drill · every booster renders real art (never a fallback padlock)', noArt.length===0, noArt.map(b=>b.id));
    // The four diagonals are each represented exactly once — the roster Jed set.
    ok('drill · all four diagonals are in the catalog', ['ne','nw','se','sw'].every(d=>BOOSTERS.some(b=>b.dirs&&b.dirs[0]===d)), BOOSTERS.map(b=>b.dirs&&b.dirs.join('')));

    // AKASHIC SHUFFLE (Jed 2026-10-13): 2nd in the list, right under Target; one tap reshuffles —
    // no target, no move spent, counted as a booster use.
    ok('shuffle booster · sits right below Target', BOOSTERS[0].id==='jackhammer'&&BOOSTERS[1].id==='shuffle', BOOSTERS.slice(0,3).map(b=>b.id));
    for(let i=0;i<60&&_shuffling;i++) await wait(100);          // an earlier test's shuffle may still be on screen (a tap then is ignored, by design)
    await startPlayerLevel(1,false); await wait(45); Motion.releaseAll();
    { const before=JSON.stringify(board.map(row=>row.map(cd=>cd.gem))), mv=moves, bc=window.runBoosterCount;
      armBooster('shuffle');
      ok('shuffle booster · one tap reshuffles the board (nothing to aim)', JSON.stringify(board.map(row=>row.map(cd=>cd.gem)))!==before&&armedBooster===null);
      ok('shuffle booster · costs no move and counts as a booster use', moves===mv&&window.runBoosterCount===bc+1, {moves:moves-mv,used:window.runBoosterCount-bc});
      ok('shuffle booster · leaves a board with a move and no ready-made match', hasValidMove()&&find3().length===0);
      await wait(2800); }

    // GEM GOAL COLOUR (Jed 2026-10-15: "it always selects the yellow diamond"): the chooser is a
    // full-width row of all six gems, and clicking one sets the goal's colour; a 2nd + Gem goal
    // starts on a colour that isn't a goal yet.
    { const eo=editorObjectives; editorObjectives=[]; addObjective('gem'); addObjective('gem');
      const cols=editorObjectives.map(o=>o.gem);
      ok('gem goal · a second + Gem starts on a different colour', cols.length===2&&cols[0]!==cols[1], cols);
      const sw=document.querySelectorAll('#objlist .objrow')[0]?.querySelectorAll('.gpick span');
      ok('gem goal · every gem goal shows all six colours to pick from', !!sw&&sw.length===6, sw&&sw.length);
      const red=[...sw].find((s,i)=>i===0); red&&red.click();
      ok('gem goal · clicking a gem sets that goal\'s colour', editorObjectives[0].gem==='red', editorObjectives[0].gem);
      const gp=document.querySelector('#objlist .gpick'), fb=gp&&getComputedStyle(gp).flexBasis;
      ok('gem goal · the picker gets its own full-width line (never squeezed to a sliver)', fb==='100%', fb);
      editorObjectives=eo; renderObjectives(); }

    // STACKED TALL LEVELS (Jed 2026-10-21, portrait L23): the tall camera follows a key DOWN only
    // if that key is joined to the current view — a lower zone's own keys, behind a row of holes,
    // must not pull the camera there on load. Windows count as joins.
    await startPlayerLevel(1,false); await wait(45); playing=false;
    { for(let c=0;c<C;c++) board[3][c].active=false;                  // a full row of holes splits the board
      const reach=viewReach(0,2);
      ok('stacked · cells beyond a full row of holes are NOT joined to the view', !reach.has('4,0')&&!reach.has((R-1)+','+(C-1))&&reach.has('2,0'), [...reach].length);
      board[2][0].source='winExit'; board[2][0].win=7; board[4][0].source='winEntry'; board[4][0].win=7;
      ok('stacked · ...but a window through the holes joins them', viewReach(0,2).has((R-1)+',0'));
      board[2][0].source=null; board[4][0].source=null; }
    // ...and only residents a goal is asking for hold a stage (portrait L23: a key level whose
    // crates are scenery must pan once its keys are out)
    { const pg=playerGoals; board[2][2].active=true; board[2][2].obs='crate1'; board[2][2].item=null;
      playerGoals=[{kind:'key',need:6,have:3}];
      ok('stage · a crate does NOT hold a stage on a key-only level', !holdsStage(2,2));
      playerGoals=[{kind:'crate',need:2,have:0}];
      ok('stage · ...but does when crates are a goal', holdsStage(2,2));
      playerGoals=[];
      ok('stage · ...and with no goals at all, every resident holds (old behaviour)', holdsStage(2,2));
      board[2][2].obs=null; playerGoals=pg; }
    await startPlayerLevel(1,false); await wait(45);

    // ═══ 6c. EDITOR — NO SILENT DEAD ENDS, NO UNRECOVERABLE WIPES ══════════════
    // Jed 2026-08-25, painting a 9x11 serpentine: picking the Flow layer left
    // flowMode on a preset, so every click silently did nothing. That was the
    // THIRD instance of the same disease (Obstacle tab + Base brush, Session 24).
    // A layer you can select but not paint on must never be reachable — assert it
    // for EVERY layer, so the next one added can't quietly repeat this.
    await startPlayerLevel(14,false); await wait(45); playing=false;
    // Each layer is forced into a state the paint MUST change, so the check can't
    // false-pass (or false-FAIL) on whatever the cell happened to already hold —
    // painting gem-0 onto a cell that already holds gem 0 proves nothing.
    const layerPaints={};
    setLayer('base'); setBase('active'); board[2][2].active=false;
    paintCell(2,2); layerPaints.base=board[2][2].active===true;
    setLayer('tile'); selBrush={type:'gem',id:0}; board[2][2].gem=1;
    paintCell(2,2); layerPaints.tile=board[2][2].gem===0;
    setFlowBrush('up'); flow[2][2]='down';            // setFlowBrush also engages the Flow layer
    paintCell(2,2); layerPaints.flow=flow[2][2]==='up';
    ok('editor · every selectable layer actually paints on click', Object.values(layerPaints).every(Boolean), layerPaints);
    // Same rule one level up: a TOOL you can select must change the cell you click.
    // Fill and Mirror were removed 2026-08-27 because they only ever acted under a
    // gem brush — editing the one thing the serializer discards — and Jed had never
    // used either. Enumerated from the DOM so a tool added later is covered without
    // anyone remembering to add a test.
    const toolActs={};
    setLayer('tile'); pickBrush('gem',2,null);
    [...document.querySelectorAll('[id^="tt-"]')].map(b=>b.id.replace('tt-','')).forEach(t=>{
      setTool(t);
      const cd=board[4][4];
      cd.active=true; cd.gem=0; cd.pu=null; cd.obs='bind1'; cd.sub=null; cd.item=null;
      const before=JSON.stringify(cd);
      paintCell(4,4);
      toolActs[t]=JSON.stringify(board[4][4])!==before;   // any real change counts
    });
    setTool('paint');
    ok('editor · every tool button actually changes the cell it clicks',
       Object.keys(toolActs).length>0&&Object.values(toolActs).every(Boolean), toolActs);
    // A HOLE HOLDS NOTHING (Jed 2026-11-07, Akashic Window L21): a row of crate-on-clover
    // Empty cells painted Hole, then Active again, came back with all of it. And Erase
    // could never remove the Empty marking.
    {
      const cd=board[3][3]; cd.active=true; cd.obs='crate'; cd.sub='clover'; cd.startEmpty=true; cd.gem=null;
      setLayer('base'); setBase('inactive'); paintCell(3,3);
      setBase('active'); paintCell(3,3);
      ok('editor · Hole then Active = a plain cell (no crate, clover or Empty comes back)',
         cd.active&&!cd.obs&&!cd.sub&&!cd.startEmpty&&!cd.item&&!cd.pu, JSON.stringify(cd));
      cd.startEmpty=true; cd.sub='clover';
      setLayer('tile'); setTool('erase'); paintCell(3,3); setTool('paint');
      ok('editor · Erase removes the Empty marking too', !cd.startEmpty&&!cd.sub, JSON.stringify(cd));
      // the Gem palette's red X un-Empties ONLY — Jed's quicker way: crate/clover stay put
      cd.startEmpty=true; cd.gem=null; cd.sub='clover'; cd.obs='leaf1';
      setLayer('tile'); pickBrush('clear','_clear_empty',null); paintCell(3,3);
      ok('editor · Gem-palette red X makes an Empty cell ordinary, leaving its other layers', !cd.startEmpty&&cd.sub==='clover'&&cd.obs==='leaf1', JSON.stringify(cd));
      ok('editor · the Gem palette has its red X', !!document.querySelector('#gpal svg'), 'no X in #gpal');
      cd.sub=null; cd.obs=null; pickBrush('gem',0,null);
    }
    // Flow brush (Jed 2026-09-24): ONE click lands the chosen direction, from ANY
    // starting direction — the old click-to-cycle needed up to three clicks.
    const oneClick={};
    ['down','up','left','right'].forEach(d=>{
      setFlowBrush(d);
      ['down','up','left','right'].forEach(from=>{ flow[6][6]=from; paintCell(6,6); oneClick[from+'→'+d]=flow[6][6]===d; });
    });
    ok('editor · one click paints the selected flow direction, from any start', Object.values(oneClick).every(Boolean), oneClick);
    // Fill board is destructive; it must be undoable.
    setFlowBrush('up'); flow[5][5]='left'; paintCell(5,5);
    const handPainted=flow[5][5];
    setFlowBrush('down'); fillFlow();
    const wiped=flow[5][5];
    doUndo();
    ok('editor · a Fill-board flow wipe is recoverable with undo', flow[5][5]===handPainted&&wiped!==handPainted, {handPainted,wiped,afterUndo:flow[5][5]});
    // Flow must ride in the undo snapshot at all — it used to be omitted entirely.
    ok('editor · undo snapshots carry the flow layer', (()=>{try{return JSON.parse(snapState()).f!==undefined;}catch(e){return false;}})(), 'snapState missing flow');
    // THE PALETTE SHOWS ONLY WHAT THE LAYER CAN PAINT (Jed 2026-08-27: every swatch
    // was visible on every layer, and most of them were inert). The map is the
    // contract — assert each layer's visible sections ARE its mapped ones, so a new
    // section can't quietly appear on a layer that ignores it.
    const _visible=()=>['base-pal','flow-pal','gem-pal','pu-pal','src-pal','sub-pal','ovl-pal','blk-pal','tire-pal','gen-pal','itm-pal','border-pal']
      .filter(id=>{const e=document.getElementById(id);return e&&getComputedStyle(e).display!=='none';});
    const _palOK={};
    Object.keys(LAYER_SECTIONS).forEach(L=>{
      setLayer(L);
      const vis=_visible(), want=LAYER_SECTIONS[L];
      _palOK[L]=vis.length===want.length&&want.every(id=>vis.includes(id));
    });
    ok('editor · each layer shows exactly the swatches it can paint', Object.values(_palOK).every(Boolean), _palOK);
    // Tile and Obstacle share one paint pass, so a brush picked from the Obstacle
    // palette must KEEP that view — snapping back to Tile would re-expand every
    // swatch the author just filtered away, one click after filtering them.
    setLayer('obstacle'); pickBrush('obs','crate1',null);
    ok('editor · picking an Obstacle swatch stays on the Obstacle layer', layer==='obstacle', layer);
    board[3][3].active=true; board[3][3].obs=null; board[3][3].sub=null;
    setTool&&setTool('paint'); paintCell(3,3);
    ok('editor · the Obstacle layer still paints after picking there',
       board[3][3].obs==='crate1', {obs:board[3][3].obs,sub:board[3][3].sub});

    // GEM COLOURS ARE SEEDED, NOT PAINTED (Jed 2026-08-27). serializeLevel() writes a
    // plain 'g' for every gem cell, so a painted colour never survives a save — the
    // left palette's colour swatches were a no-op duplicating the right-hand palette
    // picker, which is the real control. Assert both halves: no colour swatches, and
    // the serializer genuinely ignores whatever colour a cell holds.
    // The chips are a TESTING tool — an author builds an exact position by hand and
    // hits Play. They are not level data (see the serializer check below), and every
    // glyph must sit INSIDE its box: the old chips drew a 34px gem in a 32px chip,
    // so each one overflowed its own border (Jed: "they looked wonky").
    setLayer('tile'); buildGPal();
    const _chips=[...document.querySelectorAll('#gpal [data-bid^="gem:"]')];
    ok('editor · a gem chip exists for every gem colour', _chips.length===GDEFS.length,
       {chips:_chips.length, colours:GDEFS.length});
    const _overflow=_chips.filter(ch=>{
      const svg=ch.querySelector('svg'); if(!svg)return true;
      const b=ch.getBoundingClientRect(), g=svg.getBoundingClientRect();
      return g.width>b.width||g.height>b.height;      // glyph must never exceed its chip
    }).length;
    ok('editor · every gem glyph fits inside its chip', _chips.length>0&&_overflow===0, {overflowing:_overflow});
    (function(){
      const r0=2,c0=2; board[r0][c0].active=true; board[r0][c0].pu=null; board[r0][c0].obs=null;
      board[r0][c0].item=null; board[r0][c0].startEmpty=false;
      board[r0][c0].gem=0; const a=serializeLevel().layers.contents[r0][c0];
      board[r0][c0].gem=3; const b=serializeLevel().layers.contents[r0][c0];
      ok('editor · a gem cell serializes the same whatever colour is painted', a==='g'&&b==='g', {red:a,other:b});
    })();

    // ═══ 6f2. TARGETING STATE: SELF IS LEGAL, AND IT NEVER OUTLIVES THE BOARD ══
    // Jed 2026-08-27, two bugs in one sitting. (1) The hopper's own cell was the one
    // square the reticle refused, so "blast the orthogonals and stay put" — detonate
    // in place — was unreachable. (2) He exited mid-choose, came back, and every cell
    // of the FRESH board was still throbbing as a target for a hopper that no longer
    // existed: the choosing state lives outside board data, so rebuilding the level
    // never touched it.
    await startPlayerLevel(14,false); await wait(60);
    (function(){
      const cells=[];
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){
        const cd=board[r][c]; if(!cd||!cd.active)continue;
        if(cd.gem===null)cd.gem=1; cd.pu=null; cells.push([r,c]);
      }
      const h=cells[Math.floor(cells.length/2)];
      board[h[0]][h[1]].pu='helicopter'; render(); Motion.releaseAll(); selCell=null;
      onCell(h[0],h[1],{clientX:0,clientY:0}); onCell(h[0],h[1],{clientX:0,clientY:0});
      const own=document.querySelector('[data-r="'+h[0]+'"][data-c="'+h[1]+'"]');
      ok('hopper · the reticle offers the hopper\'s OWN cell (detonate in place)',
         !!choosingGrasshopper&&!!own&&own.classList.contains('hopper-pick'),
         {choosing:!!choosingGrasshopper, ownPickable:!!(own&&own.classList.contains('hopper-pick'))});
      exitToGrid();
      ok('hopper · leaving the board drops the targeting state AND its reticle',
         !choosingGrasshopper&&!armedBooster&&!window._pendingHopperChoose
           &&document.querySelectorAll('.hopper-pick').length===0,
         {choosing:!!choosingGrasshopper, throbbing:document.querySelectorAll('.hopper-pick').length});
    })();

    // ═══ 6f. GRASSHOPPER TARGETS THE GOAL, INCLUDING A POWER-UP GOAL ══════════
    // Jed 2026-08-27, his own bundle: the level's only remaining goal was "fire 4
    // Grasshoppers", three hoppers spawned from a cascade, and not one of them went
    // for the Grasshoppers sitting on the board. autoGrasshopperTarget knew about
    // collect/plant/egg/key/crate goals and nothing else — worse, in EDITOR test
    // play a PU objective fell through the mapping and was read as "collect gem 0",
    // so it actively aimed at the wrong thing. A hopper landing on a PU detonates it
    // (clearCellD → puFired), so seeking one really does advance the goal.
    const _savedGoals=playerGoals, _savedObjs=editorObjectives, _savedMode=playerMode;
    await startPlayerLevel(14,false); await wait(45);
    const _cells=[];
    for(let r=0;r<R;r++)for(let c=0;c<C;c++){
      const cd=board[r][c]; if(!cd||!cd.active)continue;
      cd.pu=null; if(cd.gem===null)cd.gem=1; _cells.push([r,c]);
    }
    const _from=_cells[0], _far=_cells[_cells.length-1];
    board[_far[0]][_far[1]].pu='helicopter';
    playerMode=true; playerGoals=[{kind:'detonate',pu:'helicopter',need:4,have:0}];
    const _t1=autoGrasshopperTarget(_from[0],_from[1],null);
    ok('hopper · a "use N power-up" goal makes it hunt that power-up',
       !!_t1&&_t1[0]===_far[0]&&_t1[1]===_far[1], {target:_t1, hopper:_far});
    playerMode=false; editorObjectives=[{type:'detonate',pu:'helicopter',count:4}];
    const _t2=autoGrasshopperTarget(_from[0],_from[1],null);
    ok('hopper · the same goal drives targeting in EDITOR test-play',
       !!_t2&&_t2[0]===_far[0]&&_t2[1]===_far[1], {target:_t2, hopper:_far});
    board[_far[0]][_far[1]].pu=null;
    const _mid=_cells[Math.floor(_cells.length/2)]; board[_mid[0]][_mid[1]].pu='rocket_v';
    playerMode=true; playerGoals=[{kind:'detonate',pu:'rocket',need:2,have:0}];
    const _t3=autoGrasshopperTarget(_from[0],_from[1],null);
    ok('hopper · either Dragonfly half satisfies a rocket goal',
       !!_t3&&_t3[0]===_mid[0]&&_t3[1]===_mid[1], {target:_t3, rocket:_mid});
    board[_mid[0]][_mid[1]].pu=null;
    // ── SHEDEH ZEER: THE FIRST 2×2 OBJECT (Jed 2026-11-22) ──
    // One click with the Zeer brush paints a whole 2×2 (clicked cell = top-left); it must
    // fit on four active cells and never overlap; anything that rewrites one of its cells
    // lifts all four; it saves as Z + three z and loads back identically; and it is a wall.
    { const _R=R,_C=C,_b=JSON.stringify(board),_f=JSON.stringify(flow),_sel=selBrush,_tool=tool,_lay=layer;
      R=6;C=6; board=[];flow=[];
      for(let r=0;r<R;r++){board.push([]);flow.push([]);for(let c=0;c<C;c++){board[r].push({gem:1,active:true,obs:null,pu:null,sub:null,item:null});flow[r].push('down');}}
      layer='tile'; tool='paint'; selBrush={type:'obs',id:'zeer'};
      paintCell(1,1);
      ok('zeer · one click paints all four cells, anchor top-left, gems gone',
         [[1,1],[1,2],[2,1],[2,2]].every(([r,c])=>isZeer(r,c)&&board[r][c].gem===null)&&board[1][1].zeer&&board[1][1].zeer.jars===8&&String(board[2][2].zeerOf)==='1,1');
      paintCell(2,2);
      ok('zeer · a second Zeer may not overlap the first', !board[2][2].zeer&&!isZeer(3,3));
      paintCell(5,0);
      ok('zeer · no room for a 2×2 at the bottom edge', !isZeer(5,0));
      board[4][4].active=false; paintCell(3,3);
      ok('zeer · a hole in the footprint blocks it', !isZeer(3,3)); board[4][4].active=true;
      paintCell(3,3);
      ok('zeer · it is a wall for gravity and swaps (isSolid)', isSolid(4,4)&&isSolid(1,1));
      const _ser=serializeLevel();
      ok('zeer · saves as Z top-left + z on its other three cells',
         _ser.layers.contents[1].slice(1,3)==='Zz'&&_ser.layers.contents[2].slice(1,3)==='zz'&&_ser.layers.contents[3].slice(3,5)==='Zz');
      loadCanonicalLayers(_ser);
      ok('zeer · loads back identically (serialize → load → serialize)', JSON.stringify(serializeLevel())===JSON.stringify(_ser));
      tool='erase'; paintCell(2,1);
      ok('zeer · erasing ANY of its cells lifts the whole Zeer', ![[1,1],[1,2],[2,1],[2,2]].some(([r,c])=>isZeer(r,c))&&isZeer(3,3));
      doUndo();
      ok('zeer · one Undo brings the whole Zeer back', [[1,1],[1,2],[2,1],[2,2]].every(([r,c])=>isZeer(r,c)));
      tool='paint'; selBrush={type:'obs',id:'clover'}; paintCell(1,2);
      ok('zeer · clover painted under a Zeer keeps the Zeer', isZeer(1,1)&&board[1][2].sub==='clover');
      selBrush={type:'gem',id:3}; paintCell(4,4);
      ok('zeer · a gem painted on a Zeer cell replaces the whole Zeer', !isZeer(3,3)&&!isZeer(4,4)&&board[4][4].gem===3);
      board=JSON.parse(_b); flow=JSON.parse(_f); R=_R; C=_C; selBrush=_sel; tool=_tool; layer=_lay; undoQ.length=0; render(); }
    // ── THE SWARM SPREADS OUT (Jed 2026-11-22) ──
    // Hopper×Hopper: three jumps take off ~100ms apart, all before the first lands, so
    // each saw the same board and they all picked the same "best" cell. Each pick now
    // claims its cell on the event's phase set; the next hopper goes elsewhere.
    { const _goalCells=[_cells[3],_cells[Math.floor(_cells.length/2)],_far];
      _goalCells.forEach(([r,c])=>{board[r][c].gem=4;});            // three goal gems; every other cell is gem 1
      playerMode=true; playerGoals=[{kind:'collect',gemIdx:4,need:3,have:0}];
      const _ph=new Set();                                          // ONE event = one phase set
      const _picks=[0,1,2].map(()=>autoGrasshopperTarget(_from[0],_from[1],_ph));
      const _keys=new Set(_picks.map(t=>t&&t.join(',')));
      ok('hopper · three Grasshoppers in one event land on three DIFFERENT goal cells',
         _keys.size===3&&_picks.every(t=>t&&board[t[0]][t[1]].gem===4), _picks);
      _goalCells.slice(1).forEach(([r,c])=>{board[r][c].gem=1;});    // now only ONE goal cell left
      const _ph2=new Set();
      const _a=autoGrasshopperTarget(_from[0],_from[1],_ph2), _b=autoGrasshopperTarget(_from[0],_from[1],_ph2);
      ok('hopper · with one goal cell left, the second Grasshopper doubles up on it (not a random gem)',
         _a&&_b&&_a.join(',')===_b.join(',')&&board[_a[0]][_a[1]].gem===4, {a:_a,b:_b});
      const _c1=autoGrasshopperTarget(_from[0],_from[1],new Set()), _c2=autoGrasshopperTarget(_from[0],_from[1],new Set());
      ok('hopper · claims last one event only — a new event starts fresh',
         _c1&&_c2&&_c1.join(',')===_c2.join(','), {c1:_c1,c2:_c2});
      board[_goalCells[0][0]][_goalCells[0][1]].gem=1; }
    playerGoals=_savedGoals; editorObjectives=_savedObjs; playerMode=_savedMode;
    await startPlayerLevel(1,false); await wait(45); playing=false;

    setFlowBrush('down'); setLayer('tile');

    // A NEW blank level must not inherit the previous level's identity. openEditor()
    // never cleared curLevelNum (and it initializes to 1), so "＋ Add level" opened
    // reading "Level 1" no matter what — Jed 2026-08-26, adding to DancingPangolin.
    // Pre-existing, shipped, and invisible until someone looked at the HUD.
    await startPlayerLevel(1,false); await wait(45);
    ok('editor · a loaded level sets its own number', curLevelNum===1, curLevelNum);
    const _tgt=saveTargetBundle, _edit=bundleEditNum;
    saveTargetBundle=null; bundleEditNum=null;   // classic new level: no bundle target
    R=9;C=11; openEditor();
    ok('editor · a fresh blank level does NOT inherit the last level number', curLevelNum===null, curLevelNum);
    ok('editor · fresh-level HUD shows no number', (updEditorFrame(),(document.getElementById('ehud-level')||{}).textContent==='—'), (document.getElementById('ehud-level')||{}).textContent);
    ok('editor · a fresh blank level honours the chosen grid size', R===9&&C===11&&board.length===9&&board[0].length===11, R+'x'+C);
    ok('editor · the number a bundle will assign has ONE definition', typeof nextBundleLevelNum==='function', typeof nextBundleLevelNum);

    // ＋ AFTER A ▶ PLAY RUN IS A BLANK SLATE (Jed 2026-10-28, Akashic Window: "＋ always
    // opens L8"). A bundle level opens in the sticky ▶ Play; "← Levels" (goHome) only set
    // playing=false, leaving the run half-alive, and openEditor never redrew — so the old
    // level stayed ON SCREEN over the new blank board. Data AND pixels must both be blank.
    {
      await startPlayerLevel(8,false); await wait(45);       // L8: 9x9 with holes + obstacles
      playing=false; playerMode=false; togglePlay(); await wait(45);   // a live EDITOR ▶ Play run (sandbox)
      const _keepArch=architectPlaying;
      goHome();                                                // "← Levels"
      ok('editor · leaving the editor ends its ▶ Play run', !playing&&!playerMode&&!editorSandboxPlay&&!designSnap, {playing,playerMode,editorSandboxPlay});
      ok('editor · leaving keeps the sticky ▶ Play choice', architectPlaying===_keepArch, architectPlaying);
      R=9;C=11; openEditor(); await wait(45);
      const _bd=document.getElementById('board');
      const _cells=_bd.querySelectorAll('.cell'), _filled=[..._bd.querySelectorAll('.gem-inner')].filter(e=>e.innerHTML).length;
      ok('editor · ＋ after a run DRAWS the blank board (not the last level)', _cells.length===99&&_bd.querySelectorAll('.cell.inactive').length===0&&_filled===0, {cells:_cells.length,filled:_filled});
      ok('editor · ＋ after a run opens in Edit, with no undo back into the old level', !playing&&!playerMode&&undoQ.length===0&&editorObjectives.length===0, {playing,playerMode,undo:undoQ.length});
      architectPlaying=_keepArch;
    }

    // ＋ AFTER A MULTI-STAGE LEVEL IS A BLANK SLATE TOO (Jed 2026-11-02, Akashic Window L15).
    // Multi-Stage survived into the next level: ＋ New 9x9 opened inside the last level's
    // 9x11 window (clipped at its OLD cell size → ~5 columns showing) with its stops listed.
    {
      R=9;C=11; openEditor(); await wait(30);
      toggleMultiRegion(); shiftView('down'); shiftView('down'); savePoint(); await wait(30);   // a 2-stop Multi-Stage level
      ok('editor · (setup) Multi-Stage is on with 2 stops', multiRegion&&flyStops.length===2, {multiRegion,stops:flyStops.length});
      R=9;C=9; openEditor(); await wait(45);
      const _bw=document.getElementById('board-wrap');
      ok('editor · ＋ opens with Multi-Stage OFF and NO flyover stops', !multiRegion&&flyStops.length===0&&editorFlyover===null&&!document.querySelectorAll('#mstage-list > div').length, {multiRegion,stops:flyStops.length});
      ok('editor · ＋ is not shown through the last level\'s 9x11 window', !_bw.style.width&&_bw.style.overflow!=='hidden'&&!document.getElementById('board').style.transform, {w:_bw.style.width,ov:_bw.style.overflow});
      ok('editor · ＋ 9x9 draws all 81 cells', document.querySelectorAll('#board .cell').length===81, document.querySelectorAll('#board .cell').length);
    }

    // CLOVER HOLDS A STAGE WHEN CLOVER IS THE GOAL (Jed 2026-11-07, Akashic Window L21: a
    // 95-clover two-stage level flew to stage 2 after the first move). Shipped tall L20's
    // camera, given a plant goal: stays while any stage-1 cell lacks clover, flies once all do.
    {
      const j=await (await fetch('levels/level-020.json',{cache:'no-cache'})).json();
      loadLevelData(j,20);
      const _pm=playerMode, _pg=playerGoals, _fg=window.flyGo; let went=[];
      playerMode=true; playerGoals=[{kind:'plant',need:999,have:0}]; flyStop=0; flyLock=false;
      window.flyGo=t=>{went.push(t);};
      try{
        const top=flyover.stops[0], bot=top+flyover.viewRows-1, view=[];
        for(let r=top;r<=bot;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; cd.item=null; if(cd.obs&&isResidentId(cd.obs))cd.obs=null; if(cd.active&&!cd.gen)view.push(cd); } // only clover can hold now
        view.forEach(cd=>{cd.sub=null;});
        flyScrollCheck();
        ok('flyover · clover goal: an unplanted stage 1 holds the camera', went.length===0, went);
        view.slice(1).forEach(cd=>{cd.sub='clover';}); went=[]; flyLock=false; flyScrollCheck();
        ok('flyover · clover goal: ONE unplanted cell still holds it', went.length===0, went);
        view[0].sub='clover'; went=[]; flyLock=false; flyScrollCheck();
        ok('flyover · clover goal: every stage-1 cell planted → fly to stage 2', went[0]===1, went);
        view.forEach(cd=>{cd.sub=null;}); playerGoals=[{kind:'plant',need:5,have:5}]; went=[]; flyLock=false; flyScrollCheck();
        ok('flyover · clover goal already met: unplanted cells no longer hold', went[0]>=1, went); // (L20 has 3 stops: nothing holds any of them now)
      } finally { window.flyGo=_fg; playerMode=_pm; playerGoals=_pg; flyStop=0; endShowNow(); flyLock=false; } // endShowNow: cancel the pan's pending settle
    }

    // 12 DAYS, DAY 2 (2026-12-22): two Ankhs. Stage 1 = rows 0-8, all planted, crates gone.
    {
      const j=await (await fetch('/editor/tests/fixtures/twelve-days-02.json',{cache:'no-cache'})).json();
      loadLevelData(j,2);
      const out=serializeLevel();
      ok('day2 · a re-save keeps the pair of perches and the rose paint', JSON.stringify(out.finale)===JSON.stringify(j.finale)&&out.paint==='rose', {f:out.finale,p:out.paint});
      ok('day2 · rose is only a colour: the ground is still clover', board[1][1].sub==='clover'&&out.layers.substrate[1][1]==='c'&&paintHex()==='#c2314f', out.layers.substrate[1]);
      ok('finale · one perch (Day 1) still loads; malformed ones are dropped', JSON.stringify(parseFinale({ascend:[-1,4]}))==='{"ascend":[-1,4]}'&&parseFinale({ascend:[[1,2],[3]]})===null&&parseFinale({ascend:[]})===null&&parseFinale(null)===null);
      const _pm=playerMode, _pg=playerGoals, _fg=window.flyGo; let went=[];
      // put the two Ankhs at these cells, everything else in stage 1 finished; did the camera go?
      const turns=(...at)=>{
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; if(cd.item==='key')cd.item=null; if(r<=8&&cd.active){cd.obs=null;cd.sub='clover';} }
        flyover._keyBase={stop:0,n:0};                       // the camera arrived with no Ankh down there
        at.forEach(([r,c])=>{board[r][c].item='key';board[r][c].gem=null;});
        went=[]; flyLock=false; flyScrollCheck(); return went.length>0; };
      playerMode=true; playerGoals=[{kind:'key',need:2,have:0},{kind:'plant',need:999,have:0}]; flyStop=0; window.flyGo=t=>{went.push(t);}; // an Ankh holds a stage only while its goal is open
      try{
        ok('flyover · two Ankhs: one down, one still up another column — the camera WAITS', !turns([8,3],[7,5]), went);
        ok('flyover · two Ankhs with a gem between them in one column — it WAITS', !turns([8,4],[6,4]), went);
        ok('flyover · two Ankhs side by side on the bottom row — it goes', turns([8,3],[8,5]), went);
        ok('flyover · an Ankh STACKED on one that has arrived counts as arrived — it goes', turns([8,4],[7,4]), went);
      } finally { window.flyGo=_fg; playerMode=_pm; playerGoals=_pg; flyStop=0; endShowNow(); flyLock=false; }
      // DAY 3's FLAG: clover in blue / white / red thirds. Look only, kept by a re-save, gone on the next level.
      { const d3=await (await fetch('/editor/tests/fixtures/twelve-days-03.json',{cache:'no-cache'})).json(); loadLevelData(d3,3);
        const hex=[...Array(C).keys()].map(paintHex);
        ok('day3 · the flag is three equal stripes', C===9&&[0,3,6].every(i=>new Set(hex.slice(i,i+3)).size===1)&&new Set(hex).size===3, hex);
        ok('day3 · a re-save keeps the flag, three hens and three perches', (o=>o.paint==='tricolore'&&o.finale.ascend.length===3&&o.layers.contents.join('').split('k').length===4)(serializeLevel()));
        ok('day3 · the cards say bunting', paintWords('Clover spreads, clover grows')==='Bunting spreads, bunting grows', paintWords('Clover'));
        loadLevelData({...d3,paint:'plaid'},3); ok('day3 · an unknown paint is plain green', levelPaint===''&&paintHex(0)==='#3a9a4a');
        loadLevelData(d3,3); loadLevelData(j,2); ok('day3 · the next level drops the flag', paintHex(0)===paintHex(8)&&levelPaint!=='tricolore', levelPaint); }
      // ONLY WHAT'S ON SCREEN (Jed 2026-12-22): stage 1 in view, a whole-column blast on C4.
      { loadLevelData(j,2); const _f=flyStop; playerMode=true; flyStop=0;
        const col=[]; for(let r=0;r<R;r++){ if(board[r][4].active){ board[r][4].sub=null; board[r][4].item=null; board[r][4].obs=null; } col.push([r,4]); }
        plantClover(col,true);
        const got=r=>board[r][4].sub==='clover';
        ok('flyover · a column blast plants the stage in view, nothing below it', got(7)&&got(8)&&![9,10,11,12,13,14,15,16].some(got), board.map(r=>r[4].sub));
        board[8][4].sub=null; board[9][4].sub='clover'; plantClover([[8,4],[9,4]]);
        ok('flyover · clover below the view does not spread up into it', board[8][4].sub!=='clover', board[8][4].sub);
        board[5][4].wallS='breakable'; board[11][4].wallS='breakable'; breakBarriers(col);
        ok('flyover · a column blast breaks barriers in view only', !board[5][4].wallS&&board[11][4].wallS==='breakable', [board[5][4].wallS,board[11][4].wallS]);
        playerMode=_pm; flyStop=_f; }
      // DAY 4 (2026-12-22): one screen, four cages joined by windows, a finale with no camera.
      { const d4=await (await fetch('/editor/tests/fixtures/twelve-days-04.json',{cache:'no-cache'})).json(); loadLevelData(d4,4);
        const o4=serializeLevel();
        ok('day4 · a re-save keeps the windows, crates and four perches', JSON.stringify([o4.layers,o4.props,o4.finale])===JSON.stringify([d4.layers,d4.props,d4.finale]), o4.props);
        ok('day4 · twelve windows, every one paired', [...windowPairs().values()].filter(p=>p.exit&&p.entry).length===12, windowPairs().size);
        // the first settle must not let a bird slip round its fence (bot, 2026-12-22: one left on move 1)
        gravityWithMap(); const got=collectExitedKeys();
        ok('day4 · no bird escapes before a crate breaks', got===0&&board.flat().filter(c=>c.item==='key').length===4, got);
        // the finale: a one-screen level waits for its Ankhs to rise; without a finale it ends at once
        const _p=playerMode,_ra=window.runAscension; let rose=0,ended=0; playerMode=true; window.runAscension=()=>{rose++;};
        try{
          flyRevealThen(()=>{ended++;}); const held=ended===0&&flyLock;
          await new Promise(r=>setTimeout(r,500));
          ok('finale · one screen: the board locks and the Ankhs rise before the win', held&&rose===1&&ended===0, {held,rose,ended});
          await new Promise(r=>setTimeout(r,ASC_TOTAL_MS+100));
          ok('finale · one screen: then the win runs once and the board unlocks', ended===1&&!flyLock&&!_flyRevealing, {ended,flyLock});
          levelFinale=null; flyRevealThen(()=>{ended++;});
          ok('finale · one screen with no finale: the win runs at once', ended===2&&!flyLock, ended);
        } finally { window.runAscension=_ra; playerMode=_p; endShowNow(); loadLevelData(j,2); } }
      // DAY 5 (2026-12-23): tires drawn as gold rings, and rings (not Ankhs) rising at the win.
      { const d5=await (await fetch('/editor/tests/fixtures/twelve-days-05.json',{cache:'no-cache'})).json();
        const rubber=tireSVG(1,40); loadLevelData(d5,5); const o5=serializeLevel();
        ok('day5 · a re-save keeps the rings, the gate, the Dragonfly and the finale', JSON.stringify([o5.layers,o5.props,o5.borders,o5.finale,o5.tires])===JSON.stringify([d5.layers,d5.props,d5.borders,d5.finale,'rings']), [o5.finale,o5.tires]);
        ok('day5 · tires are drawn as rings, a different picture for each hit left', new Set([rubber,tireSVG(1,40),tireSVG(2,40),tireSVG(3,40)]).size===4);
        const cards=ElementIntro.fresh().map(e=>e.id);
        ok('day5 · no card calls them tires', !cards.includes('tire'), cards);
        ok('day5 · the goal help says rings', /Gold Rings/.test(RING_HELP(5).title)&&!/tire/i.test(RING_HELP(5).text));
        // THE TRAP: ring 3 shields its own gate; one column over, the same Dragonfly reaches it
        ok('day5 · fired where it stands, the Dragonfly stops at the ring, short of the gate', board[2][8].pu==='rocket_v'&&dragonflyReach(2,8,'v').hi===4, dragonflyReach(2,8,'v'));
        ok('day5 · one column over, it goes through the gate', dragonflyReach(2,7,'v').hi>4, dragonflyReach(2,7,'v'));
        // a collected ring is remembered as the place its finale ring rises from
        const n0=ringExits.length; damageTire(4,8); damageTire(4,8); const mid=ringExits.length; damageTire(4,8);
        ok('day5 · only the third hit collects the ring, and its cell is remembered', mid===n0&&ringExits.length===n0+1&&String(ringExits[n0])==='4,8'&&!isTire(4,8), ringExits.slice(-1));
        runAscension(); const up=[...document.querySelectorAll('.asc-ankh')];
        ok('day5 · five rings rise: no Ankh, no halo', up.length===5&&up.every(e=>!/☥/.test(e.innerHTML)&&!e.querySelector('.asc-halo')), up.length);
        removeAscension();
        ok('finale · an unknown star falls back to the Ankh', JSON.stringify(parseFinale({ascend:[1,2],star:'unicorn'}))==='{"ascend":[1,2]}');
        loadLevelData(j,2); ok('day5 · the next level gets rubber tires back', levelTires===''&&tireSVG(1,40)===rubber); }
      // DAY 6 (2026-12-23): geese = generators that lay ONE egg each (a tire in an egg look).
      { const d6=await (await fetch('/editor/tests/fixtures/twelve-days-06.json',{cache:'no-cache'})).json();
        const rubber=tireSVG(1,40); loadLevelData(d6,6); const o6=serializeLevel();
        ok('day6 · a re-save keeps the geese, their limit, the eggs and the finale', JSON.stringify([o6.layers,o6.props,o6.finale,o6.tires])===JSON.stringify([d6.layers,d6.props,d6.finale,'eggs']), [o6.props,o6.finale]);
        ok('day6 · eggs have a different picture for each hit left', new Set([rubber,tireSVG(1,40),tireSVG(2,40),tireSVG(3,40)]).size===4);
        ok('day6 · the goal counts the eggs still to be laid', boardCounts().tire===6, boardCounts().tire);
        const cards=ElementIntro.fresh().map(e=>e.id);
        ok('day6 · no card says tire or generator', !cards.includes('tire')&&!cards.includes('generator'), cards);
        ok('day6 · the goal help says eggs', /Goose Eggs/.test(tireHelpText(6).title)&&!/tire/i.test(tireHelpText(6).text));
        // the yard is dark: with the fence shut, nothing gets below it however often gravity runs
        for(let i=0;i<20;i++)gravityWithMap();
        ok('day6 · with the fence shut, no gem reaches the yard', board.slice(6).every(row=>row.every(cd=>cd.gem===null&&!cd.pu&&!cd.item)));
        // open one lane under a goose and empty it 60 times: exactly one egg, always within the first N drops
        const drops=[]; board[5][2].obs=null;
        const lane=()=>[5,6,7,8,9,10].forEach(r=>{const cd=board[r][2]; cd.gem=null;cd.pu=null;cd.item=null;});
        for(let i=0;i<60;i++){ lane(); gravityWithMap().filter(m=>m.fr===4&&m.fc===2).forEach(m=>drops.push(m.item||(m.pu?'pu':'gem'))); }
        const N=d6.props.contents.R4C2.gen.every, at=drops.indexOf('tire3')+1;
        ok('day6 · a goose lays exactly one egg, then only gems', drops.length>60&&drops.filter(x=>x==='tire3').length===1&&!drops.includes('pu'), drops.length);
        ok('day6 · her egg is never the first drop and never later than N', at>=2&&at<=N, [at,N]);
        ok('day6 · she looks different once she has laid', genHTML(board[4][2].gen,'down',40)!==genHTML(board[4][5].gen,'down',40));
        ok('day6 · a save forgets that she has laid', !JSON.stringify(serializeLevel().props).includes('laid'));
        runAscension(); const up=[...document.querySelectorAll('.asc-ankh')];
        ok('day6 · six geese rise: no Ankh, no halo', up.length===6&&up.every(e=>e.querySelector('svg')&&!e.querySelector('.asc-halo')), up.length);
        removeAscension(); loadLevelData(j,2);
        ok('day6 · the next level gets rubber tires back', levelTires===''&&tireSVG(1,40)===rubber); }
      // DAY 7 (2026-12-23): swans = Ankhs in a swan look, on water; one river with a yellow dam across it.
      { const d7=await (await fetch('/editor/tests/fixtures/twelve-days-07.json',{cache:'no-cache'})).json();
        const ankh=obsSVG(OBS_TYPES.find(o=>o.id==='key'),40), icon=keyIconSVG(40); loadLevelData(d7,7); const o7=serializeLevel();
        ok('day7 · a re-save keeps the river, the dam, the swans, the water and the finale', JSON.stringify([o7.layers,o7.borders,o7.keys,o7.ground,o7.finale])===JSON.stringify([d7.layers,d7.borders,'swans','water',d7.finale]), [o7.borders,o7.keys,o7.ground]);
        ok('day7 · the board and the goal both show a swan', /<path/.test(obsSVG(OBS_TYPES.find(o=>o.id==='key'),40))&&!/☥/.test(obsSVG(OBS_TYPES.find(o=>o.id==='key'),40)+keyIconSVG(40)));
        const cards=ElementIntro.fresh().map(e=>e.id);
        ok('day7 · no card says Ankh', !cards.includes('ankh'), cards);
        ok('day7 · the goal help says swans', /Swans/.test(keyHelpText(7).title)&&!/ankh/i.test(keyHelpText(7).text));
        ok('day7 · the cells are water', /ripple|svg/.test(document.body.style.getPropertyValue('--ground'))&&document.body.style.getPropertyValue('--ground-edge')===WATER_EDGE);
        // the dam: jam every swan behind it, then empty the cell just past it again and again
        const jam=()=>board.forEach((row,r)=>row.forEach((x,c)=>{ if(!x.active)return; x.pu=null; x.item=c===0&&r>0?'key':null; x.gem=x.item?null:(r*2+c)%4; }));
        const drain=n=>{ for(let i=0;i<n;i++){ const x=board[1][1]; if(x.item==='key')through++; x.gem=null;x.pu=null;x.item=null; gravityWithMap(); } };
        let through=0; jam(); drain(10);
        ok('day7 · while the dam stands no swan passes it, and the inner spring runs', through===0&&board[1][0].item==='key'&&board[1][1].gem!==null, through);
        board[1][0].wallE=null; through=0; drain(8);
        ok('day7 · once it breaks the queue goes first: seven swans in the next seven places', through===7, through);
        jam(); [1,2,3,4,5,6,7].forEach(r=>{board[r][0].item=null;board[r][0].gem=1;}); for(let i=0;i<3;i++){board[1][1].gem=null;gravityWithMap();}
        ok('day7 · no hole is left where the two waters meet', board.every(row=>row.every(x=>!x.active||x.gem!==null||x.pu||x.item)));
        runAscension(); const up=[...document.querySelectorAll('.asc-ankh')];
        ok('day7 · seven swans rise: no Ankh, no halo', up.length===7&&up.every(e=>e.querySelector('svg')&&!/☥/.test(e.innerHTML)&&!e.querySelector('.asc-halo')), up.length);
        removeAscension();
        const pic=levelPictureSVG(d7).svg; loadLevelData(j,2);
        ok('day7 · a preview is on water with swans, whatever is open', pic.includes(WATER)&&levelPictureSVG(d7).svg.includes(WATER)&&!/☥/.test(pic)&&levelKeys==='');
        ok('day7 · the next level gets Ankhs and sand back', obsSVG(OBS_TYPES.find(o=>o.id==='key'),40)===ankh&&keyIconSVG(40)===icon&&!document.body.style.getPropertyValue('--ground')&&!('ground' in serializeLevel())); }
      // DAY 8 (2026-12-23): cows = Shedeh Zeers in a cow look; one blast down a file wakes or milks all four.
      { const d8=await (await fetch('/editor/tests/fixtures/twelve-days-08.json',{cache:'no-cache'})).json();
        const zeer=zeerSVG({doors:'shut',jars:8},40), jar=shedehJarSVG(40); loadLevelData(d8,8); const o8=serializeLevel();
        ok('day8 · a re-save keeps the barn, the cows and the finale', JSON.stringify([o8.layers,o8.props,o8.zeers,o8.finale])===JSON.stringify([d8.layers,d8.props,'cows',d8.finale]), [o8.props,o8.zeers]);
        ok('day8 · the goal is every pail on the board', boardCounts().shedeh===64&&d8.objectives[0].count===64, boardCounts().shedeh);
        ok('day8 · asleep, awake and part-milked are three pictures, none a Zeer', new Set([zeer,zeerSVG({doors:'shut',jars:8},40),zeerSVG({doors:'open',jars:8},40),zeerSVG({doors:'open',jars:3},40)]).size===4&&shedehJarSVG(40)!==jar);
        const cards=ElementIntro.fresh().map(e=>e.id);
        ok('day8 · no card says Zeer', !cards.includes('zeer'), cards);
        ok('day8 · the goal help says milk', /Milk/.test(shedehHelpText(64).title)&&!/zeer|shedeh/i.test(shedehHelpText(64).title+shedehHelpText(64).text));
        // THE TRICK, in the engine's own words: a file's worth of cells, hit once and then again
        const file=[3,5,7,9].map(r=>board[r][1].zeer), before=zeerExits.length;
        const blast=()=>{ const ph=new Set(); dragonflyCells(0,1,'v').forEach(([r,c])=>{ const a=zeerAnchor(r,c); if(a)zeerHit(a[0],a[1],1,ph); }); };
        blast(); ok('day8 · a blast down a sleeping file wakes all four and gives no milk', file.every(z=>z.open&&z.jars===8), file.map(z=>z.jars));
        blast(); ok('day8 · the next one takes two pails from each', file.every(z=>z.jars===6), file.map(z=>z.jars));
        blast(); blast(); blast();
        ok('day8 · milked dry, all four leave and their stalls open', [3,4,5,6,7,8,9,10].every(r=>!isZeer(r,1)&&!isZeer(r,2))&&isZeer(3,4)&&zeerExits.length===before+4, zeerExits.length-before);
        runAscension(); const up=[...document.querySelectorAll('.asc-ankh')];
        ok('day8 · eight maids rise: no Ankh, no halo', up.length===8&&up.every(e=>e.querySelector('svg')&&!/☥/.test(e.innerHTML)&&!e.querySelector('.asc-halo')), up.length);
        removeAscension(); for(const f of ['cow-bell','milk-squirt'])ok('day8 · the '+f+' sound is there', (await fetch('/editor/sfx/'+f+'.mp3',{method:'HEAD'})).ok);
        loadLevelData(j,2); const pic=levelPictureSVG(d8).svg;
        ok('day8 · a preview shows cows, whatever is open, and leaves the open level alone', pic!==levelPictureSVG({...d8,zeers:undefined}).svg&&levelZeers==='');
        ok('day8 · the next level gets ordinary Zeers back', zeerSVG({doors:'shut',jars:8},40)===zeer&&shedehJarSVG(40)===jar&&!('zeers' in serializeLevel())); }
      // DAYS 9 TO 12 (2026-12-23): ladies, lords, pipers, drums. Looks only, and each day's trick in the engine's own terms.
      { const day=async n=>(await fetch('/editor/tests/fixtures/twelve-days-'+String(n).padStart(2,'0')+'.json',{cache:'no-cache'})).json();
        const d9=await day(9), d10=await day(10), d11=await day(11), d12=await day(12), LOOKS=['keys','hoppers','paint','tires','gems'];
        const ankh=obsSVG(OBS_BYID.key,40), hop=puSVG('helicopter',40), tire=tireSVG(2,40), clv=cloverIconSVG(40);
        const same=(n,d)=>{ loadLevelData(d,n); const o=serializeLevel(), k=x=>JSON.stringify([x.layers,x.props,x.borders,x.objectives,x.finale,LOOKS.map(l=>x[l]||'')]);
          ok('day'+n+' · a re-save changes nothing', k(o)===k(d)); ok('day'+n+' · taller than wide, so a phone stays upright', R>C, [R,C]); };
        const cardsInPlay=d=>{ playerGoals=d.objectives.map(o=>({kind:o.type==='plant'?'plant':o.item||o.obstacle||o.type,need:1,have:0})); const c=ElementIntro.present().map(e=>e.id); playerGoals=[]; return c; };
        const rises=(n,want,has)=>{ runAscension(); const up=[...document.querySelectorAll('.asc-ankh')];
          ok('day'+n+' · '+want+' rise at the win: no Ankh, no halo', up.length===want&&up.every(e=>e.innerHTML.includes('<svg')&&!/☥/.test(e.innerHTML)&&!e.querySelector('.asc-halo'))&&(!has||up[0].innerHTML.includes(has)), up.length); removeAscension(); };
        // Day 9: the wall is shut everywhere, her own lane never lets her out, and the lane beside her does
        same(9,d9); const downTo=(r,c)=>{ for(;;){ const [a,b]=FLOW_VEC[flow[r][c]]; if(r+a<0||r+a>=R)return 'out'; if(wallBetween(r,c,r+a,c+b))return 'wall'; r+=a; c+=b; } };
        const L=[]; board.forEach((row,r)=>row.forEach((x,c)=>{ if(x.item==='key')L.push([r,c]); }));
        ok('day9 · nine ladies, each in a lane that ends at the wall', L.length===9&&L.every(([r,c])=>downTo(r,c)==='wall'), L.length);
        ok('day9 · one step sideways and she is at the open end', L.every(([r,c])=>[c-1,c+1].filter(x=>x>=0&&x<C).every(x=>downTo(r,x)==='out'&&[-1,R].includes(r+FLOW_VEC[flow[r][x]][0]))));
        // the marks (Jed 2026-12-24): exactly the cells where a lady is collected, and no other level wears them
        const marks=()=>{ let n=0,bad=0; board.forEach((row,r)=>row.forEach((x,c)=>{ const m=buildCellEl(r,c).classList.contains('way-out'); if(m)n++; if(m!==(x.active&&['out'].includes(downTo(r,c))&&[-1,R].includes(r+FLOW_VEC[flow[r][c]][0])))bad++; })); return [n,bad]; };
        { const lay=layer; layer='obstacles'; const m=marks(); ok('day9 · nine marked ways out, each a true exit', m[0]===9&&m[1]===0, m);
          levelKeys=''; ok('ways out · only the ladies have them', marks()[0]===0); levelKeys='ladies'; layer=lay; }
        ok('day9 · the wall never breaks', board[4].every(x=>x.wallS==='unbreakable'));
        ok('day9 · her card, not the Ankh card, even with the goal live', cardsInPlay(d9).includes('lady')&&!cardsInPlay(d9).includes('ankh'), cardsInPlay(d9));
        ok('day9 · she is no Ankh, and the help says ladies', obsSVG(OBS_BYID.key,40)!==ankh&&/Ladies/.test(keyHelpText(9).title)&&!/ankh/i.test(keyHelpText(9).text)); rises(9,9);
        // Day 10: two hits free a lord; the one in the middle reaches four others as he takes off
        same(10,d10); const lords=[]; board.forEach((row,r)=>row.forEach((x,c)=>{ if(x.pu==='helicopter')lords.push([r,c]); }));
        ok('day10 · ten lords, all frozen two deep', lords.length===10&&lords.every(([r,c])=>board[r][c].obs==='natron2'), lords.length);
        ok('day10 · a middle lord takes off beside four, an arm beside one', grasshopperOrthCells(1,1).length===4&&grasshopperOrthCells(1,5).length===4&&grasshopperOrthCells(0,1).length===1&&grasshopperOrthCells(1,2).length===1);
        const crack=()=>grasshopperOrthCells(1,1).forEach(([r,c])=>clearCell(r,c,new Set())); crack();
        ok('day10 · one take-off cracks all four and wakes none', grasshopperOrthCells(1,1).every(([r,c])=>board[r][c].obs==='natron1'&&board[r][c].pu==='helicopter')); crack();
        ok('day10 · the next frees them, crowns and all', grasshopperOrthCells(1,1).every(([r,c])=>!board[r][c].obs&&board[r][c].pu==='helicopter')&&puSVG('helicopter',40)!==hop);
        ok('day10 · lords have their card', cardsInPlay(d10).includes('lord'), cardsInPlay(d10)); rises(10,10);
        // Day 11: matches read through the walls, swaps do not, and the tune starts in the first pipe only
        same(11,d11); const w=R-1;
        ok('day11 · every pipe is walled off from the next', [...Array(C-1).keys()].every(c=>wallBetween(w,c,w,c+1)==='unbreakable'));
        ok('day11 · only the first pipe is gold, and the goal is all the rest', board.every(row=>row.every((x,c)=>!x.active||(x.sub==='clover')===(c===0)))&&d11.objectives[0].count===board.flat().filter(x=>x.active&&x.sub!=='clover').length);
        plantClover([[w,3],[w,4],[w,5]]); ok('day11 · a match away from the gold plants nothing', board[w][4].sub!=='clover');
        plantClover([[w,0],[w,1],[w,2]]); ok('day11 · a match touching it carries the tune through two walls', board[w][1].sub==='clover'&&board[w][2].sub==='clover');
        ok('day11 · gold, not clover, in the picture, the words and the cards', cloverIconSVG(40)!==clv&&paintWords('Clover, clover')==='Gold, gold'&&paintHex(3)==='#d99a1c'&&cardsInPlay(d11).includes('piper')&&!cardsInPlay(d11).includes('clover'), cardsInPlay(d11)); rises(11,11);
        // Day 12: two colours dress the ranks, and each of them touches every drum
        same(12,d12); const ranks=[]; board.forEach((row,r)=>row.forEach((x,c)=>{ if((r<3||r>9)&&patCell(r,c))ranks.push([r,c,x.pat]); }));   // pattern numbers: the colours are dealt at play
        const hues=[...new Set(ranks.map(x=>x[2]))], drums=[]; board.forEach((row,r)=>row.forEach((x,c)=>{ if(isTire(r,c))drums.push([r,c]); }));
        ok('day12 · twelve drums, and the ranks wear just two colours', drums.length===12&&hues.length===2, [drums.length,hues.length]);
        ok('day12 · either colour touches all twelve', hues.every(h=>drums.every(([r,c])=>ranks.some(([a,b,g])=>g===h&&b===c&&Math.abs(a-r)===1))));
        ok('day12 · the drum major has two Balls and no more', board[4][3].gen&&board[4][3].gen.emit==='rainbow'&&board[4][3].gen.limit===2, board[4][3].gen);
        ok('day12 · its card and its words say drums, never tires', cardsInPlay(d12).includes('drum')&&!cardsInPlay(d12).includes('tire')&&/Drums/.test(tireHelpText(12).title)&&!/tire/i.test(tireHelpText(12).text)&&tireSVG(2,40)!==tire, cardsInPlay(d12)); rises(12,12);
        // the older days had the same hole: their goal brought the ordinary card back
        for(const [n,own,plain] of [['05','ring','tire'],['06','goose','tire'],['07','swan','ankh'],['08','cow','zeer']]){ const d=await day(+n); loadLevelData(d,+n); const c=cardsInPlay(d); ok('day'+(+n)+' · in play, its own card and not the '+plain+' card', c.includes(own)&&!c.includes(plain), c); }
        for(const f of ['pipe-1','pipe-2','pipe-3','drum-hit','drum-roll'])ok('sound · '+f+' is there', (await fetch('/editor/sfx/'+f+'.mp3',{method:'HEAD'})).ok);
        loadLevelData(d9,9); const p10=levelPictureSVG(d10).svg; ok('day10 · a preview crowns its lords, whatever is open', levelHoppers===''&&p10!==levelPictureSVG({...d10,hoppers:undefined}).svg);
        loadLevelData(j,2); ok('days 9-12 · the next level gets every ordinary look back', obsSVG(OBS_BYID.key,40)===ankh&&puSVG('helicopter',40)===hop&&tireSVG(2,40)===tire&&cloverIconSVG(40)===clv&&LOOKS.every(l=>!(l in serializeLevel())||j[l])); }
      // THE WIN TUNE + NIGHTFALL (Jed 2026-12-24): each day sings its own line instead of the bangs; the board goes dark behind the stars
      { const bad=[], hz=n=>Math.round(n.hz*10)/10;
        for(let n=1;n<=12;n++){ const d=await (await fetch('/editor/daily/day-'+String(n).padStart(2,'0')+'.json',{cache:'no-cache'})).json();
          loadLevelData(d,n); if(!levelMusic||JSON.stringify(serializeLevel().music)!==JSON.stringify(d.music)||!d.banner||!d.finale)bad.push(n); }
        ok('music · all twelve days have a tune, and a re-save keeps it', !bad.length, bad);
        ok('music · notes are in tune and in time', (()=>{ const m=parseMusic({bpm:120,notes:'A4 Bb4:0.5 F#4:2 R'}); return m.seq.map(hz).join()==='440,466.2,370,0'&&m.seq.map(x=>x.secs).join()==='0.5,0.25,1,0.5'; })());
        ok('music · a mistake means no tune, never an error', [null,{},{notes:''},{notes:'H4'},{notes:'C4:0'},{notes:'C4:99'},{bpm:0.5,notes:'C4'},{notes:'R R'},{notes:Array(65).fill('C4').join(' ')}].every(x=>parseMusic(x)===null));
        const o={f:SFX.firework,t:SFX.tune}; let tunes=0; SFX.tune=()=>{tunes++; return 1;}; SFX.firework=()=>{};
        celebrateStar(3); const q=window.__fwQuiet; hideCelebration(); celebrateStar(1,{arch:'x',sub:''}); const q2=window.__fwQuiet; hideCelebration();
        const bdEl=document.getElementById('board'); runAscension(); const lit=bdEl.style.opacity; await wait(ASC_RISE_MS+400); const v=bdEl.style.opacity; removeAscension();
        loadLevelData(j,2); celebrateStar(3); const q3=window.__fwQuiet; hideCelebration(); SFX.firework=o.f; SFX.tune=o.t;
        ok('music · the tune silences the bangs, once, on its own level only', tunes===1&&q===true&&q2===false&&q3===false, [tunes,q,q2,q3]);
        ok('music · the next level has none', levelMusic===null&&!('music' in serializeLevel()));
        ok('nightfall · the board fades only at the close-up, and is lit again afterwards', lit===''&&v==='0'&&bdEl.style.opacity==='', [lit,v,bdEl.style.opacity]); }
      // CHRISTMAS GEMS (2026-12-23): "gems":"christmas" is a look and nothing else.
      { const d5=await (await fetch('/editor/tests/fixtures/twelve-days-05.json',{cache:'no-cache'})).json();
        const six=()=>[0,1,2,3,4,5].map(i=>gemSVG(i,40).replace(/_\d+(?=["\)])/g,'')), plain=six();   // drop the per-copy ids
        loadLevelData({...d5,gems:'christmas'},5); const xmas=six(), o=serializeLevel();
        ok('xmas · six gems, six new pictures', new Set([...plain,...xmas]).size===12);
        ok('xmas · a re-save keeps the look, and the palette is still colours', o.gems==='christmas'&&JSON.stringify(o.gemTypes)===JSON.stringify(d5.gemTypes), [o.gems,o.gemTypes]);
        levelPictureSVG(d5); ok('xmas · drawing another level\'s preview leaves this one Christmassy', levelGems==='christmas'&&levelTires==='rings');
        const pic=levelPictureSVG({...d5,gems:'christmas'}).svg; loadLevelData(j,2);
        ok('xmas · a preview wears its own level\'s look, whatever is open', pic.includes(xmas[0].replace(/^<svg[^>]*>|<\/svg>$/g,''))||pic.includes(xmas[2].replace(/^<svg[^>]*>|<\/svg>$/g,'')));
        ok('xmas · the next level gets ordinary gems back', levelGems===''&&JSON.stringify(six())===JSON.stringify(plain));
        loadLevelData({...d5,gems:'halloween'},5); ok('xmas · an unknown look is ignored', levelGems===''&&!('gems' in serializeLevel())); loadLevelData(j,2); }
      // DAY 1's TIP: last card on every play, kept by a re-save, never marked seen, gone on the next level.
      { const d1=await (await fetch('/editor/daily/day-01.json',{cache:'no-cache'})).json(); loadLevelData(d1,1);
        const f=ElementIntro.fresh(), last=f[f.length-1];
        ok('tip · Day 1 ends its cards with the snow tip', !!last&&last.tip===true&&/snow/i.test(last.title)&&/lifts no snow/.test(last.art())&&!/no fog/.test(last.art()), last&&last.title);
        ok('tip · a re-save keeps it', JSON.stringify(serializeLevel().tip)===JSON.stringify(d1.tip));
        loadLevelData(j,2); ok('tip · a level without one shows none', levelTip===null&&!ElementIntro.fresh().some(e=>e.tip)); }
      // THE WIN WAITS FOR EVERY MATCH: goals met, this episode's sweep spent, a match still on the board.
      { loadLevelData(j,2); const _cp=window.checkPlayerEnd; let ends=0; window.checkPlayerEnd=()=>{ends++;};
        const _pl=playing; Motion.reset&&Motion.reset(); playing=true; playerMode=true; playerGoals=[{kind:'key',need:1,have:1}]; flyStop=0; flyLock=false;
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c]; if(cd.active){cd.item=null;cd.obs=null;cd.gem=(r+2*c)%4;} }   // no matches anywhere
        try{
          _sweptThisEpisode=true; boardQuiet();
          ok('win · a board at rest ends the level at once', ends===1, ends);
          ends=0; [0,1,2].forEach(c=>{board[8][c].gem=5;});
          _sweptThisEpisode=true; boardQuiet();
          ok('win · a match still waiting to clear holds the win back', ends===0, ends);
          await wait(520);
          ok('win · ...and if nothing resolves it, the level still ends (never hangs)', ends===1, ends);
        } finally { window.checkPlayerEnd=_cp; playing=_pl; playerMode=_pm; playerGoals=_pg; endShowNow(); } }
      loadLevelData(await (await fetch('levels/level-020.json',{cache:'no-cache'})).json(),20);
      ok('day2 · the next level is green again', levelPaint===''&&paintHex()==='#3a9a4a'&&levelFinale===null, levelPaint);
    }

    // ACORNS ARE EASTER EGGS (Jed 2026-11-01). Board eggs wear one of four dyed looks
    // fixed by position; the goal icon is always the golden egg; a file that still says
    // "acorn" (saved before the rename) loads as eggs; and nothing we ship says acorn.
    {
      const looks=new Set(); for(let r=0;r<4;r++)for(let c=0;c<4;c++)looks.add(eggLook(r,c));
      ok('egg · board eggs use exactly the four dyed looks (A B C E — never the gold D)', looks.size===4&&!looks.has('D'), [...looks]);
      ok('egg · a cell always shows the same egg', eggLook(3,7)===eggLook(3,7), eggLook(3,7));
      ok('egg · the goal icon is the golden egg', eggIconSVG(20).includes('#d9a521'), 'not gold');
      ok('egg · a board egg is drawn, not the old lettered tile', !obsSVG(OBS_TYPES.find(o=>o.id==='egg'),30,'B').includes('<text'), 'still a text tile');
      const old={objectives:[{type:'collect',item:'acorn',count:3}],obstacles:[{functionalId:'item.acorn',positions:['R0C0']}]};
      legacyEggs(old);
      ok('egg · a pre-rename file ("acorn") reads as eggs', old.objectives[0].item==='egg'&&old.obstacles[0].functionalId==='item.egg', JSON.stringify(old));
      let saysAcorn=[];
      for(const L of [12,13,14,17,19]){ const t=await (await fetch('levels/level-'+String(L).padStart(3,'0')+'.json',{cache:'no-cache'})).text(); if(/acorn/i.test(t))saysAcorn.push(L); }
      ok('egg · no shipped level still says acorn', saysAcorn.length===0, saysAcorn);
      await startPlayerLevel(12,false); await wait(45);       // L12 has egg goals
      ok('egg · L12 loads with an egg goal', playerGoals.some(g=>g.kind==='egg'), playerGoals.map(g=>g.kind));
    }
    saveTargetBundle=_tgt; bundleEditNum=_edit;

    // THE PLAY-FRAME IS THE GRID'S HEIGHT, NEVER THE BOOSTER LIST'S (Jed 2026-08-27).
    // The rail's cap was `min(100%, …)`, and a percentage is ignored while the browser
    // computes the column's intrinsic height — so #eboost handed #eframe its FULL
    // 11-booster content and the frame outgrew the viewport, pushing the grid and both
    // satellite rails below the top menu ("worthless as an editing tool"). The rail may
    // scroll all it likes; it must never make the frame taller than the board it flanks.
    // The suite reaches here still flagged as play mode, where #eframe is
    // display:contents and #eboost is hidden — measuring there proves nothing.
    // Drop the flag so the editor layout is the one under test.
    const _wasPlaying=document.body.classList.contains('player-playing');
    document.body.classList.remove('player-playing');
    render(); updEditorFrame(); await wait(60);
    const _fr=document.getElementById('eframe').getBoundingClientRect().height;
    const _bh=document.getElementById('board').getBoundingClientRect().height;
    ok('editor · the play-frame is the GRID\'s height, not the booster list\'s',
       _fr>0&&_bh>0&&_fr<=_bh+28, {frame:Math.round(_fr), board:Math.round(_bh)});
    const _sc=document.querySelector('#eboost .bpanel-scroll');
    _sc.scrollTop=99999; const _bot=_sc.scrollTop; _sc.scrollTop=0;
    ok('editor · the booster rail still scrolls inside that height',
       _sc.scrollHeight<=_sc.clientHeight+1 || _bot>0,
       {content:_sc.scrollHeight, visible:_sc.clientHeight, bottomReach:_bot});
    if(_wasPlaying) document.body.classList.add('player-playing');

    // ═══ 6d. NO DEAD ENDS — every screen goes back exactly one step ════════════
    // Jed 2026-08-26: the bundles screen hid the back button entirely, so the only
    // exit was the wordmark (a jump to the landing page, not one step back), and
    // Esc did nothing anywhere. Assert the whole ladder, both directions.
    const backBtn=()=>document.getElementById('pback-top');
    const backShown=()=>backBtn()&&getComputedStyle(backBtn()).display!=='none';
    renderBundles(); await wait(60);
    ok('nav · the bundles screen offers a way back', backShown(), 'back button hidden');
    ok('nav · bundles back is labelled Home, not Bundles', backBtn().textContent===TXT('pback_home'), backBtn().textContent);
    navBack(); await wait(60);
    ok('nav · back from bundles lands on the Create/Explore home',
       document.getElementById('home').style.display==='flex'&&!document.getElementById('player').classList.contains('active'),
       document.getElementById('home').style.display);
    renderGrid(); await wait(60);
    ok('nav · the level grid offers a way back', backShown(), 'back button hidden');
    ok('nav · grid back is labelled Bundles', backBtn().textContent===TXT('pback_bundles'), backBtn().textContent);
    navBack(); await wait(60);
    ok('nav · back from the level grid lands on bundles', lastPView==='bundles', lastPView);
    // Esc closes an overlay BEFORE it navigates — an open panel is the innermost thing.
    renderGrid(); await wait(40);
    document.getElementById('leaderboard').classList.add('open');
    navBack();
    ok('nav · Esc closes an open overlay first', !document.getElementById('leaderboard').classList.contains('open')&&lastPView==='grid', lastPView);
    // …and the qualifying level has no back door out of the front door.
    entranceMode=true; const viewBefore=lastPView; navBack();
    ok('nav · the qualifying level cannot be escaped backwards', lastPView===viewBefore, lastPView);
    entranceMode=false;
    ok('nav · back has ONE definition shared by button and Esc', document.getElementById('pback-top').getAttribute('onclick')==='navBack()', document.getElementById('pback-top').getAttribute('onclick'));
    renderBundles(); await wait(40);

    // ═══ 6e. FLOW PREVIEW WAVE (Jed 2026-08-27, Township parity) ══════════════
    // The preview must start AT THE SOURCE and walk downstream one step at a
    // time — a travelling pulse, not the whole board blinking. Ordering is
    // asserted here because the animation itself cannot be verified headlessly
    // (the browser pane registers CSS animations but never advances their clock).
    // THE FRONT MUST STAY A STRAIGHT LINE. The first build ordered by distance
    // along the flow path, which shatters wherever two paths of different lengths
    // run side by side — L25's outer and inner paths put ADJACENT cells 4 steps
    // apart. These assert the property that was actually wanted: a coherent
    // wavefront, on every level including the awkward one.
    const frontCheck=async(L)=>{
      await startPlayerLevel(L,false); await wait(45);
      if(window.flyover){flyStop=0;flyLock=false;}
      const w=flowWaveOrder();
      let ragged=0, desync=0, mixedDirFronts=0;
      const sizes=[], dirSequence=[];
      w.forEach((cells)=>{
        if(!cells||!cells.length)return;
        const rs=cells.map(x=>x[0]), cs=cells.map(x=>x[1]);
        const sameRow=Math.max(...rs)===Math.min(...rs), sameCol=Math.max(...cs)===Math.min(...cs);
        if(!sameRow&&!sameCol)ragged++;            // a front is one row OR one column, never scattered
        const dirs=new Set(cells.map(([r,c])=>(flow[r]&&flow[r][c])||'down'));
        if(dirs.size>1)mixedDirFronts++;           // one front, one direction of travel
        else{ const d0=[...dirs][0]; if(dirSequence[dirSequence.length-1]!==d0)dirSequence.push(d0); }
        sizes.push(cells.length);
      });
      // Cells that are neighbours AND travel together must light together — this
      // is the L25 failure: outer and inner paths put adjacent cells 4 beats apart.
      const at=new Map();
      w.forEach((cells,d)=>(cells||[]).forEach(([r,c])=>{ if(!at.has(r+','+c))at.set(r+','+c,d); }));
      at.forEach((d,k)=>{
        const [r,c]=k.split(',').map(Number);
        const mine=(flow[r]&&flow[r][c])||'down';
        for(const [nr,nc] of [[r,c+1],[r+1,c]]){
          const nd=at.get(nr+','+nc);
          if(nd===undefined)continue;
          const theirs=(flow[nr]&&flow[nr][nc])||'down';
          if(theirs!==mine)continue;               // different directions: different fronts, fine
          const v=FLOW_VEC[mine];
          const perpendicular=(v[0]!==0)?(nr===r):(nc===c);  // neighbour ACROSS the flow
          if(perpendicular&&Math.abs(nd-d)>0)desync++;       // same front => same beat
        }
      });
      // continuity: no dead beats, and every direction change hands off along flow
      const emptyBeats=w.filter(c=>!c.length).length;
      let brokenTurns=0;
      for(let d=1;d<w.length;d++){
        const prev=w[d-1], cur=w[d];
        if(!prev.length||!cur.length)continue;
        const pd=(flow[prev[0][0]]&&flow[prev[0][0]][prev[0][1]])||'down';
        const cd=(flow[cur[0][0]]&&flow[cur[0][0]][cur[0][1]])||'down';
        if(pd===cd)continue;                       // same direction: ordinary advance
        const feeds=prev.some(([r,c])=>{
          const v=FLOW_VEC[pd];
          return cur.some(([nr,nc])=>r+v[0]===nr&&c+v[1]===nc);
        });
        if(!feeds)brokenTurns++;
      }
      return {ragged,desync,mixedDirFronts,depths:w.length,dirSequence,emptyBeats,brokenTurns,
              minFront:Math.min(...sizes),maxFront:Math.max(...sizes)};
    };
    let fc=await frontCheck(14);
    ok('flow preview · L14 fronts are straight lines', fc.ragged===0, fc);
    ok('flow preview · L14 has no neighbour desync', fc.desync===0, fc);
    ok('flow preview · plain down-flow gives FULL-WIDTH fronts', fc.minFront===fc.maxFront&&fc.maxFront>1, fc);
    fc=await frontCheck(25);
    ok('flow preview · L25 (outer+inner paths) fronts stay straight', fc.ragged===0, fc);
    ok('flow preview · L25 neighbours never fall out of sync', fc.desync===0, fc);
    // Every cell in one front travels the SAME WAY — that is what makes it a front
    // rather than an arbitrary group, and it is why L25 splits into three phases.
    ok('flow preview · every front is one direction only', fc.mixedDirFronts===0, fc);
    ok('flow preview · L25 sweeps down, then right, then up (Township order)',
       fc.dirSequence.join('>')==='down>right>up', fc.dirSequence);
    // THE LONG PATH IS THE METRONOME (Jed 2026-08-27): the beat never stops. No
    // empty beats, and where the front turns, the last cell of the old direction
    // must RELEASE INTO the first cell of the new one — the wave hands off along
    // the real gem path instead of restarting somewhere else.
    ok('flow preview · the beat never stops (no empty beats)', fc.emptyBeats===0, fc.emptyBeats);
    ok('flow preview · the front hands off along the flow when it turns',
       fc.brokenTurns===0, fc.brokenTurns);
    const step=Math.max(22,Math.min(130,Math.round(2600/Math.max(fc.depths,1))));
    ok('flow preview · adaptive step keeps any sweep under ~3.5s', fc.depths*step<3500, fc.depths*step);
    // A one-cell-thin region has no front to draw. Jed's serpentine reverses every
    // row, so no two neighbours travel the same way — single-cell fronts are the
    // CORRECT answer there, not a degenerate one.
    const _R=R,_C=C,_b=board,_f=flow;
    R=9;C=11;board=[];flow=[];
    for(let r=0;r<R;r++){board.push([]);flow.push([]);
      for(let c=0;c<C;c++){board[r].push({gem:null,active:true,obs:null,pu:null,sub:null,item:null});flow[r].push('down');}}
    for(let r=0;r<R;r++){const rt=r%2===0;
      for(let c=0;c<C;c++)flow[r][c]=rt?'right':'left';
      if(r<R-1)flow[r][rt?C-1:0]='down';}
    const sw=flowWaveOrder().filter(c=>c.length);
    ok('flow preview · a reversing serpentine yields single-cell fronts',
       sw.length===99&&sw.every(c=>c.length===1), {fronts:sw.length, sizes:[...new Set(sw.map(c=>c.length))]});
    R=_R;C=_C;board=_b;flow=_f;

    // RENDER-PROOF (Jed 2026-08-27). The wave used to hang its chevrons inside the
    // board's cells, and render() rebuilds the board with `bd.innerHTML=''` — so any
    // re-render mid-sweep deleted the whole wave and it froze wherever it had got to.
    // That is the bug Jed hit trying to clip L25: "it stops in different places, never
    // finishes." The hints now live in their own layer beside the board. These pin
    // that: the sweep draws, a render cannot touch it, and stopping leaves nothing.
    await startPlayerLevel(25,false); await wait(45);
    runFlowSweep();
    // Poll until the sweep has drawn its first chevrons. A fixed sleep here was
    // flaky: the sweep draws over time and 30ms sometimes landed BEFORE the first
    // hint, so `drawn===0` failed both this assert and the layering one below with
    // a misleading message. Waiting for the animation to actually produce output
    // is the correct wait — the assertions are unchanged.
    for(let _i=0;_i<120 && document.querySelectorAll('.flowhint').length===0;_i++) await wait(10);
    const drawn=document.querySelectorAll('.flowhint').length;
    ok('flow preview · a sweep actually draws chevrons', drawn>0, drawn);
    ok('flow preview · hints are NOT children of the board (render() wipes it)',
       drawn>0&&[...document.querySelectorAll('.flowhint')].every(s=>!document.getElementById('board').contains(s)),
       'a hint is parented to a cell');
    render();
    ok('flow preview · a mid-sweep render() cannot kill the wave',
       document.querySelectorAll('.flowhint').length===drawn,
       {before:drawn,after:document.querySelectorAll('.flowhint').length});
    stopFlowPreview();
    ok('flow preview · stopping the preview leaves no hints behind',
       document.querySelectorAll('.flowhint').length===0, document.querySelectorAll('.flowhint').length);

    // Flow glyphs must be DRAWN, not typed. Text characters ('v' a letter, '^' a
    // caret, '<'/'>' math operators) have unrelated shapes and baselines and can
    // never mirror each other — Jed 2026-08-27. One rotated chevron guarantees it
    // geometrically, so assert the rotations really are opposites.
    const rotOf=d=>{const v=FLOW_VEC[d];return Math.round(Math.atan2(v[0],v[1])*180/Math.PI)-90;};
    ok('flow glyph · every direction renders real SVG, not a text character',
       ['down','up','left','right'].every(d=>/<svg/.test(chevronSVG(d,40))&&/<path/.test(chevronSVG(d,40))),
       ['down','up','left','right'].map(d=>chevronSVG(d,40).slice(0,18)));
    ok('flow glyph · up is down rotated 180 (a true mirror)', Math.abs(rotOf('up')-rotOf('down'))===180, [rotOf('up'),rotOf('down')]);
    ok('flow glyph · left is right rotated 180 (a true mirror)', Math.abs(rotOf('left')-rotOf('right'))===180, [rotOf('left'),rotOf('right')]);
    // CONTRAST ON EVERY SURFACE THE SWEEP CROSSES. A single pale-green chevron
    // measured 1.45:1 against the sand of an empty active cell — invisible, which
    // is what Jed caught on L25 (and the same trap as the light-on-sand animation
    // lesson). Two strokes: a dark casing that carries on light cells, a bright
    // core that carries on dark ones. At least one must clear 4.5:1 anywhere.
    const _lum=h=>{const p=[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255)
      .map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));
      return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2];};
    const _ratio=(a,b)=>{const s=[_lum(a),_lum(b)].sort((x,y)=>y-x);return (s[0]+0.05)/(s[1]+0.05);};
    const svgNow=chevronSVG('down',40);
    const strokes=(svgNow.match(/stroke="(#[0-9a-fA-F]{6})"/g)||[]).map(m=>m.slice(8,15));
    ok('flow glyph · chevron is drawn with two strokes (dark casing + bright core)', strokes.length>=2, strokes);
    ['#d4b483','#0d1a0d','#241b30'].forEach(surface=>{
      const best=Math.max(...strokes.map(s=>_ratio(s,surface)));
      ok('flow glyph · legible on '+surface+' (best stroke >= 4.5:1)', best>=4.5, best.toFixed(2));
    });
    ok('flow glyph · all four share one path (identical but for rotation)',
       new Set(['down','up','left','right'].map(d=>chevronSVG(d,40).replace(/rotate\([^)]*\)/,''))).size===1,
       'paths differ beyond rotation');

    // ═══ 7-9. PLAYER-SESSION LAYER (real-vs-sandbox routing, goal loading,
    // bundle-scoped stars) — added 2026-08-25 after TWO regressions shipped
    // live and neither was caught: Session 24's sandbox goal-tracking made
    // togglePlay() unconditionally (a) mark every play-start as sandbox
    // (real player stars silently stopped saving) and (b) overwrite
    // playerGoals from the editor's own state (the qualifying level's Goals
    // panel went blank). Sections 1-6 above never touch playerFinish/
    // togglePlay/PlayerProgress at all — this is the layer both bugs lived
    // in, entirely uncovered until now. Every regression found from here on
    // gets a permanent test here THE SAME SESSION IT'S FOUND — that's the
    // whole point (Jed 2026-08-25: "every time you fix a bug, you break at
    // least one other UX I'd already approved").
    //
    // SAFETY: these tests write real stars through the real functions a
    // player uses. Never let a run touch the actual save or push junk to
    // the live Supabase progress table (auth.js hooks PlayerProgress.set to
    // upsert on every write when signed in — and local dev auto-signs-in
    // anonymously, so this WILL fire against production Supabase if not
    // suppressed). Snapshot .data + .bundle, swap .set for a local-only
    // clone for the duration, hard-restore everything in the nested finally
    // below regardless of pass/fail.
    const _savedData=JSON.parse(JSON.stringify(PlayerProgress.data));
    const _savedBundle=PlayerProgress.bundle;
    const _savedCurBundle=(typeof curBundle!=='undefined')?curBundle:null;
    const _realSet=PlayerProgress.set;
    PlayerProgress.set=function(n,s,rec){ // local-only clone — no cloud push, mirrors the real .set exactly
      const old=this.bucket()[n];
      this.bucket()[n]={s:s,rec:rec||this.record(n)||0,m:(old&&typeof old==='object'&&old.m)||0};
      this.save();
    };
    try {
      // ═══ 7. REAL VS SANDBOX ROUTING (the star-saving regression) ═══════════
      PlayerProgress.data={0:{}}; PlayerProgress.bundle=0; curBundle=null;
      await startPlayerLevel(1,false); await wait(45);
      ok('player · real entry (beginPlaySession) is NOT sandbox', editorSandboxPlay===false, editorSandboxPlay);
      moves=3; playerFinish(true);
      ok('player · a real win writes PlayerProgress (native bundle 0)', PlayerProgress.stars(1)===1, PlayerProgress.stars(1));
      pwinContinue(); // clears the win overlay, mirrors real UI flow — must not throw

      // editor's OWN ▶ Play (no args → sandbox=true default) must still tag
      // itself sandbox, and a "win" while sandboxed must NOT touch PlayerProgress.
      playing=false; togglePlay(); // start branch, sandbox default
      ok('player · editor\'s own ▶ Play still tags itself sandbox', editorSandboxPlay===true, editorSandboxPlay);
      const starsBeforeSandboxWin=PlayerProgress.stars(1);
      curLevelNum=1; playerFinish(true); // routes into sandboxPlayerFinish — must NOT touch PlayerProgress
      ok('player · sandbox play never touches PlayerProgress', PlayerProgress.stars(1)===starsBeforeSandboxWin, PlayerProgress.stars(1));
      document.getElementById('pwin').classList.remove('open');
      togglePlay(); // stop — resets editorSandboxPlay=false, playerMode=false

      // ═══ 8. ENTRANCE GOALS SURVIVE REAL ENTRY (the blank-Goals-panel regression) ═
      startEntrance(); await wait(45);
      ok('player · entrance loads all 5 qualifying goals', playerGoals.length===5, playerGoals.length);
      ok('player · entrance keeps two-stage make→fire PU goals', playerGoals.filter(g=>g.kind==='pu').length===4, playerGoals.filter(g=>g.kind==='pu').length);
      ok('player · entrance keeps its collect goal', playerGoals.some(g=>g.kind==='collect'&&g.need===12), playerGoals.find(g=>g.kind==='collect'));
      leaveEntrance();

      // ═══ 9. BUNDLE-SCOPED PROGRESS ISOLATION ════════════════════════════════
      PlayerProgress.data={0:{}}; PlayerProgress.bundle=0;
      PlayerProgress.set(5,2,10); // native bundle 0, level 5
      PlayerProgress.bundle=424242; // sentinel — never a real bundles.id
      ok('bundle · a fresh community bundle starts with 0 stars on a level the native bundle has starred', PlayerProgress.stars(5)===0, PlayerProgress.stars(5));
      PlayerProgress.set(1,1,5); // community bundle, level 1 — same level number as native L1, must not collide
      PlayerProgress.bundle=0;
      ok('bundle · native progress is untouched by a same-numbered community level', PlayerProgress.stars(5)===2&&PlayerProgress.stars(1)===0, {n5:PlayerProgress.stars(5),n1:PlayerProgress.stars(1)});
      PlayerProgress.bundle=424242;
      ok('bundle · community progress is unaffected by native writes', PlayerProgress.stars(1)===1, PlayerProgress.stars(1));
      resetLevelStars(1); // must delete from the AMBIENT bucket, not PlayerProgress.data[n] directly
      ok('bundle · resetLevelStars clears the current bundle\'s bucket only', PlayerProgress.stars(1)===0, PlayerProgress.stars(1));
      PlayerProgress.bundle=0;
      ok('bundle · resetLevelStars on a community bundle did not touch native', PlayerProgress.stars(5)===2, PlayerProgress.stars(5));

      // ═══ 10. COMMUNITY BUNDLE PLAY, END TO END ══════════════════════════════
      // No real published bundle exists to fetch — stand in with a real level
      // JSON (schema-identical to what submitBundle() actually stores) under a
      // sentinel id, exactly mirroring openCommunityBundle()'s shape.
      const l1json=await (await fetch('levels/level-001.json',{cache:'no-cache'})).json();
      curBundle={ id:424243, title:'Invariants Test Bundle', levels:[l1json] };
      PlayerProgress.bundle=424243; PlayerProgress.data[424243]={};
      startCommunityLevel(1); await wait(45);
      ok('community · startCommunityLevel is real play, not sandbox', editorSandboxPlay===false, editorSandboxPlay);
      moves=2; playerFinish(true);
      ok('community · a win stars the COMMUNITY bucket only', PlayerProgress.stars(1)===1, PlayerProgress.stars(1));
      PlayerProgress.bundle=0;
      ok('community · native L1 stars untouched by community L1 win', PlayerProgress.stars(1)===0, PlayerProgress.stars(1));
      PlayerProgress.bundle=424243;
      pwinContinue(); // win → should route to renderCommunityGrid(), not native renderGrid()
      ok('community · pwinContinue after a win returns to the COMMUNITY grid title', document.getElementById('pgrid-title').textContent===curBundle.title, document.getElementById('pgrid-title').textContent);
      exitToGrid(); // idempotent re-check via the other exit path
      ok('community · exitToGrid also returns to the COMMUNITY grid', document.getElementById('pgrid-title').textContent===curBundle.title, document.getElementById('pgrid-title').textContent);
      playerBack();
      ok('community · playerBack resets to native context (bundle 0, curBundle null)', PlayerProgress.bundle===0&&curBundle===null, {bundle:PlayerProgress.bundle,curBundle});

    // ═══ 11b. BOARD MOTION REGISTRY (the `animating` boolean's replacement) ═══
    // The boolean is GONE — that is the point, not a detail: two sources of truth
    // for "may the player act?" is how the flag drifted wrong in the first place.
    // Today every claim is board-wide, so these answers must match the old flag's
    // exactly. The narrow-claim tests below are the mechanism Rule A / Still Water
    // stand on, proven before either rule exists.
    {
      await startPlayerLevel(1,false); await wait(45);
      ok('motion · the global `animating` boolean no longer exists', typeof window.animating==='undefined'&&(()=>{try{animating;return false;}catch(e){return true;}})(), typeof window.animating);
      Motion.releaseAll();
      ok('motion · a settled board is quiet everywhere', !Motion.busy()&&Motion.quietAt(0,0)&&Motion.quietAt(R-1,C-1), Motion.tags());
      Motion.claim('test-board');
      ok('motion · a board-wide claim reads busy', Motion.busy(), Motion.tags());
      ok('motion · a board-wide claim silences every cell (today\'s behaviour, exactly)',
         !Motion.quietAt(0,0)&&!Motion.quietAt(R-1,C-1)&&!Motion.quietAt((R/2)|0,(C/2)|0), 'a cell stayed quiet under a board-wide claim');
      Motion.releaseAll();
      ok('motion · releaseAll clears every claim', !Motion.busy()&&Motion.tags().length===0, Motion.tags());

      // The seam itself: a claim that covers PART of the board leaves the rest quiet.
      Motion.claim('test-narrow',[[0,0],[0,1]]);
      ok('motion · a narrow claim is busy but only where it claims',
         Motion.busy()&&!Motion.quietAt(0,0)&&!Motion.quietAt(0,1)&&Motion.quietAt(R-1,C-1), Motion.tags());
      Motion.release('test-narrow');
      ok('motion · release(tag) drops exactly that claim', !Motion.busy(), Motion.tags());
      Motion.claim('a',[[1,1]]); Motion.claim('b',[[2,2]]);
      ok('motion · claims compose — a cell is busy if ANY claim covers it',
         !Motion.quietAt(1,1)&&!Motion.quietAt(2,2)&&Motion.quietAt(3,3), Motion.tags());
      Motion.release('a');
      ok('motion · releasing one claim leaves the other standing', Motion.quietAt(1,1)&&!Motion.quietAt(2,2), Motion.tags());
      Motion.releaseAll();

      // Input must actually obey the registry — the reason it exists.
      const before=JSON.stringify(board);
      Motion.claim('test-lock');
      playTap(1,1); playTap(1,2);
      ok('motion · a claimed cell refuses a play tap', JSON.stringify(board)===before, 'the board moved under a claim');
      Motion.releaseAll();

      // AN INVALID SWAP IS NOT A MOVE (Jed's nephew, 2026-11-24). The bounce-back and its
      // `return` sat inside a line comment from 2026-07-24, so a no-match swap snapped back
      // AND counted a move. Find a real adjacent pair whose swap makes no match, play it.
      await startPlayerLevel(1,false); await wait(45); selCell=null;
      const plain=(r,c)=>board[r][c].active&&board[r][c].gem!==null&&!board[r][c].obs&&!board[r][c].pu&&!board[r][c].item&&!isChained(r,c);
      let dud=null;
      for(let r=0;r<R&&!dud;r++)for(let c=0;c+1<C&&!dud;c++){
        if(!plain(r,c)||!plain(r,c+1)||board[r][c].gem===board[r][c+1].gem||wallBetween(r,c,r,c+1))continue;
        const g=board[r][c].gem; board[r][c].gem=board[r][c+1].gem; board[r][c+1].gem=g;   // try it on paper
        if(!findPatterns(r,c+1,r,c).length)dud=[r,c];
        board[r][c+1].gem=board[r][c].gem; board[r][c].gem=g;                               // put it back
      }
      { const mv0=moves, b0=JSON.stringify(board.map(row=>row.map(cd=>cd.gem)));
        if(dud){ playTap(dud[0],dud[1]); playTap(dud[0],dud[1]+1); }
        for(let i=0;i<40&&Motion.busy();i++) await wait(50);
        ok('swap · an invalid swap bounces back and does NOT count a move',
           !!dud&&moves===mv0&&JSON.stringify(board.map(row=>row.map(cd=>cd.gem)))===b0&&!Motion.busy(), {dud,moves,mv0});
      }

      // NO CLAIM MAY OUTLIVE ITS MOVE. A leaked claim is the new shape of the old
      // bug — a board that never accepts input again — so a real detonation is run
      // end to end and the registry must come back empty on its own.
      // NOTE: a real level board, deliberately NOT wipe()d — a board of one colour
      // re-matches on every refill and cascades forever, which would read as a leak.
      await startPlayerLevel(1,false); await wait(45);
      ok('motion · an idle board holds no claims', !Motion.busy(), Motion.tags());
      const hit=[]; for(let r=0;r<R&&hit.length<3;r++)for(let c=0;c<C&&hit.length<3;c++)
        if(board[r][c].active&&board[r][c].gem!==null&&!board[r][c].obs&&!board[r][c].pu&&!board[r][c].item)hit.push([r,c]);
      applyEffects(hit,hit[0][0],hit[0][1],[]);
      ok('motion · firing effects claims the board', Motion.busy(), Motion.tags());
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);   // let the cascade run itself out
      ok('motion · the claim is released when the cascade ends (no leak)', !Motion.busy(), Motion.tags());
      ok('motion · every cell is playable again afterwards', Motion.quietAt(0,0)&&Motion.quietAt(R-1,C-1), 'a cell stayed locked');
    }

    // ═══ 11g. A QUIET BOARD NEVER HOLDS AN UNRESOLVED MATCH ═══════════════════
    // THE L25 FREEZE (Jed, first hand-test of Still Water): swap at the entry
    // point, then swap downstream into the first one's falling water. The second
    // swap COMMITS, but resolve() refuses its match because the other chain owns
    // those cells — and if that chain has already scanned, nobody ever comes back
    // for it. The move counted, nothing happened, and the board reads as frozen.
    // The rule that makes it impossible: the last chain standing sweeps.
    {
      await startPlayerLevel(1,false); await wait(45);
      const A=GEM_POOL[0],B=GEM_POOL[1],D=GEM_POOL[2];
      Motion.releaseAll(); playing=true;
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
        cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;
        cd.gem=[A,B,D][(r+c)%3]; }
      for(let c=0;c<3;c++)board[R-1][c].gem=A;          // one plain match, nothing else

      // Another chain owns exactly those cells — resolve must refuse them...
      const owner=Motion.newChain('other');
      Motion.claim(owner+'/fall',[[R-1,0],[R-1,1],[R-1,2]]);
      const mine=Motion.newChain('swap');
      Motion.claim(mine+'/swap',[[0,0],[0,1]]);
      resolve(findPatterns(-1,-1,-1,-1),-1,-1,JSON.parse(JSON.stringify(board)),-1,-1,mine);
      for(let i=0;i<40&&Motion.tags().some(t=>t.indexOf(mine+'/')===0);i++) await wait(50);
      ok('sweep · a match owned by another chain is left alone while that chain runs',
         board[R-1][0].gem===A&&board[R-1][1].gem===A&&board[R-1][2].gem===A, 'it was resolved by the wrong chain');

      // ...and when the owner finishes, the LAST chain standing must clean it up.
      Motion.releaseChain(owner);
      cascadeEnd(Motion.newChain('last'));
      for(let i=0;i<80&&Motion.busy();i++) await wait(50);
      ok('sweep · a quiet board holds NO unresolved match (the L25 freeze)',
         find3().length===0, find3().length+' matches left sitting on a settled board');
      let empt=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
        if(cd.active&&!cd.obs&&!cd.item&&!cd.pu&&cd.gem===null&&!cd.startEmpty)empt++;}
      ok('sweep · and it refilled what the sweep cleared', empt===0, empt);

      // I6 — A MATCH READS REST ONLY. The sweep fires on quiet-by-CLAIMS, which is
      // NOT quiet-by-REST: a run can be 3-in-a-row in the board array while one of its
      // gems still owes a fall (a hole beneath it). Jed caught this by eye on L25 —
      // "matches turning into clovered cells where there are no gems to even match":
      // the sweep cleared (and clovered) a run a SETTLED board would have dissolved.
      // The tell is timing: the broken sweep clears SYNCHRONOUSLY inside boardQuiet
      // (resolve → clearCellD, no timer); the fix fills first (settleAndCascade, a
      // timer) and never clears the run synchronously. So we read the clear log the
      // instant boardQuiet() returns — before any random refill can form a real match.
      {
        Motion.releaseAll();
        await startPlayerLevel(25,false); await wait(60); if(window.flyover){flyStop=0;flyLock=false;}
        const K=GEM_POOL[0], J=GEM_POOL[1];
        for(const [r,c] of [[0,0],[0,1],[0,2]]){ const cd=board[r][c]; cd.gem=K; cd.pu=null; cd.sub='clover'; cd.active=true; cd.obs=null; }
        board[1][0].gem=J; board[1][2].gem=J; board[1][0].active=true; board[1][2].active=true; // filled, no extension
        board[1][1].gem=null; board[1][1].active=true; board[1][1].obs=null;                    // the hole under the middle
        const swClears=[]; const _oc=clearCell; window.clearCell=function(r,c,...a){ swClears.push(r+','+c); return _oc.apply(this,[r,c,...a]); };
        Motion.newChain('reset'); Motion.releaseAll(); playing=true;   // 'reset' (non-sweep tag) clears _sweptThisEpisode
        const gapNow=fillableGap();
        boardQuiet();                                                  // <- synchronous portion decides fill-vs-match
        const clearedTheRun = ['0,0','0,1','0,2'].some(k=>swClears.includes(k));
        window.clearCell=_oc;
        ok('sweep · sees the unsettled board as unfinished (a hole under the run)', gapNow===true, 'no gap seen — scenario invalid');
        ok('sweep · never clears a run whose gem still owes a fall (I6, the L25 phantom clear)',
           clearedTheRun===false, 'the sweep phantom-cleared '+swClears.filter(k=>['0,0','0,1','0,2'].includes(k)).join(' '));
        await wait(700); Motion.releaseAll(); playing=false;           // let the fill timer finish harmlessly
      }

      // THE L23 HALF: no match left over, just a HOLE. One chain's clear can land
      // after another chain's gravity has already run, and the hole it leaves has
      // nobody to fill it — the board goes quiet with empty cells and a level that
      // can no longer be finished. Caught by fuzzing L23, round 1, cell [5,5].
      Motion.releaseAll();
      await startPlayerLevel(1,false); await wait(45); playing=true;
      board[2][2].gem=null; board[2][3].gem=null; board[3][4].gem=null;
      ok('sweep · a hole on a settled board is recognised as unfinished business', fillableGap(), 'fillableGap said no');
      cascadeEnd(Motion.newChain('last'));
      const holes2=()=>{let h=0;for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
        if(cd.active&&!cd.obs&&!cd.item&&!cd.pu&&cd.gem===null&&!cd.startEmpty)h++;}return h;};
      for(let i=0;i<160&&holes2();i++) await wait(50);
      ok('sweep · a quiet board holds NO fillable gap (the L23 freeze)', holes2()===0, holes2()+' cells left empty');

      // ...and a canal cell with nothing upstream is NOT a gap — otherwise L25's
      // whole canal reads as broken and every move chases holes that belong there.
      await startPlayerLevel(25,false); await wait(60);
      ok('sweep · L25\'s empty canal is not mistaken for a gap', !fillableGap(), 'the canal was read as unfinished');
      Motion.releaseAll(); playing=false;
    }

    // ═══ 11o. TWO SPEED DIALS, TWO UNIVERSES — NEITHER LEAKS ══════════════════
    // History: the dial started as one global serving both worlds AND persisted, so
    // an architect who set ½× while building a serpentine had every real Explore
    // session slowed forever with no player-side control (Jed, 2026-08-30). The first
    // fix locked real players to 1×. The SECOND (Jed 2026-09-16) gave the player their
    // OWN dial: a separate variable (playerSpeed) with its own storage and buttons, so
    // a player picks their speed while the architect's dial still can't reach them and
    // vice-versa. This block guards that separation both ways — the real invariant is
    // isolation, not "players are 1×" ([[project_boolean_universe_separators]]).
    {
      const wasArch=architectSpeed, wasPlayer=playerSpeed, wasPM=playerMode, wasSB=editorSandboxPlay;
      try{
        // A real player now runs at THEIR chosen speed, not a hardcoded 1×.
        playerMode=true; editorSandboxPlay=false;
        setPlayerSpeed(0.5); ok('speed · a real player runs at their OWN chosen speed', spd()===0.5, spd());
        setPlayerSpeed(2);   ok('speed · the player dial goes fast as well as slow', spd()===2, spd());
        // The editor + its sandbox still honour the ARCHITECT dial (that is where slow-mo lives).
        setPlaybackSpeed(0.5);
        playerMode=false; editorSandboxPlay=false; ok('speed · the editor honours the architect dial', spd()===0.5, spd());
        playerMode=true;  editorSandboxPlay=true;  ok('speed · editor sandbox play honours it too', spd()===0.5, spd());
        // ISOLATION — the whole point. Architect 2×, player ½× at the same time:
        // the player sees ONLY their ½×, the editor sees ONLY its 2×. Neither leaks.
        setPlaybackSpeed(2); setPlayerSpeed(0.5);
        playerMode=true;  editorSandboxPlay=false; ok('speed · the architect dial cannot leak into a real session', spd()===0.5, spd());
        playerMode=false; editorSandboxPlay=false; ok('speed · the player dial cannot leak into the editor',      spd()===2,   spd());
        // The fall plan is built from the EFFECTIVE speed: a player at 1× really falls
        // faster than a half-speed editor session.
        setPlaybackSpeed(0.5); setPlayerSpeed(1);
        playerMode=false; await startPlayerLevel(1,false); await wait(45);
        playerMode=false; board[3][3].gem=null;
        const slow=fallFlightPlan(gravityWithMap());
        await startPlayerLevel(1,false); await wait(45);
        playerMode=true; editorSandboxPlay=false; board[3][3].gem=null;
        const real=fallFlightPlan(gravityWithMap());
        ok('speed · a 1x player fall really is faster than a half-speed editor one',
           slow.length&&real.length&&real[0].dur<slow[0].dur,
           {editorDur:Math.round((slow[0]||{}).dur),playerDur:Math.round((real[0]||{}).dur)});
      } finally { setPlaybackSpeed(wasArch); setPlayerSpeed(wasPlayer); playerMode=wasPM; editorSandboxPlay=wasSB; }
    }

    // ═══ 11p. YOU CANNOT AIM AT A MOVING TARGET ═══════════════════════════════
    // Jed, 2026-08-30, and he was delighted about it: swap a Ball into a Grasshopper
    // and "it clears — so when I'm trying to aim at a cell position, it's already
    // moving. Reticle can't function properly." The combo consumed both power-ups,
    // released the board, the quiet sweep poured gems into the fresh holes, and THEN
    // the reticle opened over a board in motion. The same rule as a blast never
    // firing into moving water, seen from the player's side of the glass.
    {
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll();
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
        cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;
        cd.gem=GEM_POOL[(r+c)%3];}
      playing=true; playerMode=true; selCell=null;
      choosingRainbow=null; choosingGrasshopper=null;
      // Ball ⇄ Grasshopper: the combo that asks the player a question.
      board[3][3].gem=null; board[3][3].pu='rainbow';
      board[3][4].gem=null; board[3][4].pu='helicopter';
      const chain=Motion.newChain('swap');
      startPUCombo(3,4,3,3,chain);
      await wait(120);
      ok('aim · the combo really did stop to ask the player something',
         !!(choosingRainbow||choosingGrasshopper), {choosingRainbow,choosingGrasshopper});
      // While the question stands, the board must not move under the answer.
      let moved=0;
      const before=board.map(row=>row.map(x=>x.gem));
      for(let i=0;i<12;i++){
        await wait(60);
        for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].gem!==before[r][c])moved++;
        if(moved)break;
      }
      ok('aim · the board holds still while the player is choosing', moved===0, moved+' cells changed under the reticle');
      ok('aim · and no refill is running underneath it', !_fallActive&&!_fallQueue.length, {_fallActive,q:_fallQueue.length});
      // Jed 2026-12-02 (Ball ⇄ Dragonfly): both cells went BLANK while waiting and the
      // lasers fired out of an empty cell. Now the pair stays on the board until the pick,
      // and (Jed 2026-12-03) circles the midpoint of the swap as two overlay actors.
      ok('aim · both power-ups stay in their swapped cells while waiting',
         board[3][3].pu==='rainbow'&&board[3][4].pu==='helicopter', {ball:board[3][3].pu,partner:board[3][4].pu});
      render();
      const orbitTags=[[3,3],[3,4]].map(([r,c])=>{const el=document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);return !!(el&&el.classList.contains('combo-orbit'));});
      ok('aim · their cells hand the art to the orbit', orbitTags.every(Boolean), orbitTags);
      ok('aim · and the pair circles (two orbit actors)', !!(comboOrbit&&comboOrbit.actors.length===2&&comboOrbit.actors.every(a=>a.isConnected)), comboOrbit&&comboOrbit.actors.length);
      // The pick consumes the pair and starts the conversion from the Ball's cell.
      let pr=-1,pc=-1;
      for(let r=0;r<R&&pr<0;r++)for(let c=0;c<C;c++)if(board[r][c].gem!==null&&!board[r][c].pu){pr=r;pc=c;break;}
      if(pr>=0)playTap(pr,pc);
      ok('aim · the colour pick consumes the pair', !board[3][3].pu&&!board[3][4].pu&&!choosingRainbow, {ball:board[3][3].pu,partner:board[3][4].pu,choosing:!!choosingRainbow});
      ok('aim · the orbit stops and the pair throbs in its cells', !comboOrbit&&document.querySelectorAll('.combo-throb-actor').length===2, {orbit:!!comboOrbit,throbbers:document.querySelectorAll('.combo-throb-actor').length});
      endShowNow();
      choosingRainbow=null; choosingGrasshopper=null; Motion.releaseAll(); playing=false;
    }

    // ═══ 11p2. EVERY COMBO CIRCLES FIRST ═════════════════════════════════════
    // Jed 2026-12-04: the orbit belongs to every PU combination. A combo with no
    // question to ask (Fly⇄Fly here) circles for one breath, THEN fires; leaving the
    // board mid-orbit cancels it without firing onto whatever board comes next.
    {
      const setup=async()=>{
        await startPlayerLevel(1,false); await wait(45); Motion.releaseAll();
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
          cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;
          cd.gem=GEM_POOL[(r+c)%3];}
        playing=true; playerMode=true; selCell=null; choosingRainbow=null; choosingGrasshopper=null;
        board[3][3].gem=null; board[3][3].pu='rocket_h';
        board[3][4].gem=null; board[3][4].pu='rocket_v';
        startPUCombo(3,4,3,3,Motion.newChain('swap'));
      };
      await setup(); await wait(120);
      ok('orbit · a Fly⇄Fly pair circles before it fires',
         !!(comboOrbit&&comboOrbit.actors.length===2)&&board[3][3].pu==='rocket_h'&&board[3][4].pu==='rocket_v',
         {orbit:!!comboOrbit,pus:[board[3][3].pu,board[3][4].pu]});
      for(let i=0;i<40&&comboOrbit;i++) await wait(50);
      ok('orbit · after one breath it stops and the combo fires', !comboOrbit&&!board[3][3].pu&&!board[3][4].pu,
         {orbit:!!comboOrbit,pus:[board[3][3].pu,board[3][4].pu]});
      // let the first combo's beams finish — a row-3 rocket still in flight would take the next pair
      // (settled AND nothing claimed — the first combo's chain still had timers pending after the board looked still)
      for(let i=0;i<160&&(Motion.tags().length||!boardSettled());i++) await wait(50);
      await wait(400);
      endShowNow(); Motion.releaseAll();
      await setup(); await wait(120);
      clearChoosing();   // leaving the board mid-orbit
      await wait(COMBO_ORBIT_MS+300);
      ok('orbit · leaving mid-orbit cancels the combo (nothing fires)', !comboOrbit&&board[3][3].pu==='rocket_h'&&board[3][4].pu==='rocket_v',
         {orbit:!!comboOrbit,pus:[board[3][3].pu,board[3][4].pu]});
      choosingRainbow=null; choosingGrasshopper=null; Motion.releaseAll(); playing=false;
    }

    // ═══ 11q. A WON LEVEL PLAYS OUT, THEN CELEBRATES ══════════════════════════
    // REVERSED 2026-11-18 (Jed: "Let's not start the victory display until the game
    // board cascades have completely finished."). The win now waits for the board to
    // come fully to rest — every power-up the winning move launched plays out, THEN
    // the victory display opens. History of the old rule, kept for the record —
    // Jed, 2026-08-30, from Township: all but one gem collected, the player fires a
    // Ball+Grasshopper as his last move — "the animation ends once the FIRST
    // Grasshopper clears it. There is no reason to continue showing 18 more
    // Grasshoppers land — the level is won." Ours judged the result only after every
    // cinematic finished, so a swarm launched on the winning move made the player sit
    // through the rest of a decided game.
    {
      const _set=PlayerProgress.set; PlayerProgress.set=()=>{};   // never touch the real save
      try{
        await startPlayerLevel(1,false); await wait(45); Motion.releaseAll();
        wipe(GEM_POOL[1]); playing=true; playerMode=true;
        playerGoals=[{kind:'collect',gemIdx:GEM_POOL[1],need:1,have:0,name:'test'}];
        let fired=0;
        const _sfx=SFX.play.bind(SFX);
        SFX.play=function(k){ if(k==='detonate')fired++; return _sfx(k); };
        const q=[]; for(let i=0;i<12;i++)q.push({pu:'helicopter',r:1+(i%4),c:1+((i*2)%5)});
        const queued=q.length;   // applyEffects SHIFTS the queue it is given — read the count first
        try{
          applyEffects([],2,2,q);
          for(let i=0;i<120&&playing;i++) await wait(50);
        } finally { SFX.play=_sfx; }
        ok('won · the level ends once the board is at rest', playing===false, {playing,fired});
        ok('won · every power-up the winning move launched plays out', fired>=queued, fired+' of '+queued+' detonations played');
        ok('won · nothing is left claimed or in the air',
           Motion.tags().every(t=>t==='overlay')&&(document.getElementById('fly-layer')||{children:[]}).children.length===0,
           {claims:Motion.tags()});
      } finally {
        PlayerProgress.set=_set; playerGoals=[]; playing=false; Motion.releaseAll();
      }
    }

    // ═══ 11m. ONE RIVER, ONE SPRING ═══════════════════════════════════════════
    // Jed, 2026-08-30: "gems are filling from the top right cell. But the only
    // source of new gems should be the top left cell." Every TURN in a river had its
    // own private spring: the feedability fixpoint asked "is the cell directly
    // upstream ALONG MY OWN FLOW fed?", which is the same question as the entry test
    // only while the whole board flows one way. A serpentine's turn cell flows DOWN,
    // so its "upstream" is the cell above it — off the board — and it was declared
    // starved and PROMOTED TO A SOURCE. Both now ask Jed's river question: does some
    // neighbour RELEASE INTO me?
    {
      const _R=R,_C=C,_b=board,_f=flow;
      R=9;C=11;board=[];flow=[];
      for(let r=0;r<R;r++){board.push([]);flow.push([]);
        for(let c=0;c<C;c++){board[r].push({gem:GEM_POOL[(r*3+c)%GEM_POOL.length],active:true,obs:null,pu:null,sub:null,item:null});flow[r].push('down');}}
      for(let r=0;r<R;r++){const rt=r%2===0;
        for(let c=0;c<C;c++)flow[r][c]=rt?'right':'left';
        if(r<R-1)flow[r][rt?C-1:0]='down';}
      for(let c=0;c<C;c++)board[0][c].gem=null;      // drain the top row
      board[1][C-1].gem=null;                        // and the cell past the first turn
      const spawns=gravityWithMap().filter(m=>m.isNew);
      const origins=[...new Set(spawns.map(m=>m.path[0].r+','+(m.path[0].c<0?'offLeft':m.path[0].c)))];
      ok('river · a serpentine has exactly ONE spring', origins.length===1, origins);
      ok('river · and it is the top-left cell, not a turn', origins[0]==='0,offLeft', origins);
      ok('river · the drained row really was refilled', spawns.length>=C, spawns.length+' spawns for '+C+' cells');
      R=_R;C=_C;board=_b;flow=_f;
    }

    // ═══ 11n. A BLAST NEVER FIRES INTO MOVING WATER ═══════════════════════════
    // Jed: "when I fire a dragonfly at a scarab when the row above him is in motion,
    // the cells within his range do not get cleared." The refill pump let the MODEL
    // run ahead of the picture — a gem still visibly falling is already at its
    // destination in the data, so a blast resolving in that window clears what the
    // data says and misses what the player aimed at. Blasts now wait for the air to
    // clear. (The refill still happens BETWEEN blasts; that is the whole gain.)
    {
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll();
      wipe(GEM_POOL[1]); playing=true;
      // Count REAL detonations, not calls to the queue runner: the group fires them
      // all inside one call now, so counting calls counted 1 and proved nothing.
      // Hook the one sound every real detonation plays. (puFired only fires for a
      // power-up taken OFF THE BOARD — these four arrive already consumed, so it
      // counted zero. Counting calls to the queue runner was no better: the group
      // fires them all inside a single call.)
      // Since 2026-12-01 the Dragonfly and Scarab play their OWN blast sounds
      // (SFX.dragonfly / SFX.scarab) instead of the shared 'detonate' thud, so all
      // three are hooked — one of them plays per real detonation.
      let firedMidAir=0, firedTotal=0, fireTimes=[];
      const fired=()=>{ firedTotal++; fireTimes.push(performance.now());
        if(_fallActive||_fallQueue.length)firedMidAir++; };
      const _sfx=SFX.play.bind(SFX), _fly=SFX.dragonfly, _scar=SFX.scarab;
      SFX.play=function(k){ if(k==='detonate')fired(); return _sfx(k); };
      SFX.dragonfly=function(){ fired(); return _fly.call(SFX); };
      SFX.scarab=function(){ fired(); return _scar.call(SFX); };
      try{
        applyEffects([],2,2,[{pu:'bomb',r:2,c:2},{pu:'rocket_h',r:4,c:4},{pu:'rocket_v',r:1,c:5},{pu:'bomb',r:3,c:1}]);
        for(let i=0;i<200&&Motion.busy();i++) await wait(50);
      } finally { SFX.play=_sfx; SFX.dragonfly=_fly; SFX.scarab=_scar; }
      ok('blast · a chain of power-ups really did play', firedTotal>=3, firedTotal);
      ok('blast · none of them fired while gems were still in the air', firedMidAir===0, firedMidAir+'/'+firedTotal+' fired mid-air');
      // ONE INPUT, ONE EXPLOSION: four power-ups from a single event go TOGETHER,
      // not one per settle beat. Before the group, each waited for the whole cascade
      // — Jed saw a Grasshopper's "+" bloom out of a resting gem long after the
      // Scarab that caught it.
      ok('blast · power-ups from one input fire together, not one per cascade',
         fireTimes.length<2 || (fireTimes[fireTimes.length-1]-fireTimes[0])<900,
         Math.round((fireTimes[fireTimes.length-1]||0)-(fireTimes[0]||0))+'ms from first to last of '+firedTotal);
    }

    // ═══ 11l. GEMS MAY NEVER OVERLAP ══════════════════════════════════════════
    // Jed, 2026-08-30, on Stellar Dancing Pangolin's serpentine: gems drawing through
    // each other even at half speed — "that would defy basic laws of physics, and
    // never happens in Township". This replays fallFlightPlan() — the renderer's OWN
    // timing, not a copy of it — and walks every flight forward looking for two gems
    // in the same place at once. Before the convoy rule: 129 collision samples in one
    // pass on the 9x11 serpentine, worst separation 0.278 of a cell.
    {
      const collisionsIn=(moves)=>{
        const plan=fallFlightPlan(moves);
        const flights=plan.map((f,id)=>{
          const wps=f.path, seg=[0]; let tot=0;
          for(let i=1;i<wps.length;i++){tot+=Math.hypot(wps[i].r-wps[i-1].r,wps[i].c-wps[i-1].c);seg.push(tot);}
          return {id,delay:f.delay,dur:f.dur,wps,seg,tot:Math.max(tot,1e-6)};
        });
        const posAt=(f,t)=>{ const u=(t-f.delay)/f.dur; if(u<0||u>1)return null;
          const d=(u*u)*f.tot; let i=1; while(i<f.seg.length-1&&f.seg[i]<d)i++;
          const a=f.wps[i-1],b=f.wps[i],k=(d-f.seg[i-1])/((f.seg[i]-f.seg[i-1])||1);
          return {r:a.r+(b.r-a.r)*k,c:a.c+(b.c-a.c)*k}; };
        const end=flights.length?Math.max(...flights.map(f=>f.delay+f.dur)):0;
        // Only what the PLAYER can see. Gems above the board are inside the spawn
        // chute, which the active-cell mask on #fly-layer hides completely — two of
        // them sharing a spot up there is invisible, and failing on it would be
        // testing a place with nothing drawn in it. Counted separately, not ignored.
        const visible=p=>{const r=Math.round(p.r),c=Math.round(p.c);
          return r>=0&&r<R&&c>=0&&c<C&&board[r][c].active;};
        let hits=0, masked=0, worst=null;
        for(let t=0;t<=end;t+=10){
          const live=flights.map(f=>({f,p:posAt(f,t)})).filter(x=>x.p);
          for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++){
            const d=Math.hypot(live[i].p.r-live[j].p.r,live[i].p.c-live[j].p.c);
            if(d>=0.5)continue;
            if(visible(live[i].p)&&visible(live[j].p)){hits++; if(!worst||d<worst)worst=+d.toFixed(3);}
            else masked++;
          }
        }
        return {hits,masked,worst,flights:flights.length,convoys:new Set(plan.map(f=>f.dur+':'+f.delay)).size};
      };

      // (a) Jed's 9x11 serpentine — every row reverses, so a corridor runs sideways.
      const _R=R,_C=C,_b=board,_f=flow;
      R=9;C=11;board=[];flow=[];
      for(let r=0;r<R;r++){board.push([]);flow.push([]);
        for(let c=0;c<C;c++){board[r].push({gem:GEM_POOL[(r*3+c)%GEM_POOL.length],active:true,obs:null,pu:null,sub:null,item:null});flow[r].push('down');}}
      for(let r=0;r<R;r++){const rt=r%2===0;
        for(let c=0;c<C;c++)flow[r][c]=rt?'right':'left';
        if(r<R-1)flow[r][rt?C-1:0]='down';}
      [[4,3],[4,4],[4,7],[6,2],[6,8],[8,5]].forEach(([r,c])=>{board[r][c].gem=null;});
      const serp=collisionsIn(gravityWithMap());
      ok('physics · serpentine: no two gems ever occupy the same place', serp.hits===0, serp);
      ok('physics · the serpentine fixture really does animate a crowd', serp.flights>20, serp.flights);

      // (b) straight-down flow must still break into independent column convoys, or
      //     every short drop would be slowed to the longest fall on the board.
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){flow[r][c]='down';board[r][c].gem=GEM_POOL[(r*3+c)%GEM_POOL.length];}
      [[4,3],[5,3],[6,3],[4,7],[7,1],[8,9]].forEach(([r,c])=>{board[r][c].gem=null;});
      const down=collisionsIn(gravityWithMap());
      ok('physics · straight-down flow: no overlap either', down.hits===0, down);
      ok('physics · separate columns keep separate clocks (short drops stay snappy)', down.convoys>1, down);
      R=_R;C=_C;board=_b;flow=_f;

      // (c) the shipped levels, cleared the way PLAY clears them — a match's worth
      //     of cells, several times over, which is the contract a player can see.
      //     (A whole-board wipe — an Akasha Ball × Ball — still produces sub-cell
      //     overlaps on the hole levels L2/L7, where gems route around interior
      //     holes on paths that genuinely cross. Measured, not hidden: see
      //     CURRENT_STATUS. That is a gravity-routing question, not this timing one,
      //     and pinning it here would assert a fix that has not been made.)
      for(const L of [2,7,14,25]){
        let dirty=0;
        for(let k=0;k<6;k++){
          await startPlayerLevel(L,false); await wait(45);
          if(window.flyover){flyStop=0;flyLock=false;}
          const hit=[];
          for(let r=0;r<R&&hit.length<5;r++)for(let c=0;c<C&&hit.length<5;c++)
            if(board[r][c].active&&board[r][c].gem!==null&&!board[r][c].obs&&!board[r][c].item&&((r+c+k)%5===0))hit.push([r,c]);
          hit.forEach(([r,c])=>{board[r][c].gem=null;});
          if(collisionsIn(gravityWithMap()).hits)dirty++;
        }
        ok('physics · L'+L+': no two gems overlap on a real clear', dirty===0, dirty+'/6 passes overlapped');
      }

      // (d) A SHORT FALL MUST STAY SHORT. Jed's second report: "empty cells scattered
      //     throughout, not being refilled" — I had given every gem in a convoy one
      //     shared duration, so a one-cell drop was held airborne as long as a
      //     seven-cell spawn and its column read as empty the whole time. The gem's
      //     own √span duration is what makes a convoy rigid AND quick: same
      //     acceleration for everyone, each stopping at its own cell.
      await startPlayerLevel(1,false); await wait(45);
      {
        const A=GEM_POOL[0],B=GEM_POOL[1],D=GEM_POOL[2];
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
          cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.startEmpty=false;cd.sub=null;
          cd.gem=[A,B,D][(r+c)%3];}
        // TWO gaps at different heights in one column: the gems between them move 1
        // cell, the ones above move more. A single match-3 makes every gem in the
        // column travel the SAME distance, which compares nothing — that fixture
        // passed while the bug was live.
        board[5][3].gem=null; board[2][3].gem=null;
        const plan=fallFlightPlan(gravityWithMap());
        const spans=plan.map(f=>f.span), durs=plan.map(f=>f.dur);
        const shortest=plan.reduce((a,b)=>a.span<=b.span?a:b), longest=plan.reduce((a,b)=>a.span>=b.span?a:b);
        ok('physics · a vertical match-3 really does mix travel distances',
           Math.max(...spans)-Math.min(...spans)>0.9, spans);
        ok('physics · a short drop is NOT held to the longest fall in its convoy',
           shortest.dur < longest.dur - 1, {shortSpan:shortest.span,shortDur:Math.round(shortest.dur),
                                            longSpan:longest.span,longDur:Math.round(longest.dur)});
        // and the whole column must not sit empty: the first gem lands early.
        const arrive=plan.map(f=>f.delay+f.dur);
        ok('physics · the first gem lands well before the last (the column refills as it goes)',
           Math.min(...arrive) < Math.max(...arrive)-80, {first:Math.round(Math.min(...arrive)),last:Math.round(Math.max(...arrive))});
      }

      // (e) THE STAGGER TAIL IS CAPPED. A serpentine is one long corridor; 84 gems at
      //     40ms each put the last one 3.3 SECONDS behind the first and the board sat
      //     there draining. Capped, the same wave finishes in about a second.
      {
        const _R2=R,_C2=C,_b2=board,_f2=flow;
        R=9;C=11;board=[];flow=[];
        for(let r=0;r<R;r++){board.push([]);flow.push([]);
          for(let c=0;c<C;c++){board[r].push({gem:GEM_POOL[(r*3+c)%GEM_POOL.length],active:true,obs:null,pu:null,sub:null,item:null});flow[r].push('down');}}
        for(let r=0;r<R;r++){const rt=r%2===0;
          for(let c=0;c<C;c++)flow[r][c]=rt?'right':'left';
          if(r<R-1)flow[r][rt?C-1:0]='down';}
        [[4,3],[4,4],[4,7],[6,2],[6,8],[8,5]].forEach(([r,c])=>{board[r][c].gem=null;});
        const plan=fallFlightPlan(gravityWithMap());
        const last=Math.max(...plan.map(f=>f.delay+f.dur));
        ok('physics · a big serpentine wave finishes in about a second, not four',
           plan.length>40 && last<1600, {gems:plan.length,lastLandsMs:Math.round(last)});
        ok('physics · the stagger never runs away', Math.max(...plan.map(f=>f.delay))<=8*(40/spd())+0.01,
           Math.round(Math.max(...plan.map(f=>f.delay))));
        R=_R2;C=_C2;board=_b2;flow=_f2;
      }

      // (f) and one wave at a time, board-wide: a second fall queues, never overlaps.
      await startPlayerLevel(1,false); await wait(45);
      ok('physics · the fall queue exists and starts empty', typeof _fallActive==='boolean'&&_fallQueue.length===0, {_fallActive,q:_fallQueue.length});
    }

    // ═══ 11k. THE REFILL DOES NOT WAIT FOR THE WHOLE BLAST ════════════════════
    // Jed by eye: "gems still do not fall immediately." Engine 1 held ALL gravity
    // until the detonation queue drained, so a chain of power-ups meant every
    // cinematic played end to end before one gem moved. The refill now runs BETWEEN
    // detonations — model serial, animation overlapping, which is the Township look.
    {
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll(); wipe(GEM_POOL[1]); playing=true;
      // Three power-ups queued from one input, with a hole under them to fill.
      const t0=performance.now(); let firstFill=0;
      const realGrav=window.gravityWithMap;
      window.gravityWithMap=function(){ if(!firstFill)firstFill=performance.now(); return realGrav.apply(this,arguments); };
      try{
        applyEffects([],2,2,[{pu:'bomb',r:2,c:2},{pu:'rocket_h',r:4,c:4},{pu:'rocket_v',r:1,c:5}]);
        for(let i=0;i<200&&!firstFill;i++) await wait(20);
        const untilFill=firstFill-t0;
        // The queue alone takes far longer than one cinematic; the refill must not
        // have waited for all three. Generous bound — this is a rhythm guard, not a
        // stopwatch: it fails loudly if gravity goes back to waiting for the drain.
        ok('refill · gravity runs before the whole detonation queue has drained', untilFill<2000, Math.round(untilFill)+'ms to first refill');
        for(let i=0;i<200&&Motion.busy();i++) await wait(50);
        let holes=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
          if(cd.active&&!cd.obs&&!cd.item&&!cd.pu&&cd.gem===null&&!cd.startEmpty)holes++;}
        ok('refill · overlapping the blast still leaves a fully filled board', holes===0, holes+' cells empty');
        ok('refill · and nothing is left claimed', !Motion.busy(), Motion.tags());
      } finally { window.gravityWithMap=realGrav; }
      ok('refill · the two beats are named and short', POP_MS<=160&&SETTLE_MS<=80, {POP_MS,SETTLE_MS});
      Motion.releaseAll(); playing=false;
    }

    // ═══ 11i. A LONG SEQUENCE IS NOT A STALL (Jed's L23 console, 2026-08-29) ═══
    // The freeze he caught was the WATCHDOG killing a healthy Grasshopper swarm:
    // combo-convert claims the board once and then runs for seconds, and progress
    // was only ever reported on a claim or a detonation. It was declared dead at
    // 6s and a recovery settle ran underneath it — 29 empty cells and 3 unresolved
    // matches, which is exactly what his screenshot showed.
    {
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll(); playing=true;
      const ch=Motion.newChain('combo-convert');
      Motion.claim(ch+'/combo-convert');
      Motion._seen.set(ch,Date.now()-(STALL_MS-1500));   // quiet for a while, but not dead
      Motion.touch(ch);                                   // ...and then it reports in, like a swarm step
      const before=window.stallCount;
      window._stallTick();
      ok('stall · a sequence that reports progress is never killed',
         window.stallCount===before&&Motion.tags().some(t=>t.indexOf(ch+'/')===0), Motion.tags());

      // A chain the watchdog DID give up on must stay dead — a late callback from it
      // must not settle the board a second time, on top of the recovery.
      Motion._seen.set(ch,Date.now()-99999);
      window._stallTick();
      ok('stall · a silent chain is still killed', !Motion.tags().some(t=>t.indexOf(ch+'/')===0), Motion.tags());
      ok('stall · and it is marked dead, not merely released', Motion.isDead(ch), 'not marked');
      const claimsBefore=Motion.tags().length;
      settleAndCascade(new Set(),0,0,ch);                 // the late callback arrives
      await wait(250);
      ok('stall · a dead chain\'s late callback does nothing', Motion.tags().length===claimsBefore, Motion.tags());
      Motion.releaseAll(); playing=false;
    }

    // ═══ 11j. THE SWARM OWNS ONLY ITS OWN HOPPERS ═════════════════════════════
    // Same console log: "34 PUs in sequence from one move". The swarm scanned the
    // WHOLE BOARD for its next Grasshopper — safe under Engine 1, where nothing
    // else could be running, and a runaway under Still Water: it fires a hopper
    // another chain just made, which clears more, which makes more.
    {
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll();
      wipe(GEM_POOL[1]); playing=true; playerMode=true;
      const mine=[[1,1],[1,2]], theirs=[4,4];
      mine.forEach(([r,c])=>{board[r][c].gem=null;board[r][c].pu='helicopter';});
      board[theirs[0]][theirs[1]].gem=null; board[theirs[0]][theirs[1]].pu='helicopter'; // another chain's PU
      const ch2=Motion.newChain('combo-convert'); Motion.claim(ch2+'/combo-convert');
      // Watch the ACTIVATIONS themselves: puFired('helicopter') is the swarm taking
      // one. Two of ours means two — never three. (Checking the board afterwards was
      // flaky: a cascade may legitimately clear the other chain's cell later.)
      let fired=0; const _puFired=window.puFired;
      window.puFired=function(k){ if(k==='helicopter')fired++; return _puFired.apply(this,arguments); };
      // PIN THE LANDING (flake 2026-11-07: "3 fired, owns 2", green on re-run). The
      // swarm's jump target is random by design, and a hopper that LANDS on the other
      // chain's cell legitimately fires it through clearCellD — a blast, not the swarm
      // taking it — so the count read 3 about one run in a few dozen. Every jump now
      // lands on a plain gem in the far corner, nowhere near `theirs`. With no blast
      // able to reach (4,4) and cascades never detonating a PU, the ONLY way a third
      // helicopter fires is the swarm itself picking it up — the exact regression
      // this guards (the old whole-board scan still reads 3, every run).
      const _target=window.randomHopperTarget, pin=[R-1,0];
      window.randomHopperTarget=function(){ return pin.slice(); };
      try{
        hopperSequence(mine.map(x=>x.slice()),{r:1,c:1,convertTo:'helicopter'},ch2);
        for(let i=0;i<80&&Motion.tags().some(t=>t.indexOf(ch2+'/')===0);i++) await wait(50);
      } finally { window.puFired=_puFired; window.randomHopperTarget=_target; }
      ok('swarm · the swarm activates only the hoppers it owns', fired<=mine.length, fired+' fired, owns '+mine.length);
      Motion.releaseAll(); playing=false; playerMode=false;
    }

    // ═══ 11h. THE GRID THAT BREAKS IT — upstream swap, then downstream swap ═══
    // Jed's repro, in words: swap a gem near the entry point, then — before that
    // cascade finishes — swap a gem downstream of it. Both are legal. The board
    // stops. Built here as a FIXED GRID instead of a random search, so it either
    // reproduces every run or it is fixed:
    //
    //   row 0    A A .          <- upstream match, completed by lifting a gem UP
    //   ...      (3-colour wash, no accidental runs anywhere)
    //   row R-1  . . . . A A .  <- downstream match, completed by dropping one IN
    //
    // The engine's failure was never in the match logic. It was that "a chain
    // finished" and "the board went quiet" were treated as the same event: chain A
    // reached cascadeEnd while B still held a claim (so A swept nothing), and B left
    // by a path with no cascadeEnd at all. Nobody came back. Both orders are tested,
    // and the second swap is run BOTH as a real match and as a bounce, because the
    // bounce is the path that has no cascadeEnd.
    {
      const A=GEM_POOL[0],B=GEM_POOL[1],D=GEM_POOL[2];
      const layGrid=()=>{
        for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
          cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;
          cd.gem=[A,B,D][(r+c)%3]; }
        board[0][0].gem=A; board[0][1].gem=A; board[1][2].gem=A;      // upstream: lift (1,2) into (0,2)
        board[R-1][C-3].gem=A; board[R-1][C-2].gem=A; board[R-2][C-1].gem=A; // downstream: drop (R-2,C-1) in
      };
      const settledClean=()=>{
        let gaps=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
          if(cd.active&&!cd.obs&&!cd.item&&!cd.pu&&cd.gem===null&&!cd.startEmpty)gaps++;}
        return {gaps,matches:find3().length,claims:Motion.tags()};
      };

      for(const secondIsReal of [true,false]){
        await startPlayerLevel(1,false); await wait(60);
        Motion.releaseAll(); playing=true; playerMode=true; selCell=null;
        layGrid();
        ok('grid · the fixture starts with no match of its own'+(secondIsReal?'':' (bounce run)'),
           findPatterns(-1,-1,-1,-1).length===0, findPatterns(-1,-1,-1,-1).map(p=>p.type));

        playTap(1,2); playTap(0,2);                       // UPSTREAM swap
        await wait(150);                                  // ...and while it is still cascading:
        selCell=null;
        if(secondIsReal){ playTap(R-2,C-1); playTap(R-1,C-1); }   // DOWNSTREAM match
        else            { playTap(0,C-1);  playTap(1,C-1);  }     // DOWNSTREAM bounce (no cascadeEnd on this path)

        for(let i=0;i<200&&(Motion.busy()||settledClean().gaps||settledClean().matches);i++) await wait(50);
        const st=settledClean();
        ok('grid · upstream then downstream '+(secondIsReal?'match':'bounce')+' — no match left on the settled board',
           st.matches===0, st);
        ok('grid · upstream then downstream '+(secondIsReal?'match':'bounce')+' — no hole left on the settled board',
           st.gaps===0, st);
        ok('grid · upstream then downstream '+(secondIsReal?'match':'bounce')+' — nothing left claimed',
           st.claims.length===0, st.claims);
      }
      Motion.releaseAll(); playing=false; selCell=null;
    }

    // ═══ 11f. NO CHAIN MAY STRAND THE BOARD (the L16 freeze) ══════════════════
    // Jed froze L25 on the first hand-test of Still Water. The shape, found by
    // fuzzing: a chain claims cells and then hands off to a DIFFERENT chain, so
    // its own claim is never released and those cells refuse input forever.
    // Engine 1 could not have this bug — `animating=false` cleared everyone's
    // state at once, which is exactly the "one flag, two universes" trap.
    {
      await startPlayerLevel(16,false); await wait(45);
      Motion.releaseAll(); playing=true;

      // 1. A PU⇄PU combo is the SAME move as the swap that made it.
      const swapChain=Motion.newChain('swap');
      Motion.claim(swapChain+'/swap',[[0,0],[0,1]]);
      const puCells=[];
      for(let r=0;r<R&&puCells.length<2;r++)for(let c=0;c<C-1&&puCells.length<2;c++)
        if(board[r][c].active&&board[r][c+1].active&&!board[r][c].obs&&!board[r][c+1].obs)puCells.push([r,c],[r,c+1]);
      if(puCells.length>=2){
        const [ar,ac]=puCells[0],[br,bc]=puCells[1];
        board[ar][ac].gem=null;board[ar][ac].pu='rocket_h';
        board[br][bc].gem=null;board[br][bc].pu='rocket_v';
        startPUCombo(ar,ac,br,bc,swapChain);
        ok('freeze · a combo claims under the SWAP\'s chain, never its own',
           Motion.tags().some(t=>t.indexOf(swapChain+'/')===0)&&!Motion.tags().some(t=>/^combo#/.test(t)), Motion.tags());
        // A combo cascade on L16's clover board can run for a while — poll the
        // PROPERTY (nothing of this swap is still claimed), not a stopwatch.
        for(let i=0;i<240&&Motion.tags().some(t=>t.indexOf(swapChain+'/')===0);i++) await wait(50);
        ok('freeze · the swap\'s own claim is gone when the combo finishes',
           !Motion.tags().some(t=>t.indexOf(swapChain+'/')===0), Motion.tags());
      }
      Motion.releaseAll();

      // 2. A Grasshopper reticle belongs to the chain that swapped it. Another
      //    chain ending first must not open it — a reticle claims every tap, so
      //    opening one nobody asked for reads to the player as a frozen board.
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll(); playing=true;
      const owner=Motion.newChain('swap'), stranger=Motion.newChain('swap');
      window._pendingHopperChoose={r:1,c:1,excluded:new Set(),orthCells:[],chain:owner};
      cascadeEnd(stranger);
      ok('freeze · another chain does not open a pending Grasshopper reticle',
         choosingGrasshopper===null&&!!window._pendingHopperChoose, {choosingGrasshopper,pending:!!window._pendingHopperChoose});
      cascadeEnd(owner);
      ok('freeze · the chain that swapped it DOES open it', !!choosingGrasshopper, choosingGrasshopper);
      choosingGrasshopper=null; window._pendingHopperChoose=null; Motion.releaseAll();

      // 3. The watchdog: a claim whose chain has gone silent is released, and the
      //    board it stranded is finished off. A player is never stuck, ever.
      await startPlayerLevel(1,false); await wait(45); Motion.releaseAll(); playing=true;
      const dead=Motion.newChain('swap');
      Motion.claim(dead+'/effects');                  // board-wide, then never released
      board[2][2].gem=null; board[2][3].gem=null;     // died mid-clear, like the real freeze
      const stalls0=window.stallCount;
      Motion._seen.set(dead,Date.now()-99999);        // ...and it has said nothing for ages
      window._stallTick();
      ok('freeze · the watchdog releases a chain that has gone silent',
         !Motion.tags().some(t=>t.indexOf(dead+'/')===0), Motion.tags());
      ok('freeze · the stall is recorded, loudly, for diagnosis',
         window.stallCount===stalls0+1&&window.__lastStall&&window.__lastStall.deadChain===dead, window.__lastStall);
      // The recovery settle starts on a timer, so `busy` is briefly FALSE right
      // after the tick — poll the board itself, never the flag.
      const holesNow=()=>{let h=0;for(let r=0;r<R;r++)for(let c=0;c<C;c++){const cd=board[r][c];
        if(cd.active&&!cd.obs&&!cd.item&&!cd.pu&&cd.gem===null&&!cd.startEmpty)h++;}return h;};
      for(let i=0;i<120&&holesNow();i++) await wait(50);
      ok('freeze · and the board it stranded is refilled, not left half-cleared', holesNow()===0, holesNow()+' cells left empty');

      // 4. A chain that is WORKING must never be killed by the watchdog.
      Motion.releaseAll();
      const live=Motion.newChain('swap');
      Motion.claim(live+'/effects');
      window._stallTick();
      ok('freeze · a chain that is still working is left alone', Motion.busy(), Motion.tags());
      Motion.releaseAll(); playing=false;
    }

    // ═══ 11e. STILL WATER — the player may act where nothing is moving ════════
    // Named by Jed 2026-08-28. Engine 1 froze the WHOLE board for every cascade;
    // the claim is now the honest set of cells in motion, and everything else is
    // the player's. These tests pin both halves: the still water is playable, and
    // the moving water is not.
    {
      await startPlayerLevel(1,false); await wait(45);
      const A=GEM_POOL[0],B=GEM_POOL[1],D=GEM_POOL[2];
      const lay=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
        cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;
        cd.gem=[A,B,D][(r+c)%3]; } };
      Motion.releaseAll(); lay(); playing=true; playerMode=true; selCell=null;

      // A cascade elsewhere on the board, standing in for one in flight.
      const other=Motion.newChain('test-cascade');
      Motion.claim(other+'/fall',[[0,0],[0,1],[0,2],[1,0],[1,1],[1,2]]);
      ok('still · a narrow claim leaves most of the board quiet',
         Motion.busy()&&!Motion.quietAt(0,0)&&Motion.quietAt(R-1,C-1), Motion.tags());

      // THE RULE: a real move in still water goes through while that cascade runs.
      // It has to be a MATCHING swap — an invalid one bounces back and proves
      // nothing about whether the board accepted the input.
      Motion.releaseAll(); await startPlayerLevel(1,false); await wait(60);
      let mv=null;
      for(let r=0;r<R&&!mv;r++)for(let c=0;c<C&&!mv;c++){
        for(const [nr,nc] of [[r,c+1],[r+1,c]]){
          if(nr>=R||nc>=C)continue;
          const a=board[r][c],b=board[nr][nc];
          if(!a.active||!b.active||a.gem===null||b.gem===null||a.pu||b.pu||a.obs||b.obs)continue;
          if(r<2||nr<2)continue;                       // keep the move clear of the claimed region
          let t=a.gem;a.gem=b.gem;b.gem=t;
          const hits=findPatterns(nr,nc,r,c).length>0;
          t=a.gem;a.gem=b.gem;b.gem=t;
          if(hits){mv=[r,c,nr,nc];break;}
        }
      }
      const cascading=Motion.newChain('test-cascade');
      Motion.claim(cascading+'/fall',[[0,0],[0,1],[0,2],[1,0],[1,1],[1,2]]);
      const mv0=moves; selCell=null;
      if(mv){ playTap(mv[0],mv[1]); playTap(mv[2],mv[3]); }
      for(let i=0;i<40&&moves===mv0;i++) await wait(50);   // the swap animation runs ~220ms before the move counts
      ok('still · a swap in still water is ACCEPTED while another region cascades',
         !!mv&&moves>mv0, {mv,moves,mv0});
      Motion.releaseChain(cascading);                  // the stand-in cascade finishes
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);

      // And the moving water stays untouchable.
      Motion.releaseAll(); lay(); selCell=null;
      const other2=Motion.newChain('test-cascade');
      Motion.claim(other2+'/fall',[[0,0],[0,1]]);
      const held=JSON.stringify([board[0][0].gem,board[0][1].gem]); const mv1=moves;
      playTap(0,0); playTap(0,1);
      await wait(120);
      ok('still · a swap in MOVING water is refused',
         JSON.stringify([board[0][0].gem,board[0][1].gem])===held&&moves===mv1, {held,moves,mv1});
      Motion.releaseAll(); selCell=null;

      // A match another chain is already moving is not resolved a second time.
      lay();
      for(let c=0;c<3;c++)board[R-1][c].gem=A;           // the only match on the board
      const owner=Motion.newChain('test-owner');
      Motion.claim(owner+'/pop',[[R-1,0],[R-1,1],[R-1,2]]);
      const mine=Motion.newChain('test-mine');
      Motion.claim(mine+'/effects');
      const gemsBefore=board[R-1][0].gem;
      resolve(findPatterns(-1,-1,-1,-1),-1,-1,JSON.parse(JSON.stringify(board)),-1,-1,mine);
      ok('still · a chain does not resolve a match another chain is moving',
         board[R-1][0].gem===gemsBefore, 'the other chain\'s match was cleared twice');
      ok('still · a pass with nothing left to take ENDS its chain instead of spinning',
         Motion.tags().every(t=>t.indexOf(mine+'/')!==0), Motion.tags());
      Motion.releaseAll(); selCell=null;

      // A REAL cascade must narrow to its falling cells, not hold the board.
      await startPlayerLevel(1,false); await wait(45); lay(); playing=true;
      for(let c=0;c<3;c++)board[0][c].gem=A;
      resolve(findPatterns(-1,-1,-1,-1),-1,-1,JSON.parse(JSON.stringify(board)),-1,-1);
      let sawFall=false,sawStillCell=false;
      for(let i=0;i<80;i++){
        if(Motion.tags().some(t=>/\/fall$/.test(t))){
          sawFall=true;
          const cells=Motion.busyCells();
          sawStillCell=!!cells&&Motion.quietAt(R-1,C-1);
          break;
        }
        await wait(25);
      }
      ok('still · a real cascade claims a FALL, not the board', sawFall, Motion.tags());
      ok('still · the far side of the board stays playable during that fall', sawStillCell, 'the fall claimed everything');
      for(let i=0;i<80&&Motion.busy();i++) await wait(50);
      ok('still · the fall claim is released when the gems land', !Motion.busy(), Motion.tags());

      // The star canon is protected: overlapping moves forfeit ★3 credit.
      window.runMaxSeq=0; window._moveOverlapped=true; window._swapPU=4; window._comboSwap=false;
      cascadeEnd(Motion.newChain('test-star'));
      ok('still · an overlapped move does not credit the 3-PU star', (window.runMaxSeq||0)===0, window.runMaxSeq);
      window._moveOverlapped=false; window._swapPU=4;
      cascadeEnd(Motion.newChain('test-star'));
      ok('still · a clean single move still credits it', window.runMaxSeq===4, window.runMaxSeq);
      window.runMaxSeq=0; window._swapPU=0; window._moveOverlapped=false;
      Motion.releaseAll(); playing=false; selCell=null;
    }

    // ═══ 11d. CHAIN IDENTITY — a cascade may only release its OWN claims ══════
    // One player action plus everything that cascades from it is a CHAIN. The
    // moment two cascades can overlap (Still Water), an end-of-move releaseAll()
    // would free the OTHER cascade's claims and unlock a board that is still
    // moving. These tests pin the ownership rule BEFORE anything relies on it.
    {
      await startPlayerLevel(1,false); await wait(45);
      Motion.releaseAll();
      const c1=Motion.newChain('test'), c2=Motion.newChain('test');
      ok('chain · every chain id is unique', c1!==c2, [c1,c2]);
      Motion.claim(c1+'/a',[[0,0]]); Motion.claim(c1+'/b',[[0,1]]); Motion.claim(c2+'/a',[[5,5]]);
      Motion.releaseChain(c1);
      ok('chain · releasing a chain drops ALL of that chain\'s claims', Motion.quietAt(0,0)&&Motion.quietAt(0,1), Motion.tags());
      ok('chain · releasing a chain leaves ANOTHER chain\'s claims standing', !Motion.quietAt(5,5), Motion.tags());
      Motion.releaseChain(c2);
      ok('chain · the second chain still releases its own', !Motion.busy(), Motion.tags());
      // A chain id must not be a prefix-match hazard ('swap#1' vs 'swap#11').
      Motion._chain=0; const a1=Motion.newChain('x'); for(let i=0;i<10;i++)Motion.newChain('x');
      const a11=Motion.newChain('x');
      Motion.claim(a1+'/one',[[0,0]]); Motion.claim(a11+'/one',[[1,1]]);
      Motion.releaseChain(a1);
      ok('chain · a similarly-named chain is not released by prefix accident', !Motion.quietAt(1,1), Motion.tags());
      Motion.releaseAll();

      // End to end: a real cascade claims under its own chain and gives it all back.
      await startPlayerLevel(1,false); await wait(45);
      const hit=[]; for(let r=0;r<R&&hit.length<3;r++)for(let c=0;c<C&&hit.length<3;c++)
        if(board[r][c].active&&board[r][c].gem!==null&&!board[r][c].obs&&!board[r][c].pu&&!board[r][c].item)hit.push([r,c]);
      applyEffects(hit,hit[0][0],hit[0][1],[]);
      const tag=Motion.tags()[0]||'';
      ok('chain · a cascade claims under a chain id, not a bare name', /#\d+\//.test(tag), tag);
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);
      ok('chain · the chain releases itself when its cascade ends', !Motion.busy(), Motion.tags());
    }

    // ═══ 11c. RULE A — MATCHES RESOLVE SIMULTANEOUSLY ═════════════════════════
    // Engine 1 resolved ONE pattern per settle beat, so a second match across the
    // board waited its turn — the stop-and-go. These tests pin both halves of the
    // new rule: independent matches go together, and overlapping ones still don't.
    {
      await startPlayerLevel(1,false); await wait(45);
      const A=GEM_POOL[0],B=GEM_POOL[1],D=GEM_POOL[2];
      // A 3-colour diagonal wash has no runs anywhere — a blank slate to place
      // exactly the matches under test on (wipe() is one colour and matches itself).
      const lay=()=>{ for(let r=0;r<R;r++)for(let c=0;c<C;c++){ const cd=board[r][c];
        cd.active=true;cd.obs=null;cd.item=null;cd.pu=null;cd.puClover=false;cd.startEmpty=false;cd.sub=null;
        cd.gem=[A,B,D][(r+c)%3]; } };
      lay();
      ok('ruleA · the test wash itself holds no matches', findPatterns(-1,-1,-1,-1).length===0, findPatterns(-1,-1,-1,-1).map(p=>p.type));

      // TWO independent 4-matches, opposite corners. Engine 1: two beats, one PU
      // each. Rule A: one pass, both Dragonflies.
      for(let c=0;c<4;c++)board[0][c].gem=A;
      for(let c=C-4;c<C;c++)board[R-1][c].gem=A;
      let pats=findPatterns(-1,-1,-1,-1);
      ok('ruleA · fixture really is two independent 4-matches',
         pats.filter(p=>p.type==='rocket_v'||p.type==='rocket_h').length===2, pats.map(p=>p.type));
      resolve(pats,-1,-1,JSON.parse(JSON.stringify(board)),-1,-1);
      let pus=0; for(let r=0;r<R;r++)for(let c=0;c<C;c++) if(board[r][c].pu)pus++;
      ok('ruleA · both far-apart matches resolve in the SAME pass', pus===2, pus+' power-ups after one resolve');
      ok('ruleA · the pass records how many patterns it took', (window.moveHistory.slice(-1)[0]||{}).patterns===2, window.moveHistory.slice(-1)[0]);
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);

      // A plain 3-match on the far side of a special no longer waits a beat.
      await startPlayerLevel(1,false); await wait(45); lay();
      for(let c=0;c<4;c++)board[0][c].gem=A;          // 4-run → Dragonfly
      for(let c=C-3;c<C;c++)board[R-1][c].gem=B;      // plain 3-run, nowhere near it
      pats=findPatterns(-1,-1,-1,-1);
      const before3=board[R-1][C-1].gem;
      resolve(pats,-1,-1,JSON.parse(JSON.stringify(board)),-1,-1);
      const hist=window.moveHistory.slice(-1)[0]||{};
      ok('ruleA · a plain 3-match resolves alongside a special, not a beat later',
         hist.patterns===2&&/basic3/.test(hist.pattern||''), hist.pattern);
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);

      // OVERLAP IS STILL ONE RESOLUTION. A 5-run is also three plain 3-runs; taking
      // both would clear the same gems twice. Engine 1's priority winner is unchanged.
      await startPlayerLevel(1,false); await wait(45); lay();
      for(let c=0;c<5;c++)board[2][c].gem=A;
      pats=findPatterns(-1,-1,-1,-1);
      ok('ruleA · a 5-run offers a rainbow (and the basic3 that shadows it)',
         pats[0].type==='rainbow', pats.map(p=>p.type));
      const snapBoard=board.map(row=>row.map(x=>x.gem));
      resolve(pats,-1,-1,JSON.parse(JSON.stringify(board)),-1,-1);
      const h2=window.moveHistory.slice(-1)[0]||{};
      ok('ruleA · an overlapping pattern still waits — exactly Engine 1\'s answer',
         h2.patterns===1&&h2.pattern==='rainbow', h2.pattern);
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);

      // A run half-eaten by a special is NOT swept up as a remnant.
      await startPlayerLevel(1,false); await wait(45); lay();
      for(let c=0;c<4;c++)board[0][c].gem=A;   // horizontal 4 → Dragonfly
      board[1][3].gem=A; board[2][3].gem=A;    // vertical 3 sharing the run's last cell
      pats=findPatterns(-1,-1,-1,-1);
      resolve(pats,-1,-1,JSON.parse(JSON.stringify(board)),-1,-1);
      const h3=window.moveHistory.slice(-1)[0]||{};
      ok('ruleA · a run sharing cells with a special is not resolved beside it',
         h3.patterns===1, h3.pattern+' x'+h3.patterns);
      for(let i=0;i<60&&Motion.busy();i++) await wait(50);
      await startPlayerLevel(1,false); await wait(45);
    }

    // ═══ 11. ENGINE VERSION PIN ═══════════════════════════════════════════════
    // The pin exists to make ONE failure impossible: a level authored under a
    // later engine being silently misread by an earlier one after a rollback.
    // These tests are the teeth — without them the pin is a comment.
    {
      const _alert=window.alert; let alerts=[]; window.alert=m=>alerts.push(m); // a refusal must never block a headless run
      try{
        ok('pin · ENGINE_VERSION is a positive integer', Number.isInteger(ENGINE_VERSION)&&ENGINE_VERSION>=1, ENGINE_VERSION);
        await startPlayerLevel(1,false); await wait(45);
        const ser=serializeLevel();
        ok('pin · serializeLevel emits this build\'s engineVersion', ser.engineVersion===ENGINE_VERSION, ser.engineVersion);
        ok('pin · a loaded level reports the version it declared', levelEngineVersion===ENGINE_VERSION, levelEngineVersion);

        // A file from BEFORE the pin existed is Engine 1 data — it must still load.
        const legacy=JSON.parse(JSON.stringify(ser)); delete legacy.engineVersion;
        ok('pin · a level with NO engineVersion still loads (absent = 1)', loadLevelData(legacy,1)===true, 'refused a legacy file');

        // The whole point: a level from a NEWER engine is refused, loudly, and the
        // board it refused is left exactly as it was — not half-clobbered.
        await startPlayerLevel(3,false); await wait(45);
        const beforeR=R, beforeC=C, beforeNum=curLevelNum, beforeBoard=JSON.stringify(board);
        const future=JSON.parse(JSON.stringify(ser)); future.engineVersion=ENGINE_VERSION+1;
        future.board={rows:2,cols:2}; // different geometry, so a partial load would be obvious
        alerts=[];
        const took=loadLevelData(future,99);
        ok('pin · a level from a NEWER engine is refused', took===false, took);
        ok('pin · the refusal is visible to the player, not silent', alerts.length===1, alerts);
        ok('pin · a refused load leaves the current board untouched',
           R===beforeR&&C===beforeC&&curLevelNum===beforeNum&&JSON.stringify(board)===beforeBoard, {R,C,curLevelNum});

        // Garbage in the field must not read as "playable" — only 1..ENGINE_VERSION does.
        // `null` is NOT garbage: JSON round-trips an absent field to null, and absent
        // means Engine 1 by definition, so it must load like any pre-pin file.
        for(const bad of [0,-1,'two',NaN,ENGINE_VERSION+0.5]){
          const j=JSON.parse(JSON.stringify(ser)); j.engineVersion=bad;
          ok('pin · engineVersion '+JSON.stringify(bad)+' is refused', loadLevelData(j,99)===false, bad);
        }
        const nulled=JSON.parse(JSON.stringify(ser)); nulled.engineVersion=null;
        ok('pin · an explicitly null engineVersion reads as 1, like an absent one', loadLevelData(nulled,1)===true, 'refused a null');

        // Round-trip stability: the pin must not break the Scrutinizer's fixed point.
        await startPlayerLevel(1,false); await wait(45);
        const s1=JSON.stringify(serializeLevel());
        loadLevelData(JSON.parse(s1),1);
        ok('pin · serialize→load→serialize is still a fixed point', s1===JSON.stringify(serializeLevel()), 'round-trip diverged');

        // Every shipped level file must be playable by the build that ships with it.
        let unplayable=[];
        for(let L=1;L<=((typeof MAX_BUILT_LEVEL!=='undefined')?MAX_BUILT_LEVEL:25);L++){
          const j=await (await fetch('levels/level-'+String(L).padStart(3,'0')+'.json',{cache:'no-cache'})).json();
          const v=(j.engineVersion==null)?1:Number(j.engineVersion);
          if(!(v>=1&&v<=ENGINE_VERSION))unplayable.push(L+':'+j.engineVersion);
        }
        ok('pin · every shipped level declares an engine THIS build plays', unplayable.length===0, unplayable);
        await startPlayerLevel(1,false); await wait(45); // leave the board on a real level
      } finally { window.alert=_alert; }
    }
    // ═══ MASTERY + BUNDLE PREVIEW (Jed 2026-11-26; mastery.js / preview.js) ═══════
    {
      const keys=['akashicswaps-mastered','akashicswaps-mastery-seen'], keep=keys.map(k=>localStorage.getItem(k));
      const _arch=window.isArchitect, _confirm=window.confirm;
      try{
        // A picture of a real level, drawn without disturbing the board that's in play.
        await startPlayerLevel(1,false); await wait(45);
        const was=JSON.stringify({R,C,board});
        const j=await (await fetch('levels/level-018.json',{cache:'no-cache'})).json();
        const pic=levelPictureSVG(j);
        ok('preview · a level draws to an SVG picture', !!pic&&pic.svg.startsWith('<svg')&&pic.w>0&&pic.h>0, pic&&[pic.w,pic.h]);
        ok('preview · ...and the board in play is left exactly as it was', JSON.stringify({R,C,board})===was, 'board changed');
        const url=await svgToImageURL(pic);
        ok('preview · the picture becomes a compact image', /^data:image\/(webp|png)/.test(url)&&url.length<400000, url.slice(0,30)+' '+url.length);
        ok('preview · a non-canonical level draws nothing (no crash)', levelPictureSVG({foo:1})===null);
        // Mastery is permanent: an erased grid still holds the seat and keeps chapter 2 open.
        localStorage.removeItem(keys[0]);
        PlayerProgress.data[0]={}; for(let i=1;i<=NATIVE_LEVELS;i++) PlayerProgress.data[0][i]={s:3,rec:9,m:0};
        ok('mastery · a full Akashic Flow grid counts as mastered', hasMastered()&&flowStars()===NATIVE_LEVELS*3);
        window.confirm=()=>true;
        ok('mastery · Erase Stars goes through', eraseFlowStars()===true);
        ok('mastery · ...it empties Akashic Flow', flowStars()===0&&!PlayerProgress.unlocked(2), flowStars());
        ok('mastery · ...but mastery stays', hasMastered()&&!!masteryInfo(), masteryInfo());
        window.isArchitect=()=>false;
        const gate=chapterGate({family_id:1,family_seq:2,family_name:NATIVE_FAMILY});
        ok('mastery · ...and Akashic Window stays open', gate.open===true, gate);
        localStorage.removeItem(keys[0]);
        ok('mastery · with no record and an empty grid, Akashic Window is shut', chapterGate({family_id:1,family_seq:2,family_name:NATIVE_FAMILY}).open===false);

        // ── Free Window for the first 25 Masters (db/019). The database decides; the
        // page only chooses whether to show the button.
        ok('voucher · a non-Master is never offered it', voucherOffer({slots_left:25,mine:'eligible'})===null);
        noteMastery(null,null);
        ok('voucher · a Master inside the first 25 → their own offer', voucherOffer({slots_left:0,mine:'eligible'})==='mine');
        ok('voucher · a Master the cloud doesn\'t know yet, spots left → the open offer', voucherOffer({slots_left:7,mine:'none'})==='open');
        ok('voucher · ...but not once the 25 are gone', voucherOffer({slots_left:0,mine:'none'})===null);
        ok('voucher · already claimed or too late → nothing', voucherOffer({slots_left:5,mine:'claimed'})===null&&voucherOffer({slots_left:5,mine:'too_late'})===null);
        ok('voucher · an older database (no answer) → nothing', voucherOffer(null)===null);
        // Create's bundle columns: Ground Zero first, then families A→Z, chapters in order, loose bundles last.
        {
          const F=(n,s)=>({name:n,seq:s,firstLevel:1});
          const order=[{name:'Zed',family:null},{name:'Skylight',family:F('Wall of Sound',4)},{name:'Bev',family:F(NATIVE_FAMILY,3)},
                       {name:'Opener',family:F('Wall of Sound',1)},{name:'Window',family:F(NATIVE_FAMILY,2)},{name:'Ankh',family:null}]
            .sort(bundleFamilyOrder).map(b=>b.name).join(',');
          ok('bundles · Create columns sort by family, then chapter', order==='Window,Bev,Opener,Skylight,Ankh,Zed', order);
          // ...and each family becomes one box (loose bundles share the last one).
          const runs=groupBundlesByFamily([{name:'Zed',family:null},{name:'Skylight',family:F('Wall of Sound',4)},{name:'Bev',family:F(NATIVE_FAMILY,3)},
                       {name:'Opener',family:F('Wall of Sound',1)},{name:'Window',family:F(NATIVE_FAMILY,2)},{name:'Ankh',family:null}].sort(bundleFamilyOrder))
            .map(r=>(r.name===null?'-':r.name)+':'+r.bundles.length).join(',');
          ok('bundles · Create shows one box per family', runs===NATIVE_FAMILY+':2,Wall of Sound:2,-:2', runs);
          // Admin → Drafts (db/020): a draft's files become a level list in file order, numbered from the file name.
          const lv=draftLevelsFromFiles([{name:'level-002.json',body:'{"board":[]}'},{name:'bundle.json',body:'{"name":"X"}'},
                                         {name:'level-001.json',body:'{"level":1,"board":[]}'},{name:'level-003.json',body:'not json'}]);
          ok('admin drafts · levels come out in order, numbered, broken files skipped', lv.map(l=>l.level).join(',')==='1,2', lv);
          ok('admin drafts · a missing or broken bundle.json reads as {}', JSON.stringify(draftManifest(null))==='{}'&&JSON.stringify(draftManifest('{oops'))==='{}');
          ok('admin drafts · Create tells Architects admins can see drafts', typeof TXT('products_admin_note')==='string'&&/admin/i.test(TXT('products_admin_note')));
          // Admin → Fix a level (db/023): family number → slot, approved-only picks, both pictures, Replace gating.
          { const pubKeep=adminState.pub, fixKeep=adminState.fix, drKeep=adminState.drafts;
            const lvA=await fetch('/editor/levels/level-004.json?'+Date.now()).then(r=>r.json());   // a real canonical level
            try{
              adminState.pub=[{id:3,title:'Akashic Window',levels:25,first_level:26,price_cents:250}];
              adminState.drafts=[{id:'d-1',author_name:'AbundantMind',levels:4,manifest:'{"name":"Bug Testing"}'}];
              adminState.fix={bundle:'3',num:'34',draft:'d-1',file:'level-004.json',busy:false,msg:'',err:'',history:[],levels:{3:Array(25).fill(lvA)},offset:0,
                files:[{name:'bundle.json',body:'{}'},{name:'level-004.json',body:JSON.stringify(Object.assign({},lvA,{seeding:'other'})),approved:true},{name:'level-003.json',body:'{}',approved:false}]};
              ok('fix a level · family number 34 in Akashic Window (26–50) is its 9th level', fixSlot()===9, fixSlot());
              adminState.fix.num='51'; ok('fix a level · a number outside the bundle gives no slot', fixSlot()===null);
              adminState.fix.num='34';
              const h=renderAdminFix();
              ok('fix a level · both pictures show, and Replace is live for an approved, different level', (h.match(/<svg/g)||[]).length>=2&&/onclick="fixReplace\(\)">Replace level 34/.test(h)&&!/disabled onclick="fixReplace/.test(h), h.slice(0,300));
              ok('fix a level · an unapproved level can\'t be picked', /value="level-003.json" disabled/.test(h));
              adminState.fix.files[1].approved=false;
              ok('fix a level · Replace stays off when the replacement isn\'t approved', /disabled onclick="fixReplace/.test(renderAdminFix()));
            }finally{ adminState.pub=pubKeep; adminState.fix=fixKeep; adminState.drafts=drKeep; }
          }
        }
        // Akashic Window's store sheet swaps Buy for the claim; another bundle's sheet doesn't.
        const _rows=communityRows, _vi=AkashicAuth.voucherInfo;
        const sheet=document.getElementById('bpreview'), body=document.getElementById('bpreview-body'), _body=body.innerHTML;
        try{
          AkashicAuth.voucherInfo=async()=>({slots_left:3,mine:'eligible'});
          communityRows=[{id:9001,family_name:NATIVE_FAMILY,family_seq:2},{id:9002,family_name:'Elsewhere',family_seq:2}];
          const mkSheet=()=>{ body.innerHTML='<div class="bp-actions"><button class="bp-btn go">Buy</button><button class="bp-btn">Try</button></div>'; sheet.classList.add('open'); };
          mkSheet(); await voucherDecorateSheet(9001);
          const claim=body.querySelector('.bp-btn.go'), buy=[...body.querySelectorAll('.bp-btn')].find(b=>b.textContent==='Buy');
          ok('voucher · Akashic Window\'s sheet offers the claim', !!claim&&/claimFreeWindow/.test(claim.getAttribute('onclick')||'')&&!!body.querySelector('.bp-voucher'));
          ok('voucher · ...and hides Buy', !!buy&&buy.style.display==='none');
          mkSheet(); await voucherDecorateSheet(9002);
          ok('voucher · another bundle\'s sheet is untouched', !body.querySelector('.bp-voucher')&&body.querySelectorAll('.bp-btn').length===2);
        } finally {
          AkashicAuth.voucherInfo=_vi; communityRows=_rows;
          body.innerHTML=_body; sheet.classList.remove('open');
        }
      } finally {
        window.isArchitect=_arch; window.confirm=_confirm;
        keys.forEach((k,i)=>{ if(keep[i]===null) localStorage.removeItem(k); else localStorage.setItem(k,keep[i]); });
      }
    }
    } finally {
      PlayerProgress.set=_realSet;
      PlayerProgress.data=_savedData; PlayerProgress.save();
      PlayerProgress.bundle=_savedBundle; curBundle=_savedCurBundle;
    }

    // 12 DAYS ADMIN PREVIEW (Jed 2026-12-23): a locked day opens early for a signed-in admin only.
    { const _host=window.tryHostOK,_now=Date.now,_A=window.AkashicAuth;
      try{
        window.tryHostOK=()=>false;                                   // pretend to be the live site
        Date.now=()=>new Date(2026,11,23,12).getTime();
        ok('daily · every day is locked on Dec 23 on the live site', [1,5,12].every(dailyLocked));
        Date.now=()=>new Date(2026,11,25,0,0,1).getTime();
        ok('daily · Day 1 opens at midnight on Dec 25, Day 2 stays shut', !dailyLocked(1)&&dailyLocked(2));
        Date.now=_now;
        // THE 12 DAYS ARE THE DAILY PUZZLE (Jed 2026-12-25): Dec 25 → Jan 5, then back to the rotation
        ok('daily · Dec 25 to Jan 5 are Days 1 to 12, and no other date is', christmasDay('2026-12-25')===1&&christmasDay('2026-12-31')===7&&christmasDay('2027-01-05')===12&&!christmasDay('2026-12-24')&&!christmasDay('2027-01-06'));
        { const a=await puzzleFor('2027-01-01'), b=await (await fetch('/editor/daily/day-08.json',{cache:'no-cache'})).json();
          ok('daily · the Daily Puzzle on Jan 1 is Day 8', JSON.stringify(a)===JSON.stringify(b)); }
        const as=(user,admin)=>{ window.AkashicAuth={ready:true,user,isAdmin:async()=>admin}; return dailyAdminOK(); };
        ok('daily preview · an admin gets in', await as({id:'x'},true)===true);
        ok('daily preview · a signed-in player who is not an admin does not', await as({id:'x'},false)===false);
        ok('daily preview · a signed-out visitor does not', await as(null,true)===false);
      }finally{ window.tryHostOK=_host; Date.now=_now; window.AkashicAuth=_A; }
    }

  } catch(e){ ok('SUITE THREW', false, e.message); }
  finally { window.requestAnimationFrame=_raf; window.removeEventListener('error',onerr); if(window.SFX)SFX.muted=_wasMuted; }
  ok('no uncaught console errors during run', errs.length===0, errs.slice(0,4));
  return {pass, fail, total:pass+fail, failures:results.filter(r=>!r.pass)};
};
