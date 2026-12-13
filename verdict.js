/* verdict.js: "Clean or dirty?" for somebody without the app (verdict.html). The question is in the part of the link after
 * the "#", which a browser never sends anywhere: not to this site, not to a log.
 *
 * The format, and how strictly it is read, is the app's (Ledger, TownKit/Verdict/VerdictAsk.swift):
 *   #v=1&i=<10>&s=<shop>&n=<2 to 99>&a=<hundredths><currency>&w=<votes>
 * Known keys once each, every value held to its characters and length. Anything else and the page shows no detail at all.
 * What is read reaches the page through textContent only, never as markup.
 *
 * WHAT THIS PAGE SENDS (the app's server, laundering-api): the question's random id `i`, a random voter id this browser
 * made up (6 characters, kept in localStorage as `verdictVoter`, the same for every question), the call (d or c) and the
 * number of the line picked, if any. NOTHING ELSE FROM THE LINK EVER LEAVES THE PAGE: not the shop, the count, the amount
 * or the Messages votes. No cookie. Two requests:
 *   GET  /v1/verdict/tally/<i>        -> {"d": n, "c": m}   the web votes so far (on load, and when the page is looked at again)
 *   POST /v1/verdict/votes  text/plain {"id","voter","call","line"} -> {"d": n, "c": m}   (a later vote replaces the earlier)
 * The tally shown = the Messages votes in the link (`w`) + the server's web votes. When the server cannot be reached, says
 * 404 (its switch is off, or the question came from an app that never registered it) or answers anything unexpected, the
 * page works as it did before there was a server: the vote changes the page and it says to text it back. No error is shown.
 *
 * The lines a voter may add are the app's own (`VerdictLine`): same words, same order. Only the NUMBER travels, so never
 * reorder or remove one; add at the end, in both places.
 *
 * Local testing only: served from localhost / 127.0.0.1, `?api=http://127.0.0.1:PORT` points the two requests at a mock.
 *
 * Checks: node tools/verdict_test.js
 */
(function (root) {
  'use strict';

  var LETTERS = /^[a-km-np-z2-9]+$/;            // the ids' alphabet: no l, no o, no 0, no 1
  var NAME = /^[\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{Nd} &'’.,\-+!/()#*]+$/u;
  var KEYS = ['v', 'i', 's', 'n', 'a', 'w'];
  var NTH = ['Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

  function number(text, least, most) {
    if (typeof text !== 'string' || !/^[1-9][0-9]{0,8}$/.test(text)) return null;
    var n = Number(text);
    return n >= least && n <= most ? n : null;
  }

  function money(text) {
    var m = /^([1-9][0-9]{0,8})([A-Z]{3})$/.exec(text);
    if (!m) return null;
    try {
      if (Intl.supportedValuesOf && Intl.supportedValuesOf('currency').indexOf(m[2]) < 0) return null;
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: m[2] }).format(Number(m[1]) / 100);
    } catch (e) { return null; }
  }

  /* 'newer', 'broken', or { store, times, amount, dirty, clean }. `hash` without its "#". */
  function read(hash) {
    if (typeof hash !== 'string' || !hash || hash.length > 900) return 'broken';
    var f = Object.create(null), parts = hash.split('&');
    for (var i = 0; i < parts.length; i++) {
      var at = parts[i].indexOf('=');
      if (at < 0) return 'broken';
      var k = parts[i].slice(0, at);
      if (k in f) return 'broken';
      f[k] = parts[i].slice(at + 1);
    }
    var v = number(f.v, 1, 999);
    if (v === null) return 'broken';
    if (v > 1) return 'newer';
    for (var key in f) if (KEYS.indexOf(key) < 0) return 'broken';
    if (!f.i || f.i.length !== 10 || !LETTERS.test(f.i)) return 'broken';
    var store;
    try { store = decodeURIComponent(f.s || '').normalize('NFC'); } catch (e) { return 'broken'; }
    if (!store || Array.from(store).length > 28 || !NAME.test(store) || store !== store.trim() || store.indexOf('  ') >= 0 || !/[\p{L}\p{N}]/u.test(store)) return 'broken';
    var ask = { store: store, times: 1, amount: null, dirty: 0, clean: 0, id: f.i };
    if ('n' in f) { ask.times = number(f.n, 2, 99); if (ask.times === null) return 'broken'; }
    if ('a' in f) { ask.amount = money(f.a); if (ask.amount === null) return 'broken'; }
    if ('w' in f) {
      var votes = f.w.split(','), seen = Object.create(null);
      if (votes.length > 31) return 'broken';
      for (var j = 0; j < votes.length; j++) {
        var m = /^([a-km-np-z2-9]{6})[1-9]([dc])(?:[0-9]|[1-9][0-9])?$/.exec(votes[j]);
        if (!m || m[1] in seen) return 'broken';
        seen[m[1]] = true;
        ask[m[2] === 'd' ? 'dirty' : 'clean'] += 1;
      }
    }
    return ask;
  }

  function timesLine(n) {
    if (n < 2) return null;
    return n - 2 < NTH.length ? NTH[n - 2] + ' time this week.' : n + ' times this week.';
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { read: read, timesLine: timesLine }; return; }

  var API = 'https://laundering-api-35rekrtt3q-uc.a.run.app';
  var LINES = {
    dirty: ['You own a kitchen.', 'We talked about this.', 'That goes on the hot cycle.', "I'd have lied about it too.", 'Your card needs a nap.'],
    clean: ['You needed that.', "I'd have bought two.", 'Technically a need.', "I've seen worse. I've done worse.", 'My lawyer says clean.']
  };
  var SAY = {
    dirty: ['The machine agrees.', 'Harsh. Fair.', 'It was never coming out clean.'],
    clean: ['Generous of you.', 'The machine has questions.', 'Noted. Suspicious, but noted.']
  };
  var $ = function (id) { return document.getElementById(id); };
  var calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  try {                                           // the mock, for a page served from this machine only
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      var over = new URLSearchParams(location.search).get('api');
      if (over && /^http:\/\/(localhost|127\.0\.0\.1):[0-9]{2,5}$/.test(over)) API = over;
    }
  } catch (e) {}

  var ask = null;        // the question read from the link, or null
  var mine = null;       // 'dirty' | 'clean': this page's call
  var line = null;       // 0…4: the line added, if any
  var web = null;        // {d, c}: the server's web votes, once it has answered
  var counted = false;   // the server's tally already holds this browser's vote
  var server = 'unknown';// 'ok' | 'off' (said 404, or failed: the page is on its own) | 'unknown'
  var sent = 0;          // the latest POST's number: an older answer arriving late is dropped
  var pending = false;   // a vote is on its way: a tally read meanwhile would be stale
  var memoryVoter = null;
  var inviter = null;    // the asker's username, when the server gives one with the tally (Dec 13): copied on Get the app

  function voter() {
    var ok = /^[a-km-np-z2-9]{6}$/, id = null;
    try { id = localStorage.getItem('verdictVoter'); } catch (e) {}
    if (id && ok.test(id)) return id;
    if (memoryVoter) return memoryVoter;
    var letters = 'abcdefghijkmnpqrstuvwxyz23456789', bytes = new Uint8Array(6);   // 32 letters: a byte maps evenly
    crypto.getRandomValues(bytes);
    id = '';
    for (var i = 0; i < 6; i++) id += letters[bytes[i] % 32];
    memoryVoter = id;
    try { localStorage.setItem('verdictVoter', id); } catch (e) {}
    return id;
  }

  function inviterFrom(body) {                    // "from": the asker's username, or null (letters, digits, _ only)
    var f = body && typeof body === 'object' ? body.from : null;
    return typeof f === 'string' && /^[A-Za-z0-9_]{2,32}$/.test(f) ? f : null;
  }

  function tallyFrom(body) {                      // {d, c} as the contract gives it, or null
    var n = function (x) { return typeof x === 'number' && x >= 0 && x <= 100000 && Math.floor(x) === x; };
    return body && typeof body === 'object' && n(body.d) && n(body.c) ? { d: body.d, c: body.c } : null;
  }

  function call(path, body) {                     // resolves { status, tally }, or null when nothing usable came back
    if (typeof fetch !== 'function') return Promise.resolve(null);
    var stop = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (stop) stop.abort(); }, 7000);
    var options = { method: body ? 'POST' : 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' };
    if (stop) options.signal = stop.signal;
    if (body) { options.headers = { 'Content-Type': 'text/plain' }; options.body = JSON.stringify(body); }   // text/plain: no preflight
    return fetch(API + path, options).then(function (r) {
      return r.json().then(function (b) { return { t: tallyFrom(b), f: inviterFrom(b) }; }, function () { return { t: null, f: null }; })
        .then(function (x) { return { status: r.status, tally: x.t, from: x.f }; });
    }).catch(function () { return null; }).then(function (got) { clearTimeout(timer); return got; });
  }

  function loadTally() {                          // only ever the id: nothing else of the link is sent
    if (!ask || server === 'off') return;
    var id = ask.id;
    call('/v1/verdict/tally/' + id, null).then(function (got) {
      if (!ask || ask.id !== id) return;
      if (got && got.status === 200 && got.tally) { server = 'ok'; if (!pending) web = got.tally; inviter = got.from || inviter; draw(); }
      else if (got && got.status === 404) { server = 'off'; draw(); }
    });
  }

  function send() {
    if (!ask || !mine || server === 'off') return;
    var id = ask.id, n = ++sent;
    pending = true;
    call('/v1/verdict/votes', { id: id, voter: voter(), call: mine === 'dirty' ? 'd' : 'c', line: line }).then(function (got) {
      if (!ask || ask.id !== id || n !== sent) return;
      pending = false;
      if (got && got.tally && (got.status === 200 || got.status === 409)) { server = 'ok'; web = got.tally; counted = got.status === 200; }
      else { server = 'off'; counted = false; }
      draw();
    });
  }

  function totals() {
    var d = (ask ? ask.dirty : 0) + (web ? web.d : 0), c = (ask ? ask.clean : 0) + (web ? web.c : 0);
    if (mine && !counted) { if (mine === 'dirty') d += 1; else c += 1; }
    return { d: d, c: c };
  }

  function fit() {                                // the shop and its amount on one line, smaller when they are long (as in the app)
    var el = $('store'), size = 6.1;
    el.style.fontSize = '';
    // (A step at a time: the font spaces its letters wider as it gets smaller, so one sum falls short.)
    while (el.clientWidth && el.scrollWidth > el.clientWidth && size > 3) { size -= 0.15; el.style.fontSize = size + 'cqw'; }
  }

  function face(which) {                          // 'ask', 'dirty' or 'clean'
    ['ask', 'dirty', 'clean'].forEach(function (name) {
      var img = $('img-' + name);
      if (name === which && !img.getAttribute('src')) img.src = '/img/verdict-' + name + '.jpg';
      img.classList.toggle('on', name === which);
    });
    var judged = which !== 'ask';
    $('file').className = 'file' + (judged ? ' judged ' + which : '');
    document.body.className = judged ? which : '';
    $('stamp').hidden = !judged;
    $('stamp').textContent = judged ? which.toUpperCase() : '';
    $('dirty').setAttribute('aria-pressed', String(which === 'dirty'));
    $('clean').setAttribute('aria-pressed', String(which === 'clean'));
    $('buttons').classList.toggle('voted', judged);
    fit();
  }

  function slam() {                               // the stamp comes down; nothing moves for someone who asked for less motion
    if (calm) return;
    var file = $('file');
    file.classList.remove('slam');
    void file.offsetWidth;
    file.classList.add('slam');
    try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.isActive) navigator.vibrate(14); } catch (e) {}
  }

  function after(strong, small) {
    var p = $('after');
    p.textContent = '';
    var b = document.createElement('b'); b.textContent = strong || ''; p.appendChild(b);
    var s = document.createElement('span'); s.className = 'small'; s.textContent = small || ''; p.appendChild(s);
  }

  function chips() {
    var box = $('chips');
    box.textContent = '';
    box.className = 'chips ' + (mine || '');
    if (!mine) return;
    LINES[mine].forEach(function (words, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = words;
      b.setAttribute('aria-pressed', String(line === i));
      b.addEventListener('click', function () { line = line === i ? null : i; draw(); send(); });
      box.appendChild(b);
    });
  }

  /* Everything under the card, from what is known now. */
  function draw() {
    var t = totals(), n = t.d + t.c;
    $('verdict').hidden = !mine;
    $('sofar').hidden = !!mine;
    $('sofar').textContent = !ask || mine ? '' : n ? n + (n === 1 ? ' vote in. Yours?' : ' votes in. Yours?') : "No votes yet. You're first.";
    if (!mine) return;
    var lines = SAY[mine], sum = 0, id = ask ? ask.id : '';
    for (var i = 0; i < id.length; i++) sum += id.charCodeAt(i);
    after(lines[sum % lines.length], !ask || server === 'off' ? 'Text it back to them.' : counted ? "Counted. They'll see it." : '');
    $('quote').hidden = line === null;
    $('quote').textContent = line === null ? '' : '“' + LINES[mine][line] + '”';
    $('tally').hidden = !ask;
    $('lines').hidden = !ask;
    if (!ask) return;
    $('tally-d').textContent = 'Dirty ' + t.d;
    $('tally-c').textContent = 'Clean ' + t.c;
    $('bar').setAttribute('aria-label', 'Dirty ' + t.d + ', clean ' + t.c);
    $('bar-d').style.flexGrow = String(t.d);
    $('bar-c').style.flexGrow = String(t.c);
    $('bar-d').hidden = !t.d;
    $('bar-c').hidden = !t.c;
    var pressed = $('chips').querySelectorAll('button');
    if (pressed.length !== LINES[mine].length || !$('chips').classList.contains(mine)) chips();
    else for (var k = 0; k < pressed.length; k++) pressed[k].setAttribute('aria-pressed', String(line === k));
  }

  function vote(which) {
    if (mine === which) return;
    if (counted && web) { var was = mine === 'dirty' ? 'd' : 'c'; web = { d: web.d, c: web.c }; web[was] = Math.max(0, web[was] - 1); counted = false; }
    mine = which;
    line = null;
    face(which);
    $('punch').textContent = which === 'dirty' ? 'Dirty.' : 'Clean.';
    slam();
    draw();
    send();
  }

  function show() {
    var got = read(location.hash.slice(1));
    ask = typeof got === 'object' ? got : null;
    mine = null; line = null; web = null; counted = false; server = 'unknown'; sent += 1; pending = false; inviter = null;
    face('ask');
    $('file').classList.remove('slam');
    $('buttons').hidden = got === 'newer';
    $('store').textContent = ask ? ask.store + (ask.amount ? ' ' + ask.amount : '') : "A friend's charge";
    fit();
    $('punch').textContent = 'Clean or dirty?';
    $('quote').hidden = true;
    var words = ask && timesLine(ask.times);
    $('times').hidden = !words;
    $('times').textContent = words || '';
    draw();
    if (got === 'newer') { $('verdict').hidden = false; $('tally').hidden = true; $('lines').hidden = true; after('Update to vote', 'This question came from a newer version of the app.'); }
    loadTally();
  }

  // Get the app: with the asker's username known, their invite is copied first, the same line their /r# link copies, so the
  // app's invite card pastes it and whoever joins counts for them (Data/InvitePaste.swift reads this exact line). Nothing
  // is sent anywhere by this; without a name or a clipboard it is a plain link to the App Store.
  Array.prototype.forEach.call(document.querySelectorAll('a.get, a.again'), function (link) {
    link.addEventListener('click', function (event) {
      if (!inviter || !navigator.clipboard || !navigator.clipboard.writeText) return;
      event.preventDefault();
      var done = false, go = function () { if (!done) { done = true; location.href = link.href; } };
      navigator.clipboard.writeText('Money Laundering referral link: invite from @' + inviter).then(function () {
        $('copied').hidden = false; setTimeout(go, 600);
      }, go);
      setTimeout(go, 1600);
    });
  });

  $('dirty').addEventListener('click', function () { vote('dirty'); });
  $('clean').addEventListener('click', function () { vote('clean'); });
  window.addEventListener('hashchange', show);
  window.addEventListener('resize', fit);
  document.addEventListener('visibilitychange', function () {       // looked at again: the count may have moved
    if (document.visibilityState === 'visible' && ask && server === 'ok' && !pending) loadTally();
  });
  show();
})(this);
