/* verdict.js: "Clean or dirty?" for somebody without the app (verdict.html). The question is in the part of the link after
 * the "#", which a browser never sends anywhere: not to this site, not to a log. This file makes no request, sets no cookie
 * and stores nothing; a vote here changes the page and is gone with it (the page says so: text it back).
 *
 * The format, and how strictly it is read, is the app's (Ledger, TownKit/Verdict/VerdictAsk.swift):
 *   #v=1&i=<10>&s=<shop>&n=<2 to 99>&a=<hundredths><currency>&w=<votes>
 * Known keys once each, every value held to its characters and length. Anything else and the page shows no detail at all.
 * What is read reaches the page through textContent only, never as markup.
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

  var SAY = {
    dirty: ['The machine agrees.', 'Harsh. Fair.', 'It was never coming out clean.'],
    clean: ['Generous of you.', 'The machine has questions.', 'Noted. Suspicious, but noted.']
  };
  var $ = function (id) { return document.getElementById(id); };
  var ask = null;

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
    $('stamp').hidden = !judged;
    $('stamp').textContent = judged ? which.toUpperCase() : '';
    $('dirty').setAttribute('aria-pressed', String(which === 'dirty'));
    $('clean').setAttribute('aria-pressed', String(which === 'clean'));
    fit();
  }

  function after(strong, small) {
    var p = $('after');
    p.textContent = '';
    if (strong) { var b = document.createElement('b'); b.textContent = strong; p.appendChild(b); }
    if (small) { var s = document.createElement('span'); s.className = 'small'; s.textContent = small; p.appendChild(s); }
  }

  function vote(which) {
    var lines = SAY[which], sum = 0, id = ask && ask.id || '';
    for (var i = 0; i < id.length; i++) sum += id.charCodeAt(i);
    face(which);
    $('punch').textContent = which === 'dirty' ? 'Dirty.' : 'Clean.';
    after(lines[sum % lines.length], 'Text it back to them. This page keeps nothing.');
  }

  function show() {
    var got = read(location.hash.slice(1));
    ask = typeof got === 'object' ? got : null;
    face('ask');
    after(null, null);
    $('buttons').hidden = got === 'newer';
    $('store').textContent = ask ? ask.store + (ask.amount ? ' ' + ask.amount : '') : "A friend's charge";
    fit();
    $('punch').textContent = 'Clean or dirty?';
    var line = ask && timesLine(ask.times);
    $('times').hidden = !line;
    $('times').textContent = line || '';
    if (got === 'newer') after('Update to vote', 'This question came from a newer version of the app.');
    else if (ask && ask.dirty + ask.clean > 0) {
      after(null, 'So far: ' + [ask.dirty ? ask.dirty + ' dirty' : '', ask.clean ? ask.clean + ' clean' : ''].filter(Boolean).join(', ') + '.');
    }
  }

  $('dirty').addEventListener('click', function () { vote('dirty'); });
  $('clean').addEventListener('click', function () { vote('clean'); });
  window.addEventListener('hashchange', show);
  show();
})(this);
