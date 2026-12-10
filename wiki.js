/* The wiki's search (/wiki). Every topic is a link in the page with its words in data-k; typing filters them at once, in
   the browser, and nothing is sent anywhere. To make a topic easier to find, add words to its data-k in wiki.html. */
(function () {
  var input = document.getElementById('q'); if (!input) return;
  var browse = document.getElementById('browse'), results = document.getElementById('results'), count = document.getElementById('count');
  var SAME = { realtor: 'closings', sumo: 'heavy', tennis: 'hair', poop: 'surprise', coins: 'suds', shame: 'shaming', delete: 'erase', wife: 'partner', husband: 'partner' };
  function words(s) { return s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9$#.]+/g, ' ').trim().split(' ').filter(Boolean); }
  var all = [].map.call(browse.querySelectorAll('.topics a'), function (a) {
    return { a: a, t: words(a.querySelector('b').textContent), l: words(a.querySelector('span').textContent), k: words(a.getAttribute('data-k') || ''), lane: !!a.closest('.lane') };
  });
  function hit(list, w) {           // 2: the whole word, 1: a word that starts with it, 0: no
    var best = 0;
    for (var i = 0; i < list.length; i++) { if (list[i] === w) return 2; if (list[i].indexOf(w) === 0) best = 1; }
    return best;
  }
  function score(x, ws) {
    var sum = 0;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i], stem = w.length > 4 ? w.replace(/(ies|es|s|ing)$/, '') : w;
      var s = hit(x.t, w) * 10 + hit(x.l, w) * 4 + hit(x.k, w) * 3;
      if (!s && stem !== w) s = hit(x.t, stem) * 6 + hit(x.l, stem) * 2 + hit(x.k, stem);
      if (!s && SAME[w]) s = hit(x.t, SAME[w]) + hit(x.k, SAME[w]);
      if (!s) return 0;
      sum += s;
    }
    return sum;
  }
  var SMALL = { a: 1, an: 1, the: 1, to: 1, 'do': 1, i: 1, how: 1, is: 1, of: 1, my: 1, can: 1, what: 1, where: 1, 'in': 1, on: 1, 'for': 1, and: 1, get: 1 };
  function run() {
    var typed = words(input.value), ws = typed.filter(function (w) { return !SMALL[w]; });
    if (!ws.length) { browse.hidden = false; results.hidden = true; count.textContent = ''; return; }
    var found = all.map(function (x) { return { x: x, s: score(x, ws) }; }).filter(function (f) { return f.s > 0; })
                   .sort(function (p, q) { return q.s - p.s; });
    var list = document.createElement('ul'); list.className = 'topics';
    found.forEach(function (f) {
      var li = document.createElement('li'), a = f.x.a.cloneNode(true), side = document.createElement('small');
      if (f.x.lane) li.className = 'lane';
      side.textContent = f.x.lane ? 'Lint Lane' : 'The money side'; a.appendChild(side); li.appendChild(a); list.appendChild(li);
    });
    results.replaceChildren(list); browse.hidden = true; results.hidden = false;
    count.textContent = found.length ? found.length + (found.length === 1 ? ' page' : ' pages') : 'Nothing by that name. Try a shorter word, or ask support@laundering.app.';
  }
  input.addEventListener('input', run);
  input.form.addEventListener('submit', function (e) { e.preventDefault(); run(); var first = results.querySelector('a'); if (first && !results.hidden) location.href = first.href; });
  input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; run(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && document.activeElement !== input) { e.preventDefault(); input.focus(); }
  });
  var q = new URLSearchParams(location.search).get('q');
  if (q) input.value = q.slice(0, 60);
  run();                            // also after Back, when the browser puts the words back in the field
  window.addEventListener('pageshow', run);
})();
