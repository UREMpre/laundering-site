/* The creator program's page. It talks to one place, the app's own service (backend/app/creators.py): no cookies, no other
   host. The session is kept in this browser only (localStorage, "creator") until signing out, 30 days at most.
   A username from the service is put in as text, never as HTML. */
(function () {
  var API = 'https://laundering-api-35rekrtt3q-uc.a.run.app/v1/creators/';
  // Trying it against a service on this Mac: localhost only.
  if (location.hostname === 'localhost') API = new URLSearchParams(location.search).get('api') || 'http://localhost:8080/v1/creators/';
  var $ = function (id) { return document.getElementById(id); };
  var token = null, typed = null, key = null;
  try { token = localStorage.getItem('creator'); } catch (e) {}
  function keep(t) { token = t; try { t ? localStorage.setItem('creator', t) : localStorage.removeItem('creator'); } catch (e) {} }

  function call(method, path, body) {
    var headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(API + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined, credentials: 'omit' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.ok) return d;
          var why = d && d.detail && d.detail.code ? d.detail : { code: 'http', message: 'That didn\'t work. Try again.' };
          throw why;
        });
      }, function () { throw { code: 'offline', message: 'Can\'t reach us right now. Try again in a minute.' }; });
  }
  function say(text) { $('say').textContent = text || ''; }
  function show(form) {
    ['start', 'code', 'mail'].forEach(function (f) { $(f).hidden = f !== form; });
    say('');
  }
  function submit(form, work) {
    $(form).addEventListener('submit', function (e) {
      e.preventDefault();
      var button = $(form).querySelector('button');
      if (button.disabled) return;
      button.disabled = true; say('');
      work(new FormData($(form))).catch(function (why) { say(why.message); }).then(function () { button.disabled = false; });
    });
  }

  submit('start', function (f) {
    typed = { username: String(f.get('username')).trim().replace(/^@/, ''), email: String(f.get('email')).trim() };
    return call('POST', 'start', typed).then(function () { show('code'); $('code').elements.code.value = ''; $('code').elements.code.focus(); });
  });
  submit('code', function (f) {
    return call('POST', 'verify', { username: typed.username, email: typed.email, code: String(f.get('code')) }).then(enter);
  });
  submit('mail', function (f) { return call('POST', 'open', { key: key, email: String(f.get('email')).trim() }).then(enter); });
  $('again').addEventListener('click', function () { show('start'); });

  function enter(d) { keep(d.token); return load(); }
  function load() {
    return call('GET', 'me').then(draw, function (why) {
      if (why.code === 'sign_in') { keep(null); out(); return; }
      throw why;
    });
  }
  function out() { $('in').hidden = $('account').hidden = true; $('out').hidden = false; show('start'); words(null); }

  var STATES = { signed_up: 'Joined', trial: 'Free trial', subscribed: 'Subscribed', counted: 'Subscribed', lapsed: 'Cancelled' };
  function money(cents) { return '$' + (cents / 100).toLocaleString('en-US'); }
  function day(iso) { return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); }

  function draw(me) {
    $('out').hidden = true; $('in').hidden = $('account').hidden = false;
    $('hello').textContent = '@' + me.username;
    $('paused').hidden = me.subscribed;
    $('email').textContent = me.email;
    $('link').textContent = me.link.replace('https://', '');
    var t = me.totals, p = me.prize, have = t.paying;
    $('goal').hidden = !p || p.state === 'ended';
    if (p) {
      var left = Math.max(0, p.needed - have), amount = money(p.amount_cents);
      $('have').textContent = have; $('need').textContent = p.needed;
      $('bar').style.width = Math.min(100, 100 * have / p.needed) + '%';
      $('barlabel').setAttribute('aria-label', have + ' of ' + p.needed);
      $('claim').hidden = p.state !== 'open' || !me.subscribed;
      $('claim').textContent = 'Claim ' + amount;
      $('goalsay').textContent = p.state === 'open' ? 'You did it. ' + amount + ' is yours.'
        : p.state === 'submitted' ? 'Claimed. We\'ll email you about your ' + amount + '.'
        : p.state === 'paid' ? amount + ' paid. Thank you.'
        : left + ' more to ' + amount + (p.paid_times ? '. Paid so far: ' + money(p.amount_cents * p.paid_times) + '.' : '.');
      if (p.last_day) $('ends').textContent = 'Claims are open through ' + day(p.last_day) + '.';
    }
    $('stats').textContent = '';
    [['Joined with your link', t.joined], ['On a free trial', t.in_trial], ['Subscribed now', t.paying + t.waiting], ['Cancelled', t.left]].forEach(function (s) {
      var c = document.createElement('div'), b = document.createElement('b'), l = document.createElement('span');
      c.className = 'card'; b.textContent = s[1]; l.textContent = s[0]; c.append(b, l); $('stats').append(c);
    });
    var list = $('people'); list.textContent = '';
    if (!me.people.length) { var none = document.createElement('li'); none.textContent = 'Nobody yet. Post the link.'; list.append(none); }
    me.people.forEach(function (f) {
      var li = document.createElement('li'), n = document.createElement('b'), s = document.createElement('span');
      var gone = f.state === 'counted' && f.paying === false;
      n.textContent = f.username ? '@' + f.username : 'Someone new';
      s.textContent = gone ? 'Cancelled' : (STATES[f.state] || 'Joined');
      if ((f.state === 'counted' && !gone) || f.state === 'subscribed') s.className = 'on';
      li.append(n, s); list.append(li);
    });
    words(me.link);
  }

  function copy(button, text) {
    var was = button.textContent;
    navigator.clipboard.writeText(text).then(function () { button.textContent = 'Copied'; }, function () { button.textContent = 'Couldn\'t copy'; })
      .then(function () { setTimeout(function () { button.textContent = was; }, 1500); });
  }
  $('copy').addEventListener('click', function () { copy($('copy'), 'https://' + $('link').textContent); });

  function words(link) {
    var at = link || 'your link here', box = $('words'); box.textContent = '';
    ['My budget app has a cat and she is disappointed in me. #ad\n' + at,
     'One number a day. That\'s the whole budget. #ad\n' + at,
     'I launder my money. Legally. #ad\n' + at].forEach(function (text) {
      var c = document.createElement('div'), p = document.createElement('p'), b = document.createElement('button');
      c.className = 'card'; p.textContent = text; b.className = 'quiet'; b.textContent = 'Copy';
      b.addEventListener('click', function () { copy(b, text); });
      c.append(p, b); box.append(c);
    });
  }

  $('claim').addEventListener('click', function () {
    $('claim').disabled = true; $('claimsay').hidden = true;
    call('POST', 'claim').then(draw, function (why) { $('claimsay').hidden = false; $('claimsay').textContent = why.message; })
      .then(function () { $('claim').disabled = false; });
  });
  $('signout').addEventListener('click', function () { call('POST', 'signout').catch(function () {}).then(function () { keep(null); out(); scrollTo(0, 0); }); });
  $('leave').addEventListener('click', function () { $('sure').hidden = false; });
  $('leaveno').addEventListener('click', function () { $('sure').hidden = true; });
  $('leaveyes').addEventListener('click', function () {
    call('DELETE', 'me').then(function () { keep(null); $('sure').hidden = true; out(); scrollTo(0, 0); }, function (why) { $('sure').querySelector('p').textContent = why.message; });
  });

  // From the app's button: the key rides after the # (never sent to the site's host) and is taken out of the address at once.
  var m = /^#k=([\w-]{20,100})$/.exec(location.hash);
  if (m) {
    key = m[1];
    history.replaceState(null, '', location.pathname + location.search);
    keep(null);
    call('POST', 'open', { key: key }).then(enter).catch(function (why) { show(why.code === 'email_needed' ? 'mail' : 'start'); if (why.code !== 'email_needed') say(why.message); });
  } else if (token) {
    load().catch(function (why) { say(why.message); });
  }
  words(null);
})();
