// ══ ONE SITE MENU BAR (Jed 2026-12-18) ═══════════════════════════════════════════
// Every page used to carry its own hand-written <nav>, and they had drifted apart
// (About on one, Workout missing on another, no Match-3 menu anywhere but Home).
// Now each page loads this file right after its <nav>, and this file writes the
// same items into it. Edit the menu HERE, once, for the whole site.
//
//   Home · Match-3 ▾ · Event ▾ · Fitness ▾ · History        (+ the page's language picker, kept)
//
// The page's own nav CSS (nav a, nav a.active) styles the links; the dropdown's CSS
// lives below so no page has to copy it.
(function () {
  var nav = document.querySelector('nav');
  if (!nav) return;

  // The Match-3 game's own pages — everything about the game lives under its name.
  var MATCH3 = [
    { href: '/how-to-play/', label: 'How to Play', i18n: 'nav_htp' },
    { href: '/objective/',   label: 'Objective',   i18n: 'nav_objective' },
    { href: '/pricing/',     label: 'Pricing',     i18n: 'nav_pricing' },
    { href: '/about/',       label: 'About',       i18n: 'nav_about' },
    { href: '/install/',     label: 'Install on your phone', i18n: 'nav_install' },
    { href: 'https://docs.google.com/forms/d/e/1FAIpQLScgCSDp9VM766fnAswlI9hEUJ4YanJ_jBKLkcLrHCyUydqf5Q/viewform',
      label: 'Bug Report', i18n: 'nav_bug', external: true }
  ];
  // Events: the seasonal one first, then the every-day puzzle.
  var EVENT = [
    { href: '/daily/',  label: '🎄 12 Days of Christmas' },
    { href: '/puzzle/', label: '🧩 Daily Puzzle' },
    { href: '/leaderboard/', label: '🏆 Leaderboard' }   // today's Daily Puzzle leaders
  ];
  // Fitness (was the single "Workout" link, Jed 2026-12-20): the live 7-minute
  // workout, plus the Akashic Workout that isn't built yet — `soon` items open a
  // "Coming Soon" card instead of navigating.
  var FITNESS = [
    { href: '/workout/', label: '7 Minute Workout' },
    { href: '#akashic-workout', label: 'Akashic Workout', soon: true }
  ];
  // The top-level items after the menus.
  var TOP = [
    { href: '/history/', label: 'History', i18n: 'nav_history' }
  ];

  // Which page are we on? (folder path, so /pricing/ and /pricing/index.html both match)
  var here = location.pathname.replace(/index\.html$/, '');
  if (here.indexOf('/history/') === 0) here = '/history/';   // Phase pages light up History

  // Build one link. i18n keys are kept so a page's language layer still translates them.
  function link(item) {
    var a = document.createElement('a');
    a.href = item.href;
    a.textContent = item.label;
    if (item.i18n) a.setAttribute('data-i18n', item.i18n);
    if (item.external) { a.target = '_blank'; a.rel = 'noopener'; }
    if (item.href === here) a.className = 'active';
    return a;
  }

  // Dropdown CSS — once per page.
  var css = document.createElement('style');
  css.textContent =
    'nav{align-items:center;}' +
    '.navmenu{position:relative;display:inline-flex;}' +
    '.navmenu-btn{background:transparent;border:0;padding:0;cursor:pointer;color:#0f0;opacity:.7;transition:opacity .2s;' +
      'font:inherit;letter-spacing:inherit;text-transform:inherit;}' +
    '.navmenu-btn:hover,.navmenu.open .navmenu-btn,.navmenu-btn.active{opacity:1;}' +
    '.navmenu-btn.active{border-bottom:1px solid #0f0;}' +
    '.navmenu-list{position:absolute;top:calc(100% + 10px);left:50%;transform:translateX(-50%);min-width:190px;margin:0;padding:4px;' +
      'background:#001200;border:1px solid #0a3a0a;border-radius:4px;box-shadow:0 6px 20px rgba(0,0,0,.6);display:none;z-index:1000;text-align:left;}' +
    '.navmenu.open .navmenu-list{display:block;}' +
    'nav .navmenu-list a{display:block;padding:8px 12px;white-space:nowrap;border-bottom:0;}' +
    'nav .navmenu-list a.active{background:#002800;}' +
    '.navmenu-list a:hover{background:#002800;}' +
    // phones: every item stays on one line, the bar wraps BETWEEN items, never inside one
    'nav>a,.navmenu-btn{white-space:nowrap;}' +
    // "Coming Soon" card: dimmed backdrop, centred terminal-green card, one Close button
    '.navsoon{position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;z-index:2000;}' +
    '.navsoon-card{background:#001200;border:1px solid #0f0;border-radius:6px;padding:28px 34px;text-align:center;color:#0f0;' +
      'font-family:inherit;box-shadow:0 8px 30px rgba(0,0,0,.7);max-width:80vw;}' +
    '.navsoon-card h3{margin:0 0 6px;font-size:1.1em;letter-spacing:.05em;}' +
    '.navsoon-card p{margin:0 0 20px;font-size:1.6em;letter-spacing:.08em;}' +
    '.navsoon-card button{background:transparent;color:#0f0;border:1px solid #0f0;border-radius:4px;padding:8px 22px;' +
      'cursor:pointer;font:inherit;}' +
    '.navsoon-card button:hover{background:#002800;}' +
    '@media (max-width:520px){nav{flex-wrap:wrap!important;justify-content:center!important;gap:10px 16px!important;overflow:visible!important;font-size:.78em!important;}}';
  document.head.appendChild(css);

  // Take the page's old links out; keep anything else (the language picker).
  Array.prototype.slice.call(nav.children).forEach(function (el) {
    if (el.tagName === 'A' || el.classList.contains('navmenu')) el.remove();
  });
  var keep = nav.firstChild;   // new items go in front of whatever stayed

  var frag = document.createDocumentFragment();
  frag.appendChild(link({ href: '/', label: 'Home', i18n: 'nav_home' }));

  // A dropdown menu — click to open (phones have no hover); outside click or Escape closes it.
  var menus=[];
  function dropdown(title, items) {
    var menu = document.createElement('div');
    menu.className = 'navmenu';
    var btn = document.createElement('button');
    btn.className = 'navmenu-btn'; btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
    btn.textContent = title + ' ▾';
    var list = document.createElement('div');
    list.className = 'navmenu-list';
    items.forEach(function (it) {
      var a = link(it);
      if (it.soon) a.addEventListener('click', function (e) {   // not built yet → card, no navigation
        e.preventDefault(); closeAll(); comingSoon(it.label);
      });
      if (a.className === 'active') btn.classList.add('active');   // on one of its pages → underline the menu
      list.appendChild(a);
    });
    menu.appendChild(btn); menu.appendChild(list);
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !menu.classList.contains('open');
      menus.forEach(function (m) { m.classList.remove('open'); });   // only one menu open at a time
      menu.classList.toggle('open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menus.push(menu);
    return menu;
  }
  // The "Coming Soon" card for a menu item that isn't built yet. Close button,
  // backdrop click or Escape dismisses it.
  function comingSoon(title) {
    var back = document.createElement('div');
    back.className = 'navsoon';
    back.innerHTML = '<div class="navsoon-card" role="dialog" aria-modal="true">' +
      '<h3></h3><p>Coming Soon</p><button type="button">Close</button></div>';
    back.querySelector('h3').textContent = title;
    function close() { back.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    back.addEventListener('click', function (e) { if (e.target === back) close(); });
    back.querySelector('button').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
    back.querySelector('button').focus();
  }
  function closeAll() { menus.forEach(function (m) { m.classList.remove('open'); m.firstChild.setAttribute('aria-expanded', 'false'); }); }
  document.addEventListener('click', function (e) { if (!menus.some(function (m) { return m.contains(e.target); })) closeAll(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });

  frag.appendChild(dropdown('Match-3', MATCH3));
  frag.appendChild(dropdown('Event', EVENT));
  frag.appendChild(dropdown('Fitness', FITNESS));
  TOP.forEach(function (it) { frag.appendChild(link(it)); });
  nav.insertBefore(frag, keep);
})();
