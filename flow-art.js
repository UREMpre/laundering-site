// Art for the Cover Flow cards (flow.js): the real shop's logo (founder, Dec 10: "use actual brands"), and a made-up dark
// map behind each card, drawn procedurally from the shop's name. The streets are invented.
// window.FlowArt.logo(shop) -> an <img> string or null; window.FlowArt.map(shop, pinHex, c1, c2) -> CSS url(...).
(function () {
  "use strict";

  // The brands' own marks: each company's App Store icon (Target's from target.com), 360 px, in img/brands/. They name the
  // shop on a charge, as the app does; none of them is a partner or sponsor.
  var LOGOS = {
    "Uber Eats": "ubereats", "Sephora": "sephora", "Target": "target", "Waffle House": "wafflehouse", "DoorDash": "doordash",
    "Netflix": "netflix", "Starbucks": "starbucks", "Kroger": "kroger", "Best Buy": "bestbuy", "7-Eleven": "7eleven"
  };

  // ---- maps ----
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
  function rng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var STREETS = ["Lint Ave", "Rinse Rd", "Tumble Dr", "Hamper Ln", "Starch St", "Bleach Blvd", "Spin Way", "Fold St", "Collar Ave",
                 "Pocket Rd", "Button St", "Sock Ln", "Cuff Ct", "Pleat Pkwy", "Hem St", "Wringer Rd", "Gingham Ave", "Bobbin Way"];
  var C = { street: "#41454d", block: "#23252a", bldg: "#2c2f36", main: "#6a6e78", casing: "#1a1b1f",
            park: "#1f3a2b", parkPath: "#2a4a37", water: "#182c44", label: "#a7abb3" };
  var W = 360, H = 461, CX = 180, CY = 230, PX = 180, PY = 205, R = 340;

  function f(n) { return Math.round(n * 10) / 10; }
  function hex(n) { return "#" + ("00000" + n.toString(16)).slice(-6); }

  function map(seedStr, pinHex, c1, c2) {
    var r = rng(hash(seedStr));
    var ang = (r() * 2 - 1) * 20, rad = ang * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    // grid frame -> screen: rotate about (CX, CY)
    function toScreen(x, y) { return [CX + x * cs - y * sn, CY + x * sn + y * cs]; }
    var pr = [(PX - CX) * cs + (PY - CY) * sn, -(PX - CX) * sn + (PY - CY) * cs];
    function lines(lo, hi) { var a = [], v = -R - r() * 20; while (v < R) { a.push(v); v += lo + r() * (hi - lo); } a.push(v); return a; }
    var xs = lines(30, 62), ys = lines(26, 46);
    function near(a, v) { var b = 0; for (var i = 1; i < a.length; i++) if (Math.abs(a[i] - v) < Math.abs(a[b] - v)) b = i; return b; }
    // main roads: one each way passing near the place, and one more further off
    var mx = [near(xs, pr[0] + (r() < 0.5 ? -1 : 1) * (20 + r() * 40))];
    var my = [near(ys, pr[1] + (r() < 0.5 ? -1 : 1) * (15 + r() * 35)), near(ys, pr[1] + 150 + r() * 60)];
    if (r() < 0.6) mx.push(near(xs, pr[0] + (r() < 0.5 ? -1 : 1) * (130 + r() * 50)));
    function isMain(arr, i) { return arr.indexOf(i) >= 0; }

    var out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="xMidYMid slice">',
      '<rect width="' + W + '" height="' + H + '" fill="' + C.street + '"/>',
      '<g transform="translate(' + CX + " " + CY + ") rotate(" + f(ang) + ')">'];

    // a park: a block or two, never under the place
    var pi = 1 + Math.floor(r() * (xs.length - 3)), pj = 1 + Math.floor(r() * (ys.length - 3)), tries = 0;
    function parkHits(i, j) { return pr[0] > xs[i] - 10 && pr[0] < xs[i + 2] + 10 && pr[1] > ys[j] - 10 && pr[1] < ys[j + 1] + 10; }
    function parkSeen(i, j) { var s = toScreen((xs[i] + xs[i + 2]) / 2, (ys[j] + ys[j + 1]) / 2); return s[0] > 0 && s[0] < W && s[1] > 20 && s[1] < 300; }
    while ((parkHits(pi, pj) || !parkSeen(pi, pj)) && tries++ < 40) { pi = 1 + Math.floor(r() * (xs.length - 3)); pj = 1 + Math.floor(r() * (ys.length - 3)); }

    for (var i = 0; i < xs.length - 1; i++) {
      for (var j = 0; j < ys.length - 1; j++) {
        var s = toScreen((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
        if (s[0] < -70 || s[0] > W + 70 || s[1] < -70 || s[1] > H + 70) continue;
        var gl = isMain(mx, i) ? 4.5 : 2.2, gr = isMain(mx, i + 1) ? 4.5 : 2.2, gt = isMain(my, j) ? 4.5 : 2.2, gb = isMain(my, j + 1) ? 4.5 : 2.2;
        var x0 = xs[i] + gl, y0 = ys[j] + gt, w = xs[i + 1] - gr - x0, h = ys[j + 1] - gb - y0;
        var inPark = (i === pi || i === pi + 1) && j === pj;
        if (inPark) continue;
        out.push('<rect x="' + f(x0) + '" y="' + f(y0) + '" width="' + f(w) + '" height="' + f(h) + '" rx="1.5" fill="' + C.block + '"/>');
        // a few building footprints
        var k = Math.floor(r() * 3);
        for (var b = 0; b < k; b++) {
          var bw = 6 + r() * (w * 0.4), bh = 5 + r() * (h * 0.4);
          var bx = x0 + 2 + r() * Math.max(0, w - bw - 4), by = y0 + 2 + r() * Math.max(0, h - bh - 4);
          out.push('<rect x="' + f(bx) + '" y="' + f(by) + '" width="' + f(bw) + '" height="' + f(bh) + '" fill="' + C.bldg + '"/>');
        }
      }
    }
    var px0 = xs[pi] + 2.2, py0 = ys[pj] + 2.2, pw = xs[pi + 2] - 2.2 - px0, ph = ys[pj + 1] - 2.2 - py0;
    out.push('<rect x="' + f(px0) + '" y="' + f(py0) + '" width="' + f(pw) + '" height="' + f(ph) + '" rx="3" fill="' + C.park + '"/>');
    out.push('<path d="M' + f(px0 + 4) + " " + f(py0 + ph * 0.7) + "C" + f(px0 + pw * 0.3) + " " + f(py0 + ph * 0.2) + " " + f(px0 + pw * 0.6) + " " +
             f(py0 + ph * 0.9) + " " + f(px0 + pw - 4) + " " + f(py0 + ph * 0.35) + '" fill="none" stroke="' + C.parkPath + '" stroke-width="1.6"/>');
    out.push('<circle cx="' + f(px0 + pw * 0.3) + '" cy="' + f(py0 + ph * 0.35) + '" r="' + f(Math.min(pw, ph) * 0.16) + '" fill="' + C.parkPath + '"/>');
    out.push("</g>");

    // water, in screen space, kept clear of the place
    var kind = r(), wpath = "";
    if (kind < 0.42) {
      var top = r() < 0.5, ya = top ? 20 + r() * 60 : 330 + r() * 100, yb = top ? 30 + r() * 70 : 320 + r() * 110;
      wpath = '<path d="M-20 ' + f(ya) + "C" + f(90 + r() * 40) + " " + f(ya + (r() * 2 - 1) * 60) + " " + f(230 + r() * 40) + " " + f(yb + (r() * 2 - 1) * 60) + " 380 " + f(yb) +
              '" fill="none" stroke="' + C.water + '" stroke-width="' + f(24 + r() * 16) + '"/>';
    } else if (kind < 0.8) {
      var left = r() < 0.5, a = 25 + r() * 60, bb = 25 + r() * 70, m = 40 + r() * 50;
      var X = function (v) { return left ? v : W - v; };
      wpath = '<path d="M' + X(-10) + " -10L" + f(X(a)) + " -10C" + f(X(a + 30)) + " 120 " + f(X(m - 30)) + " 200 " + f(X(m)) + " 270S" + f(X(bb + 30)) + " 400 " + f(X(bb)) +
              " " + (H + 10) + "L" + X(-10) + " " + (H + 10) + 'Z" fill="' + C.water + '"/>';
    } else {
      var lx = r() < 0.5 ? 40 + r() * 30 : W - 40 - r() * 30, ly = r() < 0.5 ? 50 + r() * 50 : 360 + r() * 60;
      wpath = '<ellipse cx="' + f(lx) + '" cy="' + f(ly) + '" rx="' + f(36 + r() * 24) + '" ry="' + f(24 + r() * 16) + '" transform="rotate(' + f(r() * 40 - 20) + " " + f(lx) + " " + f(ly) + ')" fill="' + C.water + '"/>';
    }
    out.push(wpath);

    // main roads over the water (bridges), with labels
    out.push('<g transform="translate(' + CX + " " + CY + ") rotate(" + f(ang) + ')">');
    var roads = [];
    mx.forEach(function (i) { roads.push("M" + f(xs[i]) + " " + -R + "V" + R); });
    my.forEach(function (j) { roads.push("M" + -R + " " + f(ys[j]) + "H" + R); });
    if (r() < 0.5) { var d0 = (r() * 2 - 1) * 120; roads.push("M" + -R + " " + f(d0 - R * 0.6) + "L" + R + " " + f(d0 + R * 0.6)); }
    out.push('<path d="' + roads.join("") + '" fill="none" stroke="' + C.casing + '" stroke-width="10"/>');
    out.push('<path d="' + roads.join("") + '" fill="none" stroke="' + C.main + '" stroke-width="7"/>');

    var names = STREETS.slice(), used = 0;
    function pick() { var k = Math.floor(r() * (names.length - used)); var n = names[k]; names[k] = names[names.length - 1 - used]; used++; return n.toUpperCase(); }
    function label(x, y, rot, size, op) {
      out.push('<text x="' + f(x) + '" y="' + f(y) + '" transform="rotate(' + rot + " " + f(x) + " " + f(y) + ')" font-family="Helvetica, Arial, sans-serif" font-size="' + size +
               '" font-weight="600" letter-spacing="1.2" fill="' + C.label + '" fill-opacity="' + op + '" text-anchor="middle" dominant-baseline="central">' + pick() + "</text>");
    }
    var side = r() < 0.5 ? -1 : 1;
    label(pr[0] + side * (95 + r() * 30), ys[my[0]], 0, 8.5, 0.75);
    label(xs[mx[0]], pr[1] + 48 + r() * 16, -90, 8.5, 0.75);
    // two minor streets, fainter
    for (var q = 0; q < 2; q++) {
      var jj = near(ys, pr[1] - 60 - q * 80 - r() * 20);
      if (!isMain(my, jj)) label(pr[0] + (q ? -1 : 1) * (60 + r() * 60), ys[jj], 0, 6.5, 0.5);
    }
    out.push("</g>");

    // the app's 18% shade, then a wash of the category colour so the carousel keeps its colours
    out.push('<rect width="' + W + '" height="' + H + '" fill="#000" fill-opacity=".18"/>');
    out.push('<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>');
    out.push('<rect width="' + W + '" height="' + H + '" fill="url(#t)" fill-opacity=".28"/>');
    // the place: the app's soft dot (PlaceSnapshots: system red, white ring)
    var pc = pinHex == null ? "#ff453a" : hex(pinHex);
    out.push('<circle cx="' + PX + '" cy="' + PY + '" r="22" fill="' + pc + '" fill-opacity=".3"/>' +
             '<circle cx="' + PX + '" cy="' + PY + '" r="7" fill="' + pc + '" stroke="#fff" stroke-width="2.5"/>');
    out.push("</svg>");
    return 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out.join("")) + '")';
  }

  window.FlowArt = {
    logo: function (shop) { return LOGOS[shop] ? '<img src="/img/brands/' + LOGOS[shop] + '.jpg" width="360" height="360" alt="" decoding="async">' : null; },
    map: map,
    shops: Object.keys(LOGOS)
  };
})();
