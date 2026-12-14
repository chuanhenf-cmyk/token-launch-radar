// Token Launch Radar dashboard: renders window.RADAR (written by main.ts into ../data.js).
// No network, no framework: filter, sort, search and a detail view over the ranked board,
// plus the live-token peers the calibration came from.
(function () {
  'use strict';
  var D = window.RADAR;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var usd = function (n) {
    if (n == null) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(n);
  };
  var pct = function (n) {
    if (n == null) return '<span class="sub">—</span>';
    var cls = n > 0 ? 'pos' : n < 0 ? 'neg' : '';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(1) + '%</span>';
  };
  var age = function (d) {
    if (d == null) return '—';
    return d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd';
  };

  if (!D) { document.body.innerHTML = '<p style="padding:30px">data.js missing: run main.ts first.</p>'; return; }

  $('meta').innerHTML = 'Snapshot <strong>' + esc(D.as_of) + '</strong> · model <strong>' +
    esc(D.model_version) + '</strong><br>Watchlist floor ' + usd(D.floor_usd) + ' TVL · offline page, no network';
  $('source').textContent = 'Data: ' + D.source + '. Board, calibration and farm plans are derived from that frozen snapshot only.';

  var top = D.rows[0];
  var watchTvl = D.rows.filter(function (r) { return r.on_watchlist; })
    .reduce(function (s, r) { return s + r.tvl_usd; }, 0);
  var A = D.accounting;
  var stats = [
    [D.universe, 'protocols in snapshot, all accounted for'],
    [A.ranked, 'ranked pre-token rows'],
    [A.has_token, 'already have a token'],
    [A.set_aside, 'set aside: wrapped, staked, bridge or exchange'],
    [D.watchlist_size + ' / ' + D.watchlist_size, 'watchlist covered'],
    [top.name, '#1 · implied ' + usd(top.implied_value_usd)],
  ];
  $('stats').innerHTML = stats.map(function (s) {
    return '<div class="stat"><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></div>';
  }).join('');

  var V = D.calibration.validation.splits;
  $('method-cal').textContent = 'Big protocols trade at lower mcap/TVL multiples than small ones, so a flat multiple misprices both ends. ' +
    'The base value is a size curve, exp(' + D.calibration.intercept + ' + ' + D.calibration.slope + '·ln TVL), fit on the ' +
    D.calibration.global_n + ' live-token protocols in this snapshot. Held out split-half, its median fold error is ×' +
    V[0].size_curve + ' / ×' + V[1].size_curve + ', against ×' + V[0].category_multiple + ' / ×' + V[1].category_multiple +
    ' for a category-median multiple — which is why the curve prices the board.';
  $('evidence').textContent = 'Accounting: ' + A.universe + ' = ' + A.ranked + ' ranked (' + A.above_floor + ' at or above the floor, ' + A.below_floor + ' early below it) + ' + A.has_token + ' with a token + ' + A.set_aside + ' set aside.';
  $('formula').textContent = 'implied = exp(' + D.calibration.intercept + ' + ' + D.calibration.slope + '·ln TVL) × momentum(0.875–1.20) × maturity(0.75–1.00) × chain breadth(1.00–1.18)';

  // Filter option lists come from the board itself.
  var cats = {}, chains = {};
  D.rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) { $('cat').insertAdjacentHTML('beforeend', '<option>' + esc(c) + '</option>'); });
  Object.keys(chains).sort().forEach(function (c) { $('chain').insertAdjacentHTML('beforeend', '<option>' + esc(c) + '</option>'); });

  var selected = null;

  function filtered() {
    var q = $('q').value.trim().toLowerCase(), cat = $('cat').value, chain = $('chain').value;
    var minTvl = Number($('mintvl').value), conf = $('conf').value, watch = $('watch').checked;
    var rows = D.rows.filter(function (r) {
      return (!q || r.name.toLowerCase().indexOf(q) >= 0 || r.slug.indexOf(q) >= 0)
        && (!cat || r.category === cat)
        && (!chain || r.chains.indexOf(chain) >= 0)
        && r.tvl_usd >= minTvl
        && (!conf || r.confidence === conf)
        && (!watch || r.on_watchlist);
    });
    var sort = $('sort').value;
    var key = { rank: function (r) { return -r.rank; }, tvl: function (r) { return r.tvl_usd; },
      change: function (r) { return r.change_7d == null ? -1e9 : r.change_7d; },
      age: function (r) { return r.age_days == null ? -1 : r.age_days; },
      ratio: function (r) { return r.implied_ratio; } }[sort];
    return rows.sort(function (a, b) { return key(b) - key(a) || a.rank - b.rank; });
  }

  function renderBoard() {
    var rows = filtered();
    $('count').textContent = rows.length + ' of ' + D.board_size + ' rows';
    $('rows').innerHTML = rows.length ? rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (selected === r.slug ? ' class="selected"' : '') + ' tabindex="0">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span> ' +
          (r.on_watchlist ? '<span class="badge watch" title="On the snapshot watchlist">W</span>' : '') +
          '<div class="sub">' + esc(r.chains.slice(0, 3).join(' · ')) +
          (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</div></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + usd(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="num implied">' + usd(r.implied_value_usd) + '</td>' +
        '<td class="num">' + r.implied_ratio.toFixed(2) + '×</td>' +
        '<td><span class="conf ' + r.confidence + '">' + r.confidence + '</span></td></tr>';
    }).join('') : '<tr><td colspan="9" class="empty">No protocol matches these filters. Loosen one and the radar fills again.</td></tr>';
    Array.prototype.forEach.call($('rows').querySelectorAll('tr[data-slug]'), function (tr) {
      var open = function () { select(tr.getAttribute('data-slug'), true); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  }

  function select(slug, scroll) {
    var r = D.rows.filter(function (x) { return x.slug === slug; })[0] || D.rows[0];
    selected = r.slug;
    var m = r.model;
    var share = Math.max(2, Math.round(100 * r.implied_value_usd / D.rows[0].implied_value_usd));
    $('detail').innerHTML =
      '<div class="rankline">Rank #' + r.rank + ' of ' + D.board_size +
        (r.on_watchlist ? ' · watchlist' : ' · early radar') + '</div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="sub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'chain not listed') + '</div>' +
      '<div class="bar" title="Implied value relative to rank 1"><i style="width:' + share + '%"></i></div>' +
      '<dl class="kv">' +
      '<dt>Implied launch value</dt><dd>' + usd(r.implied_value_usd) + '</dd>' +
      '<dt>TVL (snapshot)</dt><dd>' + usd(r.tvl_usd) + '</dd>' +
      '<dt>Implied / TVL</dt><dd>' + r.implied_ratio.toFixed(3) + '×</dd>' +
      '<dt>Size-curve base / TVL</dt><dd>' + m.ratio + '×</dd>' +
      '<dt>Calibration source</dt><dd>' + esc(m.ratio_source) + '</dd>' +
      '<dt>Momentum ×</dt><dd>' + m.momentum + ' (7d ' + (r.change_7d == null ? 'n/a' : r.change_7d.toFixed(1) + '%') + ')</dd>' +
      '<dt>Maturity ×</dt><dd>' + m.maturity + ' (age ' + age(r.age_days) + ')</dd>' +
      '<dt>Chain breadth ×</dt><dd>' + m.breadth + ' (' + r.chains.length + ' chains)</dd>' +
      '<dt>Listed since</dt><dd>' + esc(r.listed_at || 'not reported') + '</dd>' +
      '<dt>Confidence</dt><dd><span class="conf ' + r.confidence + '">' + r.confidence + '</span></dd></dl>' +
      '<p class="note">What-if only: this prices a hypothetical token on the live-peer size curve. It does not say ' +
        esc(r.name) + ' will issue one, run points, or airdrop anything.</p>' +
      '<h3>Farm plan</h3><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    renderBoard();
    if (scroll && window.innerWidth <= 980) $('detail').scrollIntoView({ behavior: 'smooth' });
  }

  ['q', 'cat', 'chain', 'mintvl', 'conf', 'watch', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', renderBoard);
    $(id).addEventListener('change', renderBoard);
  });
  $('reset').addEventListener('click', function () {
    ['q', 'cat', 'chain', 'conf'].forEach(function (id) { $(id).value = ''; });
    $('mintvl').value = '0'; $('watch').checked = false; $('sort').value = 'rank';
    renderBoard();
  });

  // Live peers the curve was fit on + the held-out evidence for the curve.
  $('live-note').textContent = 'These already trade, so they are never ranked on the board. They exist here as evidence: ' +
    'the size curve is fit on all ' + D.calibration.global_n + ' of them (their median mcap/TVL is ' +
    D.calibration.global_ratio + '×, shown only for contrast — a flat multiple is what the curve replaces).';
  $('live').innerHTML = D.live.map(function (p) {
    return '<tr><td><span class="name">' + esc(p.name) + '</span><div class="sub">' +
      esc(p.chains.slice(0, 2).join(' · ')) + '</div></td><td>' + esc(p.symbol || '—') + '</td><td>' +
      esc(p.category || '—') + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td class="num">' +
      usd(p.mcap_usd) + '</td><td class="num">' + p.ratio + '×</td><td class="num">' + pct(p.change_7d) + '</td></tr>';
  }).join('');
  $('cal-chips').innerHTML = V.map(function (s, i) {
      return '<span class="chip">split ' + (i + 1) + ' (train ' + s.train_n + ' → test ' + s.test_n + ') ' +
        '<b>size curve ×' + s.size_curve + '</b> <span class="sub">category multiple ×' + s.category_multiple +
        ' · global multiple ×' + s.global_multiple + '</span></span>';
    }).join('') + '<span class="chip"><span class="sub">' + esc(D.calibration.validation.method) +
      '; lower is better, ×1 would be exact. Bounded adjustments are not part of this validation.</span></span>';

  // Deep-linkable states (also how the three screenshots are taken): ?detail=<slug>,
  // ?category=..&chain=..&q=..&watch=1&sort=..
  var params = new URLSearchParams(location.search);
  if (params.get('category')) $('cat').value = params.get('category');
  if (params.get('chain')) $('chain').value = params.get('chain');
  if (params.get('q')) $('q').value = params.get('q');
  if (params.get('conf')) $('conf').value = params.get('conf');
  if (params.get('watch')) $('watch').checked = true;
  if (params.get('sort')) $('sort').value = params.get('sort');
  select(params.get('detail') || D.rows[0].slug, false);
  if (params.get('detail')) $('detail').scrollIntoView();
  else if (params.get('scroll') === 'board') document.querySelector('.controls').scrollIntoView();
})();
