/*
 * washer.js: the washing machine, Mouse and the money, for laundering.app/u and /r.
 * One self-contained file: no library, no storage, no cookie, and no network request of its own (card.js may hand it a
 * person's public look: see `MLPicture.show` at the end, and site/README.md).
 *
 * Ported from the app's own drawing code, same shapes, same colours:
 *   - the machine and its styles (every `WasherSkin`): Ledger/Theme/Washer/WasherCartoonView.swift (Painter.draw*,
 *     Painter.Look.of), door at WasherStyle.door in WasherView.swift (porthole centre 0.46, 0.63 of the square);
 *   - the money and how it is drawn towards the door and swallowed: Ledger/Views/MoneySwirl.swift (MoneyFlow.step / .draw);
 *     the money looks (`MoneyTheme`): ProfilePictureView.piece in Ledger/Views/ProfilePicture.swift, MarkedBill, RoseGold;
 *     the ring round Mouse alone: ProfileMoney.spot in Ledger/Views/ProfilePictureGags.swift;
 *   - the lock-screen look (money IN FRONT of the machine, notes with a white border): Ledger/Views/LaunchStage.swift;
 *   - Mouse (every coat, the bow tie, every hat, the size): CatPainter in Ledger/Views/Cat/CatArt.swift (front .sit, head,
 *     bowTie), MouseCoat / BowColor / MouseHatStyle in Views/Cat/MouseCloset.swift, the town-life hats in
 *     Views/Cat/TownLifeThings.swift, the earmuffs in Views/Cat/SquareThings.swift, MouseSize in Data/Mouse.swift;
 *   - where everyone stands: ProfilePictureView (washer, Mouse, or both) in Ledger/Views/ProfilePicture.swift;
 *   - what is lifted above white: Ledger/Views/HDRGlow.swift and Theme/Washer/WasherHDR.swift.
 *
 * Layers, from the bottom:
 *   1. a 2D canvas with the whole picture in ordinary colours. This is the picture everywhere.
 *   2. only where the browser says the screen can show brighter than white (`dynamic-range: high`) and WebGPU can
 *      present an extended-range canvas: a second canvas over the first, drawn by a tiny shader from two "lift"
 *      layers (the lit parts only), multiplied above 1.0. See the README note for what each browser does.
 *
 * Query switches (for checking, not for visitors): ?hdr=off  the plain picture only
 *                                                  ?hdr=debug outline every lifted part and print what was found
 *                                                  ?hdr=force try the HDR layer even when the browser says "standard"
 *                                                  (combine: ?hdr=debug,force)
 *
 * The home page's header (index.html) asks for the play field with `<canvas id="washer" data-play="touch hover">`:
 * a bigger, transparent-edged box (440 x 400) with the washer and Mouse inside it, twice the money, and the money
 * reacting to a finger as on the app's lock screen (MoneySwirl.swift: LockTouch and MoneyFlow.step / scatter / fling).
 * `touch` = a press or drag shoves and drags the notes, a tap scatters them, a flick throws them; `hover` = a mouse
 * with no button down pushes them too, more gently (anywhere over the header). Since Nov 25 the play field's money is not
 * drawn in the washer's box but on a page-wide canvas over the header and down to the carousel (see "the big money
 * field" below): a vortex from the header's top, sides and below, and a faint drift down the whole page that the
 * washer's door pulls on. Off the header only the drift runs; a hidden tab stops everything. Without
 * `data-play` (u.html, r.html) nothing of this exists and the picture is exactly as before.
 *
 * The ads' landing page (get.html) asks for one gag with `<canvas id="washer" data-gag="sneeze">` (founder, Dec 1: "make
 * sure mouse sneezes or does something funny almost immediately after load"): see "the sneeze" below. Once per page load,
 * about a second in, Mouse winds up and sneezes, the blast scatters the notes as a tap does, one note lands on her head and
 * gets a slow blink, then it lifts off into the stream. Only with `data-gag="sneeze"`, the washer-and-Mouse picture and no
 * `data-play`; Reduce Motion gets one still frame of the sneeze moment. Without the attribute none of it runs.
 * Check-only switch (localhost / 127.0.0.1 only): ?gag=<seconds> holds the sneeze page at that moment of its clock.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('washer');
  if (!canvas || !canvas.getContext) return;
  var art = canvas.parentNode;
  var PLAYS = (canvas.getAttribute('data-play') || '').split(/\s+/);
  var PLAY = canvas.hasAttribute('data-play'), HOVER = PLAY && PLAYS.indexOf('hover') >= 0;

  // ---- switches -------------------------------------------------------------------------------------------------
  var flags = (/[?&]hdr=([^&#]*)/.exec(location.search) || [0, ''])[1].split(',');
  var OFF = flags.indexOf('off') >= 0, DEBUG = flags.indexOf('debug') >= 0, FORCE = flags.indexOf('force') >= 0;
  var STILL = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var GAG = !PLAY && canvas.getAttribute('data-gag') === 'sneeze';   // the sneeze (get.html only)
  var HOLD = null;                                   // ?gag=<seconds> on localhost: the sneeze page held at that moment
  if (GAG && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    var holdM = /[?&]gag=([0-9.]{1,6})(?:[&#]|$)/.exec(location.search);
    if (holdM && isFinite(parseFloat(holdM[1]))) HOLD = parseFloat(holdM[1]);
  }

  // ---- sizes ----------------------------------------------------------------------------------------------------
  // The picture is drawn in a 320 x 232 box (CSS px at full size); the washer is a 180 square inside it, centred on
  // its porthole so the door side balances the body. The canvas scales with the page; the backing store is at most 2x.
  var LW = PLAY ? 440 : 320, LH = PLAY ? 400 : 232;   // the play field: about an iPhone's width of room round the machine
  var S = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  var W = Math.round(LW * S), H = Math.round(LH * S);
  var SIZE = PLAY ? 235 : 180, OX = PLAY ? 140 : 77, OY = PLAY ? 80 : 22;   // washer square: side, and where its top-left sits in the box
  var DOOR = { x: OX + 0.46 * SIZE, y: OY + 0.63 * SIZE };   // where the money goes in (the porthole's centre)

  function layer() { var c = document.createElement('canvas'); c.width = W; c.height = H; return c; }
  canvas.width = W; canvas.height = H;
  var main = canvas.getContext('2d');
  var liftM = layer(), liftK = layer();             // HDR "lift" layers: M = the machine's lit parts, K = the money's
  var lm = liftM.getContext('2d'), lk = liftK.getContext('2d');

  // ---- colours (the app's, as 0...1 triples) ---------------------------------------------------------------------
  function c3(r, g, b) { return [r, g, b]; }
  function css(c, a) { return 'rgba(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + (a == null ? 1 : a) + ')'; }
  function hsb(h, s, v) {                            // SwiftUI Color(hue:saturation:brightness:)
    h = ((h % 1) + 1) % 1 * 6; var i = Math.floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
    return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  }
  // SwiftUI's Color.mix(with:by:) mixes in a perceptual space (Oklab): the same here, so the money looks match.
  function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function gam(c) { c = clamp(c, 0, 1); return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
  function oklab(c) {
    var r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function fromOklab(o) {
    var l = Math.pow(o[0] + 0.3963377774 * o[1] + 0.2158037573 * o[2], 3), m = Math.pow(o[0] - 0.1055613458 * o[1] - 0.0638541728 * o[2], 3),
        s = Math.pow(o[0] - 0.0894841775 * o[1] - 1.2914855480 * o[2], 3);
    return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
            gam(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
  }
  function mix(a, b, k) { var p = oklab(a), q = oklab(b); return fromOklab([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]); }

  var TINT = c3(.30, .87, .62);                      // the washer's tint: water, lights, display (the same for every style)
  var AMBER = c3(1, .78, .30);
  var SPARKLE = [TINT[0] * .25 + .75, TINT[1] * .25 + .75, TINT[2] * .25 + .75];
  var WHITE = c3(1, 1, 1), BLACK = c3(0, 0, 0);
  var BILL = c3(0x34 / 255, 0xD3 / 255, 0x99 / 255); // Palette.inflow (Deep Glass #34D399), the note colour on the lock screen
  var GOLD = c3(.99, .80, .28);                      // Painter.gold: coins, the crown
  var GOLD_DARK = c3(.80, .57, .12);

  // ---- the washer's styles (WasherCartoonView.Painter.Look.of) -----------------------------------------------------
  // Every field the app's Look has. `plate` says whose number goes on the plate: the founder number or the invite number.
  function look(o) {
    var base = { cream: c3(.99, .96, .90), creamShade: c3(.89, .85, .77), ink: c3(.15, .16, .21), panel: c3(.23, .25, .32),
                 panelLight: c3(.36, .39, .47), ring: c3(.93, .94, .96), ringShade: c3(.71, .74, .80), steel: c3(.48, .52, .60),
                 steelLight: c3(.78, .81, .87), sky: c3(.45, .76, 1), rim: .55, stripe: null, trim: null, flowing: false,
                 sheen: false, crown: false, plate: null, metal: false, plateMetal: [c3(.98, .86, .52), c3(.78, .56, .20)],
                 plateInk: c3(.24, .15, .04) };
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) base[k] = o[k];
    return base;
  }
  var SKINS = {
    classic: look({}),
    retro: look({ cream: c3(.72, .91, .84), creamShade: c3(.55, .78, .71), ink: c3(.20, .26, .30), panel: c3(.96, .52, .44),
                  panelLight: c3(1, .72, .62), ring: c3(1, .97, .90), ringShade: c3(.90, .82, .68), steel: c3(.62, .70, .70),
                  steelLight: c3(.86, .92, .90), sky: c3(.55, .88, .95) }),
    chrome: look({ cream: c3(.80, .83, .88), creamShade: c3(.58, .62, .70), ink: c3(.12, .14, .20), panel: c3(.16, .18, .24),
                   panelLight: c3(.42, .47, .58), ring: c3(.98, .99, 1), ringShade: c3(.62, .68, .80), steel: c3(.55, .62, .74),
                   steelLight: c3(.90, .94, 1), sky: c3(.30, .62, 1), metal: true }),
    neon: look({ cream: c3(.09, .08, .16), creamShade: c3(.05, .04, .10), ink: c3(.25, 1, .88), panel: c3(.16, .06, .26),
                 panelLight: c3(1, .30, .80), ring: c3(.18, .12, .34), ringShade: c3(1, .30, .80), steel: c3(.30, .22, .52),
                 steelLight: c3(.62, .50, 1), sky: c3(.40, .95, 1) }),
    gold: look({ cream: c3(.99, .82, .32), creamShade: c3(.82, .60, .14), ink: c3(.26, .17, .05), panel: c3(.30, .20, .08),
                 panelLight: c3(.62, .44, .16), ring: c3(1, .94, .70), ringShade: c3(.86, .66, .22), steel: c3(.70, .52, .18),
                 steelLight: c3(1, .90, .56), sky: c3(1, .96, .78), metal: true }),
    getaway: look({ cream: c3(.17, .17, .20), creamShade: c3(.09, .09, .11), ink: c3(.03, .03, .05), panel: c3(.07, .07, .09),
                    panelLight: c3(.30, .30, .34), ring: c3(.34, .35, .40), ringShade: c3(.20, .20, .24), steel: c3(.26, .27, .32),
                    steelLight: c3(.62, .64, .70), sky: c3(1, .80, .30), rim: 0, stripe: c3(.93, .22, .22) }),
    perpetual: look({ cream: c3(.36, .30, .80), creamShade: c3(.16, .62, .78), ink: c3(.08, .06, .20), panel: c3(.10, .08, .24),
                      panelLight: c3(.46, .40, .86), ring: c3(.95, .95, 1), ringShade: c3(.66, .62, .94), steel: c3(.40, .36, .70),
                      steelLight: c3(.84, .82, 1), sky: c3(.60, .92, 1), flowing: true }),
    untouchable: look({ cream: c3(.99, .97, .98), creamShade: c3(.84, .86, .95), ink: c3(.30, .22, .10), panel: c3(.16, .15, .30),
                        panelLight: c3(.92, .74, .34), ring: c3(1, .88, .52), ringShade: c3(.84, .62, .20), steel: c3(.74, .72, .84),
                        steelLight: c3(1, .97, .90), sky: c3(.90, .86, 1), trim: c3(.86, .64, .20), sheen: true, crown: true }),
    founder: look({ cream: c3(.10, .42, .33), creamShade: c3(.05, .27, .22), ink: c3(.04, .13, .11), panel: c3(.96, .92, .80),
                    panelLight: c3(.80, .62, .28), ring: c3(.93, .76, .40), ringShade: c3(.68, .48, .18), steel: c3(.52, .56, .54),
                    steelLight: c3(.90, .90, .84), sky: c3(.98, .90, .62), trim: c3(.80, .60, .24), plate: 'founder' }),
    plusOne: look({ cream: c3(.98, .82, .77), creamShade: c3(.86, .61, .57), ink: c3(.31, .15, .15), panel: c3(.99, .95, .88),
                    panelLight: c3(.79, .47, .43), ring: c3(.98, .86, .80), ringShade: c3(.80, .52, .47), steel: c3(.76, .58, .56),
                    steelLight: c3(1, .93, .89), sky: c3(1, .88, .84), trim: c3(.74, .43, .38),
                    plateMetal: [c3(1, .87, .80), c3(.80, .50, .45)], plateInk: c3(.36, .16, .14), plate: 'invite' })
  };
  var SKIN_NAMES = { classic: 'washing machine', retro: 'retro washing machine', chrome: 'chrome washing machine',
                     neon: 'neon washing machine', gold: 'gold vault washing machine', getaway: 'black getaway washing machine',
                     perpetual: 'colour-shifting washing machine', untouchable: 'pearl and gold washing machine with a crown',
                     founder: "founder's edition washing machine", plusOne: 'rose gold washing machine' };

  // ---- the money looks (MoneyTheme; ProfilePictureView.piece) ------------------------------------------------------
  var WORLD = [c3(.30, .80, .56), c3(.36, .62, .98), c3(.98, .52, .66), c3(.98, .68, .30), c3(.66, .52, .96)];   // MoneyFlow.worldColours
  var ROSE_NOTE = c3(.90, .63, .58), ROSE_BLUSH = c3(.98, .82, .78), ROSE_CREAM = c3(1, .96, .88), MARK_RED = c3(.90, .16, .20);
  var MONEY = {
    classic: { fill: BILL, w: 22, h: 12 },
    mint: { fill: mix(BILL, WHITE, .45), w: 22, h: 12 },
    hundreds: { fill: mix(BILL, BLACK, .32), w: 26, h: 13 },
    world: { fill: null, w: 22, h: 12 },
    marked: { fill: mix(BILL, c3(.93, .90, .74), .55), w: 24, h: 13 },
    roseGold: { fill: ROSE_NOTE, w: 24, h: 13 }
  };
  var MONEY_NAMES = { classic: 'banknotes', mint: 'fresh banknotes', hundreds: 'big banknotes', world: 'banknotes of many colours',
                      marked: 'marked banknotes', roseGold: 'rose gold banknotes' };

  // ---- Mouse's coats, bow ties and hats (MouseCoat.coat, BowColor.color, MouseHatStyle) ----------------------------
  var CAT_WHITE = c3(1, .99, .97), PAWS = c3(.87, .85, .83);
  function coat(fur, stripe, orange, cream, eye, nose) { return { fur: fur, stripe: stripe, orange: orange, cream: cream, eye: eye, nose: nose }; }
  var COATS = {
    torbie: coat(c3(.68, .59, .53), c3(.45, .38, .34), c3(.98, .71, .43), c3(1, .99, .97), c3(.74, .82, .36), c3(.98, .50, .60)),
    tuxedo: coat(c3(.24, .24, .29), c3(.24, .24, .29), c3(.24, .24, .29), CAT_WHITE, c3(.80, .86, .36), c3(.98, .56, .66)),
    orange: coat(c3(.97, .69, .40), c3(.82, .48, .22), c3(1, .80, .55), CAT_WHITE, c3(.93, .72, .28), c3(.98, .56, .60)),
    grey: coat(c3(.62, .66, .72), c3(.46, .50, .58), c3(.62, .66, .72), CAT_WHITE, c3(.94, .78, .32), c3(.86, .56, .62)),
    calico: coat(c3(.97, .94, .90), c3(.30, .26, .26), c3(.96, .62, .30), CAT_WHITE, c3(.74, .82, .36), c3(.98, .56, .66)),
    white: coat(c3(.98, .97, .95), c3(.98, .97, .95), c3(.98, .97, .95), c3(1, 1, 1), c3(.48, .76, .98), c3(.98, .62, .70)),
    black: coat(c3(.25, .25, .30), c3(.25, .25, .30), c3(.25, .25, .30), c3(.25, .25, .30), c3(.98, .82, .28), c3(.42, .36, .42)),
    mackerel: coat(c3(.80, .83, .86), c3(.27, .30, .36), c3(.62, .66, .72), CAT_WHITE, c3(.42, .80, .62), c3(.86, .50, .52)),
    lilac: coat(c3(.84, .77, .84), c3(.66, .56, .70), c3(.93, .84, .90), c3(1, .98, .99), c3(.80, .78, .36), c3(.90, .62, .74))
  };
  var COAT_NAMES = { torbie: 'torbie', tuxedo: 'tuxedo', orange: 'orange tabby', grey: 'grey', calico: 'calico', white: 'white',
                     black: 'black', mackerel: 'mackerel tabby', lilac: 'lilac' };
  var BOWS = { red: c3(.93, .30, .36), blue: c3(.26, .52, .96), gold: c3(.96, .76, .24), green: c3(.24, .70, .46),
               pink: c3(.98, .56, .76), black: c3(.16, .16, .20) };
  var HAT_NAMES = { top: 'top hat', santa: 'Santa hat', beanie: 'beanie', straw: 'straw sun hat', bucket: 'bucket hat',
                    captain: "captain's cap", crown: 'flower crown', flatCap: 'flat cap', eyeshade: 'green eyeshade',
                    souwester: "sou'wester", felt: 'feathered felt hat', earmuffs: 'earmuffs', party: 'party hat' };
  var GIRTH = [0, .3, .6, .95, 1.35];                // MouseSize.girth(size:): MouseTuning.girthAt

  // The picture: what card.js hands over (already checked against the tables above), or today's default.
  var DEFAULT = { picture: 'both', skin: 'classic', style: 'cartoon', plate: '', money: 'classic', coat: 'torbie', bow: null, hat: null, size: 0 };
  var P = DEFAULT;
  var W_ = SKINS.classic;                            // the machine's look in use

  // ---- path helpers ---------------------------------------------------------------------------------------------
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
  }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 6.283185307); }
  function fillC(c, col, a) { c.fillStyle = css(col, a); c.fill(); }
  function strokeC(c, col, a, w) { c.strokeStyle = css(col, a); c.lineWidth = w; c.stroke(); }
  function star(c, d) {                              // Painter.star
    var k = d * .22;
    c.beginPath(); c.moveTo(0, -d); c.lineTo(k, -k); c.lineTo(d, 0); c.lineTo(k, k); c.lineTo(0, d);
    c.lineTo(-k, k); c.lineTo(-d, 0); c.lineTo(-k, -k); c.closePath();
  }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  // ---- the machine ----------------------------------------------------------------------------------------------
  // `m` is the ordinary canvas, `l` the machine's lift layer (null when there is no HDR). A "lit" part is drawn into
  // both with the same shape; `l` gets it in its plain colour, and the shader lifts it.
  var DEG = Math.PI / 180;

  function drawMachine(m, l, t, live) {
    var s = SIZE;
    // The glass and line machines (Nov 15): a card whose washer is Classic with `washer_style` glass or line is that machine,
    // as the app reads it (ProfilePictureView.drawnStyle: a skin is always the cartoon machine). Nothing of them is lifted.
    if (P.skin === 'classic' && P.style === 'glass') return glassMachine(m, s, t, live);
    if (P.skin === 'classic' && P.style === 'line') return lineMachine(m, s, t, live);
    // Ground shadow (drawGroundShadow)
    m.save(); m.translate(s * .46, s * .965); m.scale(1, .12);
    var g = m.createRadialGradient(0, 0, 0, 0, 0, s * .46);
    g.addColorStop(0, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = g; circ(m, 0, 0, s * .46); m.fill(); m.restore();

    // Rock + squash about the feet (draw)
    var ph = 2 * Math.PI * 1.6 * t;
    var rock = live ? 2.4 * Math.sin(ph) + .5 * Math.sin(2 * Math.PI * 3.9 * t) : 0;
    var squash = live ? .02 * Math.abs(Math.sin(ph)) : 0;
    var drumAngle = live ? 2 * Math.PI * 1.1 * t : .35;
    // The washer takes money in rather than throwing it out, so its open door sways a little on its hinge.
    var sway = live ? .045 * Math.sin(t * 1.7) + .02 * Math.sin(t * 4.3) : 0;
    var cs = l ? [m, l] : [m];
    cs.forEach(function (c) {
      c.save(); c.translate(s * .46, s * .95); c.rotate(rock * DEG); c.scale(1 + squash, 1 - squash); c.translate(-s * .46, -s * .95);
    });
    feet(m, s); body(m, s, t); panel(m, l, s, t, live); plate(m, s); porthole(m, s, t, drumAngle, live); comet(m, s, t);
    door(m, s, sway); crown(m, s, t, live);
    cs.forEach(function (c) { c.restore(); });

    // Twinkles round the top of the machine (draw: twinkles)
    if (live) {
      [[.20, .30, 0], [.80, .14, 2.4], [.60, .05, 4.4]].forEach(function (tw) {
        var glow = Math.pow(Math.max(0, Math.sin(t * 3.2 + tw[2])), 3);
        if (glow > .02) {
          m.save(); m.translate(s * tw[0], s * tw[1]); m.rotate(t * .8 + tw[2]); m.scale(glow, glow);
          star(m, s * .026); fillC(m, SPARKLE, .9); m.restore();
        }
      });
    }
  }

  function feet(m, s) {
    [.16, .66].forEach(function (x) { rr(m, s * x, s * .92, s * .10, s * .065, s * .02); fillC(m, W_.trim || W_.panel); });
  }

  function body(m, s, t) {
    var x = s * .08, y = s * .18, w = s * .76, h = s * .77;
    var gr = m.createLinearGradient(x, y, x + w, y + h);
    if (W_.flowing) {                                // The Perpetual: four colours a quarter-turn apart, drifting round the wheel
      for (var i = 0; i < 4; i++) gr.addColorStop(i / 3, css(hsb(.62 + t * .11 + i * .13, .62, .96)));
    } else { gr.addColorStop(0, css(W_.cream)); gr.addColorStop(1, css(W_.creamShade)); }
    rr(m, x, y, w, h, s * .09); m.fillStyle = gr; m.fill();
    if (W_.flowing || W_.sheen || W_.stripe) {
      m.save(); rr(m, x, y, w, h, s * .09); m.clip();
      if (W_.flowing) {
        [[0, .55], [2.4, -.38]].forEach(function (p) {
          var cx = x + w / 2 + w * .42 * Math.sin(t * p[1] + p[0]), cy = y + h / 2 + h * .38 * Math.cos(t * p[1] * .8 + p[0] * 1.7), r = s * .34;
          var rg = m.createRadialGradient(cx, cy, 0, cx, cy, r);
          rg.addColorStop(0, 'rgba(255,255,255,.34)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
          m.fillStyle = rg; circ(m, cx, cy, r); m.fill();
        });
      }
      if (W_.sheen) {
        var pg = m.createLinearGradient(x, y + h, x + w, y);
        pg.addColorStop(0, css(c3(1, .78, .88), .38)); pg.addColorStop(.5, css(c3(.72, .90, 1), .30)); pg.addColorStop(1, css(c3(.80, 1, .88), .30));
        m.fillStyle = pg; m.fillRect(x, y, w, h);
        var k = Math.min(1, ((t / 4.2) % 1) / .45), bx = x - s * .30 + (w + s * .60) * k;
        m.beginPath(); m.moveTo(bx, y); m.lineTo(bx + s * .12, y); m.lineTo(bx - s * .10, y + h); m.lineTo(bx - s * .22, y + h); m.closePath();
        fillC(m, WHITE, .55);
      }
      if (W_.stripe) {
        m.fillStyle = css(W_.stripe); m.fillRect(s * .118, y, s * .058, h); m.fillRect(s * .190, y, s * .018, h);
      }
      m.restore();
    }
    m.beginPath(); m.ellipse(s * .20 + s * .26, s * .80 + s * .05, s * .26, s * .05, 0, 0, 6.2832); fillC(m, W_.ink, .07);   // soft shadow under the porthole
    var i2 = s * .012;
    rr(m, x + i2, y + i2, w - 2 * i2, h - 2 * i2, s * .08); strokeC(m, WHITE, W_.rim, s * .008);                          // rim highlight
    if (W_.trim) { rr(m, x, y, w, h, s * .09); strokeC(m, W_.ink, .55, s * .030); strokeC(m, W_.trim, 1, s * .020); }  // metal trim
    else { rr(m, x, y, w, h, s * .09); strokeC(m, W_.ink, .40, s * .012); }                                            // chunky outline
  }

  // ---- the glass machine (Theme/Washer/WasherGlassView.swift, its Chassis and drum, on a light page) ----------------
  function glassMachine(m, s, t, live) {
    var cx = s * .5, cy = s * .585, x = s * .09, y = s * .05, w = s * .82, h = s * .90, r = s * .16;
    m.save(); m.filter = 'blur(' + (s * .05) + 'px)'; rr(m, x, y + s * .035, w, h, r); fillC(m, TINT, .18); m.restore();   // the tinted halo
    [.29, .71].forEach(function (fx) { rr(m, s * fx - s * .05, s * .935, s * .10, s * .04, s * .02); fillC(m, c3(.80, .86, .90)); });
    var g = m.createLinearGradient(0, y, 0, y + h);                       // frosted body: white over a cool tint
    g.addColorStop(0, css(c3(.97, .99, 1))); g.addColorStop(1, css(c3(.80, .88, .94)));
    rr(m, x, y, w, h, r); m.fillStyle = g; m.fill();
    m.save(); rr(m, x, y, w, h, r); m.clip();                              // the diagonal sheen
    var sh = m.createLinearGradient(x, y, x + w, y + h); sh.addColorStop(0, 'rgba(255,255,255,.55)'); sh.addColorStop(.45, 'rgba(255,255,255,0)');
    m.fillStyle = sh; m.fillRect(x, y, w, h); m.restore();
    rr(m, x, y, w, h, r); strokeC(m, c3(.55, .66, .76), .55, s * .010);
    rr(m, x + s * .008, y + s * .008, w - s * .016, h - s * .016, r * .94); strokeC(m, WHITE, .9, s * .010);
    for (var i = 0; i < 3; i++) {                                         // three glass pills, the first lit
      rr(m, s * (.235 + .11 * i) - s * .0425, s * .165 - s * .021, s * .085, s * .042, s * .021);
      fillC(m, i === 0 ? TINT : c3(.10, .14, .20), i === 0 ? .8 : .08); strokeC(m, WHITE, .9, s * .004);
    }
    circ(m, s * .76, s * .165, s * .045); fillC(m, c3(.96, .98, 1)); strokeC(m, c3(.60, .70, .80), .6, s * .004);   // the knob
    rr(m, s * .754, s * .125, s * .012, s * .03, s * .006); fillC(m, TINT);
    circ(m, cx, cy, s * .265); var rg = m.createRadialGradient(cx, cy, s * .20, cx, cy, s * .265);
    rg.addColorStop(0, css(c3(.86, .92, .97))); rg.addColorStop(1, css(WHITE)); m.fillStyle = rg; m.fill();
    strokeC(m, c3(.55, .66, .76), .45, s * .006);
    circ(m, cx, cy, s * .215); var lg = m.createRadialGradient(cx - s * .02, cy - s * .03, 0, cx, cy, s * .22);   // the dark lens
    lg.addColorStop(0, css(c3(.10, .16, .30))); lg.addColorStop(1, css(c3(.02, .04, .10))); m.fillStyle = lg; m.fill();
    m.save(); m.shadowColor = css(TINT, .9); m.shadowBlur = s * .05; circ(m, cx, cy, s * .15); strokeC(m, TINT, .85, s * .03); m.restore();
    var a0 = live ? 2 * Math.PI * .7 * t : .35, dr = s * .15;              // the drum: paddles and bright arcs, turning
    m.save(); m.translate(cx, cy); m.rotate(a0); m.lineCap = 'round';
    for (var k = 0; k < 3; k++) {
      var a = k * 2 * Math.PI / 3;
      m.beginPath(); m.moveTo(Math.cos(a) * dr * .30, Math.sin(a) * dr * .30); m.lineTo(Math.cos(a) * dr * .80, Math.sin(a) * dr * .80); strokeC(m, WHITE, .6, s * .018);
      m.beginPath(); m.arc(0, 0, dr, a, a + 50 * DEG); strokeC(m, WHITE, .75, s * .016);
    }
    m.restore();
    m.beginPath(); m.ellipse(s * .815, cy, s * .06, s * .25, 0, 0, 6.2832);  // the door, open on its right hinge, edge-on
    var dg = m.createLinearGradient(s * .755, 0, s * .875, 0); dg.addColorStop(0, css(WHITE, .95)); dg.addColorStop(1, css(c3(.80, .88, .94), .9));
    m.fillStyle = dg; m.fill(); strokeC(m, c3(.55, .66, .76), .6, s * .006);
    m.beginPath(); m.ellipse(s * .815, cy, s * .042, s * .23, 0, 0, 6.2832); fillC(m, TINT, .22);
    rr(m, s * .865, cy - s * .06, s * .022, s * .12, s * .011); fillC(m, c3(.86, .92, .97)); strokeC(m, c3(.55, .66, .76), .5, s * .004);
  }

  // ---- the line machine (Theme/Washer/WasherLineView.swift): drawn in one go, never coloured in ----------------------
  function lineMachine(m, s, t, live) {
    var lw = Math.min(2.5, Math.max(2, s * .0125)), ink = c3(.14, .52, .40);
    m.save(); m.lineCap = 'round'; m.lineJoin = 'round';
    rr(m, s * .10, s * .08, s * .80, s * .84, s * .085); fillC(m, c3(.99, .98, .94), .9); strokeC(m, ink, 1, lw);   // a sheet to be drawn on
    m.beginPath(); m.moveTo(s * .10, s * .255); m.lineTo(s * .90, s * .255); strokeC(m, ink, 1, lw);
    for (var i = 0; i < 3; i++) { circ(m, (.20 + .075 * i) * s, .1675 * s, .019 * s); strokeC(m, ink, 1, lw); }
    var px = s * .53, py = s * .60, R = s * .245, sway = live ? .045 * Math.sin(t * 1.7) + .02 * Math.sin(t * 4.3) : 0, sw = (.30 + sway) * R;
    m.beginPath(); m.ellipse(px - R - sw, py, Math.max(.1, sw), R, 0, 0, 6.2832); strokeC(m, ink, 1, lw);   // the door's rim
    circ(m, px, py, R - lw / 2); fillC(m, ink, .10);
    circ(m, px, py, R); strokeC(m, ink, 1, lw);
    var dr = .127 * s, period = 2 * Math.PI * dr / 8;
    m.save(); m.translate(px, py); m.rotate(live ? (t * 2.1) % (2 * Math.PI) : .35); m.setLineDash([period * .58, period * .42]);
    circ(m, 0, 0, dr); strokeC(m, ink, 1, lw); m.restore();
    m.restore();
  }

  // ---- the mounted fish, alone (`picture` "fish": ProfilePictureView with the trophy as the subject) ------------------
  // The app paints each species; this page draws one plain fish on the plaque (the species is a key the page has no table
  // for, so it only says that there is a fish).
  function drawPlaque(m) {
    var w = LH * .86 * 1.05, h = LH * .67, x = LW / 2 - w / 2, y = LH / 2 - LH * .02 - h / 2, r = h * .12;
    m.save();
    m.shadowColor = 'rgba(0,0,0,.22)'; m.shadowBlur = 10; m.shadowOffsetY = 4;
    var g = m.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, css(c3(.72, .48, .27))); g.addColorStop(1, css(c3(.55, .34, .18)));
    rr(m, x, y, w, h, r); m.fillStyle = g; m.fill(); m.restore();
    rr(m, x, y, w, h, r); strokeC(m, CAT_INK, 1, 3);
    rr(m, x + 8, y + 8, w - 16, h - 16, r * .7); strokeC(m, c3(.42, .25, .12), .6, 2);
    for (var k = 0; k < 4; k++) { m.beginPath(); m.moveTo(x + 14, y + h * (.25 + k * .17)); m.bezierCurveTo(x + w * .35, y + h * (.22 + k * .17), x + w * .65, y + h * (.30 + k * .17), x + w - 14, y + h * (.26 + k * .17)); strokeC(m, c3(.45, .28, .14), .35, 1.2); }
    var fx = LW / 2, fy = y + h * .44, fw = w * .62, fh = h * .30;            // the fish: body, tail, fins, eye
    m.beginPath(); m.moveTo(fx + fw * .30, fy); m.lineTo(fx + fw * .52, fy - fh * .55); m.lineTo(fx + fw * .48, fy); m.lineTo(fx + fw * .52, fy + fh * .55); m.closePath();
    fillC(m, c3(.42, .62, .36)); strokeC(m, CAT_INK, 1, 2.4);
    m.beginPath(); m.moveTo(fx - fw * .08, fy - fh * .42); m.quadraticCurveTo(fx + fw * .05, fy - fh * .85, fx + fw * .20, fy - fh * .38); m.closePath();
    fillC(m, c3(.36, .54, .30)); strokeC(m, CAT_INK, 1, 2.2);
    m.beginPath(); m.ellipse(fx - fw * .06, fy, fw * .40, fh * .50, 0, 0, 6.2832);
    var bg = m.createLinearGradient(0, fy - fh / 2, 0, fy + fh / 2); bg.addColorStop(0, css(c3(.46, .66, .40))); bg.addColorStop(1, css(c3(.88, .90, .72)));
    m.fillStyle = bg; m.fill(); strokeC(m, CAT_INK, 1, 2.6);
    circ(m, fx - fw * .32, fy - fh * .08, fh * .09); fillC(m, WHITE); strokeC(m, CAT_INK, 1, 1.6);
    circ(m, fx - fw * .32, fy - fh * .08, fh * .045); fillC(m, CAT_INK);
    var pw = w * .30, ph = h * .13, pxx = LW / 2 - pw / 2, pyy = y + h * .80 - ph / 2;   // the brass plate
    var pg = m.createLinearGradient(pxx, pyy, pxx + pw, pyy + ph); pg.addColorStop(0, css(c3(.98, .86, .52))); pg.addColorStop(1, css(c3(.78, .56, .20)));
    rr(m, pxx, pyy, pw, ph, ph * .3); m.fillStyle = pg; m.fill(); strokeC(m, CAT_INK, .8, 1.6);
  }

  // The founders' brass plate (and The Plus One's rose-gold one), under the panel on the left (drawPlate).
  function plate(m, s) {
    if (!W_.plate) return;
    var x = s * .112, y = s * .345, w = s * .205, h = s * .078;
    var g = m.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, css(W_.plateMetal[0])); g.addColorStop(1, css(W_.plateMetal[1]));
    rr(m, x, y, w, h, s * .014); m.fillStyle = g; m.fill(); strokeC(m, W_.ink, .7, s * .007);
    [x + s * .014, x + w - s * .014].forEach(function (px) { circ(m, px, y + h / 2, s * .005); fillC(m, W_.ink, .6); });
    var words = 'No. ' + (P.plate || '—');
    m.save(); m.font = '800 ' + (s * .050) + 'px ui-serif, "New York", Georgia, serif';
    var tw = m.measureText(words).width, fit = Math.min(1, (w - s * .05) / Math.max(tw, 1));
    m.translate(x + w / 2, y + h / 2); m.scale(fit, fit);
    m.fillStyle = css(W_.plateInk); m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText(words, 0, 0);
    m.restore();
  }

  // The Perpetual's light, forever going round the porthole with its tail behind it (drawComet).
  function comet(m, s, t) {
    if (!W_.flowing) return;
    var cx = s * .46, cy = s * .63, r = s * (.245 - .025), head = t * 2.3 + .9;
    for (var i = 0; i < 14; i++) {
      var k = i / 13, a = head - k * 1.5;
      circ(m, cx + r * Math.cos(a), cy + r * Math.sin(a), s * .019 * (1 - .7 * k)); fillC(m, hsb(.52 + k * .3, .55 * k, 1), 1 - k);
    }
  }

  // The Untouchable's crown, a little askew on top of the machine (drawCrown).
  function crown(m, s, t, live) {
    if (!W_.crown) return;
    m.save(); m.translate(s * .46, s * .145); m.rotate(-6 * DEG);
    var w = s * .26, h = s * .13;
    m.beginPath(); m.moveTo(-w / 2, h / 2); m.lineTo(-w / 2 - w * .04, -h * .35); m.lineTo(-w * .24, h * .05); m.lineTo(0, -h * .62);
    m.lineTo(w * .24, h * .05); m.lineTo(w / 2 + w * .04, -h * .35); m.lineTo(w / 2, h / 2); m.closePath();
    var g = m.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, css(c3(1, .92, .50))); g.addColorStop(1, css(GOLD));
    m.fillStyle = g; m.fill(); m.lineJoin = 'round'; strokeC(m, W_.ink, 1, s * .012); m.lineJoin = 'miter';
    rr(m, -w / 2, h * .20, w, h * .30, h * .06); fillC(m, GOLD_DARK); strokeC(m, W_.ink, 1, s * .010);
    [[-w / 2 - w * .04, -h * .35, c3(.98, .45, .52)], [0, -h * .62, c3(.55, .80, 1)], [w / 2 + w * .04, -h * .35, c3(.62, .90, .70)]].forEach(function (j, i) {
      circ(m, j[0], j[1], w * .06); fillC(m, j[2]); strokeC(m, W_.ink, 1, s * .008);
      if (live) { var gl = Math.pow(Math.max(0, Math.sin(t * 2.4 + i * 2.1)), 6); circ(m, j[0], j[1], w * .11 * gl); fillC(m, WHITE, .85 * gl); }
    });
    m.restore();
  }

  // The control panel (drawPanel): two knobs, a little display, three lights that chase.
  function panel(m, l, s, t, live) {
    var x = s * .13, y = s * .225, w = s * .66, h = s * .105, cy = y + h / 2;
    rr(m, x, y, w, h, s * .03); fillC(m, W_.panel); strokeC(m, W_.ink, .45, s * .008);
    rr(m, x + s * .02, y + s * .012, w - s * .04, s * .012, s * .006); fillC(m, WHITE, .12);

    // Two knobs; the programme knob drifts while the cycle runs. LIT: each dial's pointer.
    var ka = [-35, 40 + (live ? 18 * Math.sin(2 * Math.PI * t / 6) : 0)];
    [.215, .315].forEach(function (kx, i) {
      var cx = s * kx, kr = s * .034;
      circ(m, cx, cy + s * .005, kr); fillC(m, W_.ink, .5);
      circ(m, cx, cy, kr); fillC(m, W_.panelLight); strokeC(m, W_.ink, .5, s * .005);
      circ(m, cx, cy, kr * .72); fillC(m, W_.ring);
      lit(m, l, function (c) {
        c.save(); c.translate(cx, cy); c.rotate(ka[i] * DEG);
        rr(c, -kr * .10, -kr * .78, kr * .20, kr * .55, kr * .10); fillC(c, TINT); c.restore();
      });
    });

    // Display with two tint digits that tick with the lights. LIT: the bars.
    var dx = s * .40, dy = cy - s * .022, dw = s * .13, dh = s * .044;
    rr(m, dx, dy, dw, dh, s * .008); fillC(m, W_.ink);
    rr(m, dx, dy, dw, dh, s * .008); strokeC(m, TINT, .5, s * .004);
    var tick = live ? (Math.sin(2 * Math.PI * t / 1.5) > 0 ? 1 : .55) : 1;
    for (var j = 0; j < 2; j++) {
      (function (j) {
        lit(m, l, function (c) { rr(c, dx + s * .018 + j * s * .05, dy + dh / 2 - s * .011, s * .03, s * .022, s * .004); fillC(c, TINT, .85 * tick); });
      })(j);
    }

    // Three lights chasing in sequence. LIT: each light's core and its highlight dot, as bright as it is lit.
    var cols = [TINT, AMBER, W_.sky];
    for (var i = 0; i < 3; i++) {
      var lx = s * (.615 + .065 * i);
      var glow = live ? Math.pow(Math.max(0, Math.sin(2 * Math.PI * t / 1.5 - i * 2 * Math.PI / 3)), 3) : (i === 0 ? 1 : 0);
      circ(m, lx, cy, s * .038); fillC(m, cols[i], .45 * glow);
      circ(m, lx, cy, s * .018); fillC(m, cols[i], .30 + .70 * glow);
      circ(m, lx, cy, s * .018); strokeC(m, W_.ink, .5, s * .004);
      circ(m, lx - s * .006, cy - s * .006, s * .005); fillC(m, WHITE, .4 + .6 * glow);
      if (l && glow > .02) {
        circ(l, lx, cy, s * .018); fillC(l, cols[i], glow);
        circ(l, lx - s * .006, cy - s * .006, s * .005); fillC(l, WHITE, glow);
      }
    }
  }

  // Draws `fn` onto the ordinary canvas and, with HDR, the same shape again onto the lift layer.
  function lit(m, l, fn) { fn(m); if (l) fn(l); }

  // The porthole with the drum and the sloshing water (drawPorthole).
  function porthole(m, s, t, drumAngle, live) {
    var cx = s * .46, cy = s * .63, R = s * .245, w = s * .05;
    circ(m, cx, cy, R); fillC(m, W_.ring);
    m.beginPath(); m.arc(cx, cy, R - w / 2, -10 * DEG, 120 * DEG); m.lineCap = 'round'; strokeC(m, W_.ringShade, 1, w * .55);
    m.beginPath(); m.arc(cx, cy, R - w / 2, 190 * DEG, 260 * DEG); strokeC(m, WHITE, .75, w * .30); m.lineCap = 'butt';
    circ(m, cx, cy, R); strokeC(m, W_.ink, .35, s * .012);

    var rIn = R - w;
    circ(m, cx, cy, rIn); fillC(m, W_.ink);
    var wob = live ? s * .006 : 0;
    var dx = cx + wob * Math.cos(drumAngle), dy = cy + wob * Math.sin(drumAngle), r = rIn * .84;
    circ(m, dx, dy, r); fillC(m, W_.steel);

    // Water, clipped to the drum
    m.save(); circ(m, dx, dy, r); m.clip();
    var tilt = live ? 7 * Math.sin(2 * Math.PI * .9 * t + .6) : 0;
    m.translate(dx, dy); m.rotate(tilt * DEG); m.translate(-dx, -dy);
    var level = dy + r * .10, amp = r * .07, phase = live ? t * 5 : 0, n = 12, i;
    m.beginPath(); m.moveTo(dx - r, level + amp * Math.sin(phase));
    for (i = 1; i <= n; i++) m.lineTo(dx - r + 2 * r * i / n, level + amp * Math.sin(phase + i * .9));
    m.lineTo(dx + r, dy + r * 1.2); m.lineTo(dx - r, dy + r * 1.2); m.closePath(); fillC(m, TINT, .72);
    [-.55, .05, .60].forEach(function (fx, k) {      // foam riding the surface
      var frac = (fx + 1) / 2 * n, by = level + amp * Math.sin(phase + frac * .9) - r * .03;
      circ(m, dx + fx * r, by, r * [.045, .03, .04][k]); fillC(m, WHITE, .75);
    });
    m.restore();

    // Three fins and the hub, turning with the drum
    for (var k = 0; k < 3; k++) {
      m.save(); m.translate(dx, dy); m.rotate(drumAngle + k * 2 * Math.PI / 3);
      rr(m, r * .42, -r * .075, r * .52, r * .15, r * .07); fillC(m, W_.steelLight); strokeC(m, W_.ink, .3, s * .004); m.restore();
    }
    circ(m, dx, dy, r * .13); fillC(m, W_.ink, .6);
    circ(m, dx, dy, r); strokeC(m, W_.ink, .5, s * .01);
  }

  // The door, swung open to the right: a foreshortened ellipse hinged on the ring (drawDoor).
  function door(m, s, sway) {
    var cx = s * .46, cy = s * .63, R = s * .245, w = s * .05, k = .30 + sway;
    var hx = cx + R, ox = hx, oy = cy - R, ow = 2 * R * k, oh = 2 * R;
    function ell(x, y, ww, hh) { m.beginPath(); m.ellipse(x + ww / 2, y + hh / 2, Math.max(.1, ww / 2), hh / 2, 0, 0, 6.2832); }
    ell(ox - s * .014, oy, ow, oh); fillC(m, W_.ringShade);
    ell(ox, oy, ow, oh); fillC(m, W_.ring); strokeC(m, W_.ink, .35, s * .01);
    var ix = ox + w * k, iy = oy + w, iw = ow - 2 * w * k, ih = oh - 2 * w;
    ell(ix, iy, iw, ih); fillC(m, W_.sky, .45);
    ell(ix, iy, iw, ih); fillC(m, TINT, .20);
    ell(ix, iy, iw, ih); strokeC(m, W_.ringShade, 1, s * .006);
    ell(ix + iw / 2 - iw * .22, iy + ih * .10, iw * .30, ih * .32); fillC(m, WHITE, .6);
    [-.42, .42].forEach(function (d) { rr(m, hx - s * .012, cy + R * d - s * .02, s * .024, s * .04, s * .006); fillC(m, W_.trim || W_.panel); });
  }


  // ---- Mouse, the laundry cat (CatPainter in Ledger/Views/Cat/CatArt.swift) ---------------------------------------
  // Sitting, front on (`front` with the .sit pose, the resting unimpressed face), in the coat, bow tie, hat and size the
  // person chose. Placed as the app's profile picture does it (Views/ProfilePicture.swift): with the washer, size 0.355
  // of the picture's height with the washer at 0.66 of it, feet at the washer's bottom LEFT corner (home = washer.minX +
  // 0.0165 h, washer.maxY + 0.033 h), so the door on the right stays clear; alone, 0.672 of the height, in the middle.
  // A round Mouse is drawn smaller by `CatPainter.fit` (1 - 0.21 girth) so the hat stays in the frame.
  // Drawn in ordinary colours only: nothing of Mouse is ever lifted, and ?hdr=debug never outlines any of it.
  // Everything below is in the cat's own unit (u = 1), exactly as CatPainter writes it with P(x, y) * u.
  var PINK = c3(1, .56, .72), BLUSH = c3(1, .52, .60), STICKER_GOLD = c3(1, .80, .28);
  var CAT_INK = c3(.15, .16, .21);                  // StickerPainter.ink
  var H_PIC = SIZE / .66;                            // the "Both" picture's height, from the washer's size
  var LW_CAT = .034;                                 // CatPainter.lw
  var CO = COATS.torbie;                             // the coat being drawn

  function oval(c, x, y, w, h) { c.beginPath(); c.ellipse(x, y, Math.max(1e-4, w / 2), Math.max(1e-4, h / 2), 0, 0, 6.2832); }
  function poly(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
  function seg(c, ax, ay, bx, by, col, a, w) { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineCap = 'round'; strokeC(c, col, a, w); c.lineCap = 'butt'; }
  // CatPainter.union: every outline first, then every fill, so the shapes share one edge.
  function union(c, parts, w) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    parts.forEach(function (p) { p[0](c); strokeC(c, CAT_INK, 1, w || LW_CAT * 2); });
    parts.forEach(function (p) { p[0](c); fillC(c, p[1], p[2]); });
    c.lineJoin = 'miter'; c.lineCap = 'butt';
  }
  function ovalP(x, y, w, h) { return function (c) { oval(c, x, y, w, h); }; }
  function path(fn) { return function (c) { c.beginPath(); fn(c); }; }
  function rrP(x, y, w, h, r) { return function (c) { rr(c, x, y, w, h, r); }; }
  function bez(t, a, b, c, d) { var k = 1 - t; return k * k * k * a + 3 * k * k * t * b + 3 * k * t * t * c + t * t * t * d; }
  function dashed(c, d, fn) { c.save(); c.setLineDash(d); fn(); c.restore(); }

  // Mouse's head (CatPainter.head, the open-eyed or blinking face, frown, and the hat). `look` shifts the face a little to one side.
  // `face` is the sneeze's pose (null everywhere else): the lid's height, eyes squeezed shut, the mouth open.
  function catHead(c, blink, look, face) {
    var hh = .235;
    var parts = [], inner = [];
    [-1, 1].forEach(function (sx) {
      var b1 = [sx * .07, -hh * .90], b2 = [sx * .275, -hh * .30], tip = [sx * .265, -hh * 1.62];
      parts.push([function (c) {
        c.beginPath(); c.moveTo(b1[0], b1[1]); c.quadraticCurveTo(sx * .13, -hh * 1.45, tip[0], tip[1]);
        c.quadraticCurveTo(sx * .31, -hh * .95, b2[0], b2[1]); c.closePath();
      }, CO.fur]);
      var mx = (b1[0] + b2[0] + tip[0]) / 3, my = (b1[1] + b2[1] + tip[1]) / 3 + .02;
      function pull(p) { return [mx + (p[0] - mx) * .52, my + (p[1] - my) * .52]; }
      inner.push([pull(b1), pull(tip), pull(b2)]);
    });
    [-1, 1].forEach(function (sx) {                  // long fur: a tuft at each cheek
      parts.push([function (c) { poly(c, [[sx * .24, 0], [sx * .350, .075], [sx * .275, .095], [sx * .330, .155], [sx * .19, .185]]); }, CO.fur]);
    });
    parts.push([ovalP(0, 0, .59, .47), CO.fur]);
    union(c, parts);
    inner.forEach(function (p) { poly(c, p); fillC(c, PINK); c.lineJoin = 'round'; strokeC(c, PINK, 1, .02); c.lineJoin = 'miter'; });
    oval(c, 0, 0, .59, .47); fillC(c, CO.fur);       // tidies the ears' inner edge where they meet the head
    // The markings: orange on the forehead and beside the eyes, tabby over the brow, the white blaze up between the eyes.
    c.save(); oval(c, 0, 0, .59, .47); c.clip();
    oval(c, look * .5, -.118, .30, .19); fillC(c, CO.orange);
    [-1, 1].forEach(function (sx) {
      oval(c, sx * .225 + look * .6, .045, .14, .12); fillC(c, CO.orange);
      seg(c, sx * .165 + look * .5, -hh + .015, sx * .150 + look * .5, -hh + .085, CO.stripe, 1, .030);
      seg(c, sx * .235 + look * .5, -.105, sx * .205 + look * .5, -.060, CO.stripe, 1, .028);
    });
    oval(c, look, .150, .42, .27); fillC(c, CO.cream);
    c.beginPath(); c.moveTo(look - .135, .085); c.quadraticCurveTo(look - .030, -.010, look, -.150);
    c.quadraticCurveTo(look + .030, -.010, look + .135, .085); c.closePath(); fillC(c, CO.cream);
    c.restore();
    [-1, 1].forEach(function (sx) { oval(c, sx * .165 + look * .6, .118, .070, .040); fillC(c, BLUSH, .45); });
    [-1, 1].forEach(function (sx) {                  // whiskers: long and white, with a dark edge
      [[-.030, .42], [.045, .41]].forEach(function (w) {
        seg(c, sx * .21 + look * .4, .105 + w[0] * .3, sx * w[1] + look * .4, .085 + w[0], CAT_INK, .38, .020);
        seg(c, sx * .21 + look * .4, .105 + w[0] * .3, sx * w[1] + look * .4, .085 + w[0], WHITE, 1, .010);
      });
    });
    // Eyes: the unimpressed stare (round eyes, big pupils, a level lid), or the blink.
    var er = .050;
    [-1, 1].forEach(function (sx) {
      var cx = sx * .125 + look, cy = 0;
      if (face && face.shut) {                       // the sneeze: squeezed shut, > <
        c.beginPath(); c.moveTo(cx + sx * er * 1.05, cy - er * .95); c.lineTo(cx - sx * er * .85, cy); c.lineTo(cx + sx * er * 1.05, cy + er * .95);
        c.lineCap = 'round'; c.lineJoin = 'round'; strokeC(c, CAT_INK, 1, .030); c.lineCap = 'butt'; c.lineJoin = 'miter';
        return;
      }
      if (blink) {
        c.beginPath(); c.moveTo(cx - er * 1.1, cy - er * .2); c.quadraticCurveTo(cx, cy + er * 1.3, cx + er * 1.1, cy - er * .2);
        c.lineCap = 'round'; c.lineJoin = 'round'; strokeC(c, CAT_INK, 1, .028); c.lineCap = 'butt'; c.lineJoin = 'miter';
        return;
      }
      var r = er * 1.42, lid = face ? face.lid : .60;
      c.save(); c.beginPath(); c.rect(cx - r * 1.3, cy - r * lid, r * 2.6, r * 2); c.clip();
      circ(c, cx, cy, r); fillC(c, CO.eye);
      oval(c, cx, cy + r * .08, r * .92, r * 1.04); fillC(c, CAT_INK);
      oval(c, cx - r * .40 + r * .17, cy - r * .36 + r * .17, r * .34, r * .34); fillC(c, WHITE);
      circ(c, cx, cy, r); strokeC(c, CAT_INK, 1, .030);
      c.restore();
      seg(c, cx - r * 1.05, cy - r * lid, cx + r * 1.05, cy - r * lid, CAT_INK, 1, .024);
    });
    // Nose and the little frown.
    var ny = .062;
    c.beginPath(); c.moveTo(look - .026, ny - .012); c.lineTo(look + .026, ny - .012);
    c.quadraticCurveTo(look + .020, ny + .018, look, ny + .022); c.quadraticCurveTo(look - .020, ny + .018, look - .026, ny - .012);
    fillC(c, CO.nose); c.lineJoin = 'round'; strokeC(c, CO.nose, 1, .012); c.lineJoin = 'miter';
    var my = ny + .026;
    if (face && face.open > .05) {                   // the sneeze: the mouth open, a little tongue
      var ow = .045 + .055 * face.open, oh = .022 + .085 * face.open, oy = my + .008 + oh / 2;
      oval(c, look, oy, ow, oh); fillC(c, CAT_INK);
      c.save(); oval(c, look, oy, ow, oh); c.clip(); oval(c, look, oy + oh * .42, ow * .7, oh * .55); fillC(c, PINK); c.restore();
    } else {
      c.beginPath(); c.moveTo(look - .045, my + .040); c.quadraticCurveTo(look, my + .004, look + .045, my + .040);
      c.lineCap = 'round'; strokeC(c, CAT_INK, 1, .022); c.lineCap = 'butt';
    }
    if (P.hat) hat(c, P.hat, hh, P.bow ? BOWS[P.bow] : BOWS.red);
  }

  // The hats (CatPainter.head's `switch hat`, TownLifeThings.hat, SquareThings.hat), in the head's own space.
  // `band` is the bow tie's colour (the top hat's band, the straw hat's ribbon, the felt hat's band, the earmuffs).
  function hat(g, which, hh, band) {
    var I = CAT_INK, round = function (c) { c.lineCap = 'round'; c.lineJoin = 'round'; }, plain = function (c) { c.lineCap = 'butt'; c.lineJoin = 'miter'; };
    function line(ax, ay, bx, by, col, a, w) { g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); round(g); strokeC(g, col, a, w); plain(g); }
    function quad(ax, ay, cx, cy, bx, by, col, a, w) { g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(cx, cy, bx, by); round(g); strokeC(g, col, a, w); plain(g); }
    function clipFill(clipPath, fill) { g.save(); clipPath(g); g.clip(); fill(); g.restore(); }
    var brow = -hh * .92;
    switch (which) {
      case 'top': {                                  // between the ears; its band takes the bow tie's colour
        var black = c3(.14, .14, .18);
        union(g, [[rrP(-.115, -hh - .25, .23, .27, .02), black], [ovalP(0, -hh * .98, .40, .075), black]]);
        g.fillStyle = css(band); g.fillRect(-.115, -hh - .065, .23, .045);
        break;
      }
      case 'santa': {
        var red = c3(.88, .20, .24), wh = c3(1, .99, .97);
        var cone = path(function (c) {
          c.moveTo(-.17, -hh * .92); c.quadraticCurveTo(-.13, -hh - .22, .06, -hh - .27);
          c.quadraticCurveTo(.24, -hh - .27, .27, -hh - .07); c.quadraticCurveTo(.17, -hh - .13, .17, -hh * .92); c.closePath();
        });
        union(g, [[cone, red], [ovalP(.275, -hh - .055, .105, .105), wh], [rrP(-.21, -hh * .92 - .045, .42, .095, .045), wh]]);
        break;
      }
      case 'beanie': {
        var wool = c3(.24, .56, .80), fold = c3(.16, .42, .66);
        var dome = path(function (c) { c.moveTo(-.19, -hh * .92); c.bezierCurveTo(-.19, -hh - .24, .19, -hh - .24, .19, -hh * .92); c.closePath(); });
        union(g, [[ovalP(0, -hh - .185, .115, .115), c3(1, .97, .90)], [dome, wool], [rrP(-.215, -hh * .92 - .050, .43, .10, .04), fold]]);
        for (var x = -.15; x <= .1501; x += .06) line(x, -hh * .92 - .030, x, -hh * .92 + .030, WHITE, .45, .016);
        dashed(g, [.03, .03], function () { quad(-.12, -hh - .04, 0, -hh - .09, .12, -hh - .04, WHITE, .35, .018); });
        break;
      }
      case 'straw': {
        var straw = c3(.97, .84, .52), weave = c3(.80, .62, .30);
        var crownP = path(function (c) { c.moveTo(-.15, -hh * .97); c.bezierCurveTo(-.15, -hh - .20, .15, -hh - .20, .15, -hh * .97); c.closePath(); });
        union(g, [[ovalP(0, -hh * .96, .64, .105), straw], [crownP, straw]]);
        clipFill(crownP, function () {
          g.fillStyle = css(band); g.fillRect(-.16, -hh - .062, .32, .05);
          [-.105, -.14].forEach(function (y) { quad(-.13, -hh + y + .01, 0, -hh + y - .02, .13, -hh + y + .01, weave, .7, .012); });
        });
        dashed(g, [.03, .025], function () { oval(g, 0, -hh * .96, .52, .06); strokeC(g, weave, .55, .012); });
        break;
      }
      case 'bucket': {                               // a soft crown, a brim that droops all round, a float pinned to the band
        var cloth = c3(.58, .66, .42), shade = c3(.44, .52, .30);
        var crownB = path(function (c) { c.moveTo(-.165, -hh * .96); c.bezierCurveTo(-.15, -hh - .22, .15, -hh - .22, .165, -hh * .96); c.closePath(); });
        var brim = path(function (c) { c.moveTo(-.34, -hh * .70); c.quadraticCurveTo(0, -hh * 1.42, .34, -hh * .70); c.quadraticCurveTo(0, -hh * .98, -.34, -hh * .70); c.closePath(); });
        union(g, [[brim, shade], [crownB, cloth]]);
        clipFill(crownB, function () { g.fillStyle = css(c3(.90, .82, .60)); g.fillRect(-.18, -hh - .060, .36, .048); });
        dashed(g, [.025, .025], function () { quad(-.27, -hh * .80, 0, -hh * 1.22, .27, -hh * .80, WHITE, .5, .012); });
        oval(g, .085, -hh - .040, .062, .062); strokeC(g, I, 1, .016); fillC(g, WHITE);
        clipFill(function (c) { oval(c, .085, -hh - .040, .062, .062); }, function () { g.fillStyle = css(c3(.93, .30, .34)); g.fillRect(.04, -hh - .075, .09, .035); });
        break;
      }
      case 'captain': {                              // a white top wider than the band, a navy band, a short peak, a gold badge
        var cw = c3(1, .99, .97), navy = c3(.14, .20, .40), b = -hh * .98;
        var top = path(function (c) { c.moveTo(-.165, b); c.bezierCurveTo(-.30, -hh - .21, .30, -hh - .21, .165, b); c.closePath(); });
        var peak = path(function (c) { c.moveTo(-.165, b + .018); c.quadraticCurveTo(0, b + .105, .165, b + .018); c.closePath(); });
        union(g, [[top, cw], [peak, c3(.10, .12, .20)], [rrP(-.175, b - .050, .35, .072, .02), navy]]);
        line(-.10, -hh - .115, .10, -hh - .115, I, .18, .014);
        oval(g, 0, b - .016, .070, .070); strokeC(g, I, 1, .014); fillC(g, STICKER_GOLD);
        line(0, b - .036, 0, b + .004, I, 1, .012);
        quad(-.018, b - .008, 0, b + .016, .018, b - .008, I, 1, .011);
        break;
      }
      case 'crown': {                                // a flower crown: a vine across the brow, with daisies and more
        var leaf = c3(.36, .70, .42);
        quad(-.25, -hh * .72, 0, -hh * 1.42, .25, -hh * .72, I, 1, .055);
        quad(-.25, -hh * .72, 0, -hh * 1.42, .25, -hh * .72, leaf, 1, .030);
        var petals = [WHITE, c3(1, .66, .78), c3(.74, .66, .98), c3(1, .66, .78), WHITE];
        for (var i = 0; i < 5; i++) {
          var k = .08 + i * .21, fx = -.25 + .5 * k, fy = -hh * .72 - 2 * k * (1 - k) * hh * .70, r = i === 2 ? .050 : .042, bloom = [];
          for (var p = 0; p < 5; p++) { var a = p / 5 * 2 * Math.PI + i; bloom.push([fx + Math.cos(a) * r * .78, fy + Math.sin(a) * r * .78]); }
          bloom.forEach(function (q) { oval(g, q[0], q[1], r * 1.05, r * 1.05); strokeC(g, I, 1, .022); });
          bloom.forEach(function (q) { oval(g, q[0], q[1], r * 1.05, r * 1.05); fillC(g, petals[i]); });
          oval(g, fx, fy, r * .86, r * .86); fillC(g, STICKER_GOLD);
        }
        break;
      }
      case 'flatCap': {                              // Bobbin's: tweed, a low crown over a short peak, a button on top
        var tweed = c3(.56, .46, .34), dark = c3(.40, .32, .24);
        var crownF = path(function (c) { c.moveTo(-.21, brow + .012); c.bezierCurveTo(-.25, -hh - .15, .25, -hh - .15, .21, brow + .012); c.closePath(); });
        var peakF = path(function (c) { c.moveTo(-.18, brow + .004); c.quadraticCurveTo(0, brow + .105, .18, brow + .004); c.closePath(); });
        union(g, [[peakF, dark], [crownF, tweed]], .068);
        clipFill(crownF, function () {
          for (var x = -.26; x <= .2601; x += .065) {
            g.beginPath(); g.moveTo(x, brow + .02); g.lineTo(x + .06, -hh - .16); strokeC(g, WHITE, .22, .012);
            g.beginPath(); g.moveTo(x + .06, brow + .02); g.lineTo(x, -hh - .16); strokeC(g, dark, .45, .012);
          }
        });
        oval(g, 0, -hh - .105, .05, .036); strokeC(g, I, 1, .016); fillC(g, dark);
        break;
      }
      case 'eyeshade': {                             // Dolly's spare: a band across the brow and a green visor
        var green = c3(.16, .62, .44);
        var visor = path(function (c) { c.moveTo(-.255, brow + .004); c.quadraticCurveTo(0, brow + .215, .255, brow + .004); c.quadraticCurveTo(0, brow + .035, -.255, brow + .004); c.closePath(); });
        union(g, [[visor, green, .86], [rrP(-.225, brow - .050, .45, .062, .03), c3(.20, .22, .28)]], .068);
        quad(-.16, brow + .050, -.11, brow + .082, -.04, brow + .090, WHITE, .6, .018);
        break;
      }
      case 'souwester': {                            // Galosh's: a yellow rain hat, its brim wide all round
        var oil = c3(1, .82, .22), sh = c3(.90, .66, .12);
        var crownS = path(function (c) { c.moveTo(-.17, brow); c.bezierCurveTo(-.17, -hh - .25, .17, -hh - .25, .17, brow); c.closePath(); });
        var brimS = path(function (c) { c.moveTo(-.39, -hh * .62); c.quadraticCurveTo(0, -hh * 1.50, .39, -hh * .62); c.quadraticCurveTo(0, -hh * .96, -.39, -hh * .62); c.closePath(); });
        union(g, [[brimS, sh], [crownS, oil]], .068);
        [-1, 1].forEach(function (sx) { quad(sx * .075, brow - .01, sx * .085, -hh - .14, 0, -hh - .185, sh, 1, .014); });
        quad(-.115, -hh - .06, -.115, -hh - .12, -.06, -hh - .15, WHITE, .75, .020);
        break;
      }
      case 'felt': {                                 // the cart's: a wide felt brim, a pinched crown, one long feather
        var felt = c3(.30, .44, .36), fs = c3(.22, .34, .28);
        var crownT = path(function (c) {
          c.moveTo(-.155, brow - .01); c.lineTo(-.125, -hh - .17); c.quadraticCurveTo(-.06, -hh - .235, 0, -hh - .165);
          c.quadraticCurveTo(.06, -hh - .235, .125, -hh - .17); c.lineTo(.155, brow - .01); c.closePath();
        });
        var feather = path(function (c) { c.moveTo(.11, -hh - .045); c.quadraticCurveTo(.36, -hh - .10, .40, -hh - .33); c.quadraticCurveTo(.16, -hh - .28, .11, -hh - .045); c.closePath(); });
        union(g, [[feather, c3(.98, .78, .36)], [ovalP(0, brow - .004, .70, .105), fs], [crownT, felt]], .068);
        clipFill(crownT, function () { g.fillStyle = css(band); g.fillRect(-.17, brow - .075, .34, .045); });
        quad(.13, -hh - .065, .27, -hh - .15, .37, -hh - .30, I, .55, .012);
        break;
      }
      case 'earmuffs': {                             // Button Square's: a band over the top in the bow's colour, fluffy pads
        g.beginPath(); g.moveTo(-.29, -.03); g.quadraticCurveTo(0, -hh * 2 - .07, .29, -.03);
        g.lineCap = 'round'; strokeC(g, I, 1, .092); strokeC(g, band, 1, .052);
        dashed(g, [.03, .03], function () { strokeC(g, WHITE, .35, .012); }); g.lineCap = 'butt';
        var fluff = c3(1, .97, .90);
        [-1, 1].forEach(function (sx) {
          var pads = [[sx * .305, 0, .17, .215]];
          for (var i = 0; i < 7; i++) { var a = i / 7 * 2 * Math.PI; pads.push([sx * .305 + Math.cos(a) * .07, Math.sin(a) * .092, .075, .075]); }
          g.lineJoin = 'round';
          pads.forEach(function (q) { oval(g, q[0], q[1], q[2], q[3]); strokeC(g, I, 1, .062); });
          pads.forEach(function (q) { oval(g, q[0], q[1], q[2], q[3]); fillC(g, fluff); });
          g.lineJoin = 'miter';
          oval(g, sx * .305, 0, .09, .115); fillC(g, band, .85);
          oval(g, sx * .305 - .014, -.022, .03, .035); fillC(g, WHITE, .7);
        });
        break;
      }
      case 'party': {                                // a friend's invite: a small cone in rose gold and cream stripes
        var rose = c3(.90, .62, .56), cream = c3(1, .96, .88), base = -hh * .94;
        var coneP = path(function (c) { c.moveTo(-.15, base); c.lineTo(.015, -hh - .27); c.lineTo(.15, base); c.closePath(); });
        union(g, [[coneP, rose]]);
        clipFill(coneP, function () {
          for (var i = 0; i < 3; i++) {
            var x = -.20 + i * .14;
            poly(g, [[x, base + .02], [x + .08, base + .02], [x + .17, -hh - .12], [x + .09, -hh - .12]]); fillC(g, cream);
          }
        });
        oval(g, .015, -hh - .285, .085, .085); g.lineJoin = 'round'; strokeC(g, I, 1, LW_CAT * 2); g.lineJoin = 'miter'; fillC(g, cream);
        oval(g, 0, -hh - .30, .03, .03); fillC(g, WHITE, .8);
        break;
      }
    }
  }

  // The bow tie at the throat (CatPainter.bowTie): two wings in the chosen colour and a gold knot.
  function bowTie(c, cx, cy, k, col) {
    var wings = [-1, 1].map(function (sx) { return [[cx, cy], [cx + sx * .12 * k, cy - .055 * k], [cx + sx * .12 * k, cy + .055 * k]]; });
    c.lineJoin = 'round';
    wings.forEach(function (w) { poly(c, w); strokeC(c, CAT_INK, 1, LW_CAT * 1.5); });
    wings.forEach(function (w) { poly(c, w); fillC(c, col); });
    c.lineJoin = 'miter';
    oval(c, cx, cy, .056 * k, .064 * k); strokeC(c, CAT_INK, 1, LW_CAT); fillC(c, STICKER_GOLD);
  }

  // Sitting, as `front(.sit)` draws it: the plume tail, the body with its bib and flank stripes, the mittens, the head,
  // the bow tie; rounder with girth (the body stretched as a shape, so the outline stays one width).
  // A little life: a slow blink now and then, the tail tip flicking (the app's own wag), and every so often the head
  // turns a touch towards the money.
  // `pose` is the sneeze's (gagPose; null everywhere else).
  function drawCat(m, t, live, feet, u, pose) {
    var blink = live && (t % 4.7) > 4.42;            // the app blinks for 0.15 s every 3.1 s; a slower, longer one here
    if (pose && pose.blink) blink = true;
    var wag = live ? Math.sin(t * 3) * .025 : 0;
    var look = 0;
    if (live && !(GAG && t < 9)) {                    // now and then: eight seconds in nine it sits square, then looks aside and back (the sneeze page skips the first)
      var ph = t % 9, dir = Math.sin(Math.floor(t / 9) * 7.3) > 0 ? 1 : -1;
      if (ph < 2.2) look = dir * .04 * Math.sin(Math.PI * ph / 2.2);
    }
    var G = clamp(GIRTH[P.size] || 0, 0, 1.5);
    m.save(); m.translate(feet.x, feet.y);
    m.fillStyle = 'rgba(0,0,0,.16)'; m.beginPath(); m.ellipse(0, 0, u * .4, u * .072, 0, 0, 6.2832); m.fill();   // CatProps.shadow
    m.scale(u, u);
    if (pose) m.scale(pose.bx, pose.by);             // the sneeze: the breath in stretches her, the sneeze jolts her (about the feet)
    // Tail: tabby, an orange band, a dark tip; it keeps its shape and comes out of the (wider) haunch.
    var tx = .36 + wag;
    function tail(a, b, col, w) {
      m.beginPath();
      for (var i = 0; i <= 20; i++) {
        var k = a + (b - a) * i / 20;
        var x = bez(k, .14, .44, .47, tx) + .22 * G, y = bez(k, -.07, -.02, -.26, -.40);
        if (i) m.lineTo(x, y); else m.moveTo(x, y);
      }
      m.lineCap = 'round'; m.lineJoin = 'round'; strokeC(m, col, 1, w); m.lineCap = 'butt'; m.lineJoin = 'miter';
    }
    tail(0, 1, CAT_INK, .115 + LW_CAT * 2); tail(0, 1, CO.fur, .115); tail(.40, .58, CO.orange, .115); tail(.82, 1, CO.stripe, .115);
    // Body: rounder with girth, stretched about the point where it sits.
    var wide = 1 + 1.35 * G, tall = 1 + G;
    function sx(x) { return x * wide; } function sy(y) { return .005 + (y - .005) * tall; }
    function so(x, y, w, h) { return ovalP(sx(x), sy(y), w * wide, h * tall); }
    var headDrop = -(.39 * (tall - 1)) + .05 * G;    // the head sinks into the body: little neck left
    var ovals = [[0, -.19, .46, .39]];
    if (G > .02) [-1, 1].forEach(function (s) { ovals.push([s * .175, -.095, .21, .20]); });
    union(m, ovals.map(function (o) { return [so(o[0], o[1], o[2], o[3]), CO.fur]; }));
    m.save(); m.beginPath();                          // clip to the body and its haunches together
    ovals.forEach(function (o) {
      var x = sx(o[0]), y = sy(o[1]), rx = o[2] * wide / 2, ry = o[3] * tall / 2;
      m.moveTo(x + rx, y); m.ellipse(x, y, rx, ry, 0, 0, 6.2832);
    });
    m.clip();
    so(-.19, -.25, .17, .20)(m); fillC(m, CO.orange);
    so(.20, -.09, .13, .13)(m); fillC(m, CO.orange);
    so(0, -.22, .32, .30)(m); fillC(m, CO.cream);
    [-.10, 0, .10].forEach(function (x) { so(x, -.085 + Math.abs(x) * .25, .12, .12)(m); fillC(m, CO.cream); });
    [-1, 1].forEach(function (s) { [-.25, -.17].forEach(function (y) { seg(m, sx(s * .25), sy(y), sx(s * .17), sy(y + .02), CO.stripe, 1, .032); }); });
    m.restore();
    // Front paws (the white mittens), further apart on a wider belly.
    var pawX = .085 + .17 * G;
    union(m, [[ovalP(-pawX, -.045, .125, .095), CO.cream]]);
    union(m, [[ovalP(pawX, -.045, .125, .095), CO.cream]]);
    // Head (a little tilt with the look), then the bow tie on what neck is left.
    m.save(); m.translate(0, -.52 + headDrop);
    if (pose) { m.translate(0, pose.hy); m.rotate(pose.rot); m.scale(pose.hsx, pose.hsy); }   // the sneeze: back, then snapped forward
    m.rotate(look * 1.2); catHead(m, blink, look, pose); m.restore();
    if (P.bow) bowTie(m, 0, -.295 + headDrop - .012 * G, 1 - .12 * G, BOWS[P.bow]);
    m.restore();
  }

  // Where Mouse sits and how big, for the picture in use.
  function catPlace() {
    var fit = 1 - .21 * (GIRTH[P.size] || 0);
    if (P.picture === 'mouse') return { feet: { x: LW / 2, y: LH / 2 + LH * .392 }, u: LH * .672 * fit };
    return { feet: { x: OX + H_PIC * .0165, y: OY + SIZE + H_PIC * .033 }, u: H_PIC * .355 * fit };
  }

  // ---- the sneeze (data-gag="sneeze": get.html, the page the ads open) ---------------------------------------------
  // On the picture's own clock (a hidden tab waits), seconds after GAG_AT: a wind-up (the head tips back,
  // the lids droop, then squeeze shut, the mouth opens), the sneeze at SNEEZE (the head snaps forward, the body jolts, a
  // flick of spray, no words), and the blast is the tap's own scatter from her nose, a bit bigger, so the notes fly off and the
  // stream brings new ones in. Then one note drops onto her head (BILL_FALL to BILL_LAND), she gives it a slow blink, and
  // it lifts off into the stream (BILL_OFF), where it becomes one of the notes again. Once per page load.
  var GAG_AT = .7, SNEEZE = .62, BILL_FALL = 1.0, BILL_LAND = 1.42, BILL_OFF = 3.3, GAG_END = 3.4;
  var gag = { blown: false, off: false }, gagC = null;
  function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function gagS(t) {                                 // seconds into the gag, or null; Reduce Motion: the sneeze moment, held
    if (!GAG || P.picture !== 'both') return null;
    var s = STILL ? SNEEZE + .14 : t - GAG_AT;
    return s >= 0 && s <= GAG_END ? s : null;
  }
  function gagPose(s) {
    if (s == null) return null;
    var p = { tip: 0, jolt: 0, dip: 0, lid: .60, shut: false, open: 0, blink: false };
    if (s < SNEEZE) {                                // two breaths in, head back, lids drooping, then squeezed shut
      p.tip = .55 * smooth(s / .3) + .45 * smooth((s - .34) / .26);
      p.lid = .60 - .80 * smooth((s - .05) / .4);
      p.shut = s > .47;
      p.open = .6 * smooth((s - .1) / (SNEEZE - .1));
    } else {                                         // the snap forward, then back to the stare
      var a = s - SNEEZE;
      p.tip = a < .06 ? 1 - 2 * smooth(a / .06) : -(1 - smooth((a - .06) / .45));
      p.jolt = a < .32 ? Math.sin(Math.PI * a / .32) : 0;
      p.shut = a < .3;
      p.open = a < .16 ? 1 : 1 - smooth((a - .16) / .2);
      var d = s - BILL_LAND;                         // the note lands: a little dip, then the slow blink
      if (d > 0 && d < .22) p.dip = Math.sin(Math.PI * d / .22);
      if (d > .3) p.lid = .60 - .45 * smooth((d - .3) / .12) + .45 * smooth((d - .85) / .14);
      p.blink = d > .45 && d < .78;
    }
    var t = p.tip;                                   // tip: +1 head back (up, foreshortened), -1 snapped forward (down, squashed)
    p.hy = (t > 0 ? -.075 * t : -.085 * t) + .025 * p.dip;
    p.hsx = t < 0 ? 1 - .07 * t : 1 + .02 * t;
    p.hsy = (t > 0 ? 1 - .13 * t : 1 + .07 * t) - .04 * p.dip;
    p.rot = t > 0 ? -.10 * t : -.12 * t;
    p.bx = 1 + .05 * p.jolt - .02 * Math.max(0, t);  // the body: stretched up by the breath in, jolted by the sneeze
    p.by = 1 - .08 * p.jolt + .05 * Math.max(0, t);
    return p;
  }
  function gagHead(pose) {                           // Mouse's head in the picture's units, as drawCat puts it
    var pl = catPlace(), u = pl.u, G = clamp(GIRTH[P.size] || 0, 0, 1.5), drop = -(.39 * G) + .05 * G;
    var jy = pose.by, cy = pl.feet.y + u * jy * (-.52 + drop + pose.hy);
    return { x: pl.feet.x, y: cy, u: u, nose: cy + u * jy * .062 * pose.hsy, top: cy - u * jy * .235 * pose.hsy };
  }
  function gagBill(pose, s, h) {                     // the note that lands on her head
    h = h || gagHead(pose);
    var lx = h.x + h.u * .03, ly = h.top - 2;
    if (s < BILL_LAND) {
      var f = clamp((s - BILL_FALL) / (BILL_LAND - BILL_FALL), 0, 1);
      return { x: lx + 26 * (1 - f) + 6 * Math.sin(f * 7), y: -14 + (ly + 14) * f * f, angle: -.22 + 2.4 * (1 - f),
               sy: .55 + .45 * Math.abs(Math.cos(7 * (1 - f))) };
    }
    var d = s - BILL_LAND;
    return { x: lx, y: ly, angle: -.22 + Math.sin(d * 18) * .14 * Math.exp(-d * 5), sy: 1 };
  }
  function gagTick(t) {                              // the two moments that touch the notes: the blast and the hand-off
    var s = t - GAG_AT;
    if (!GAG || P.picture !== 'both' || s < 0) return;
    if (!gag.blown && s >= SNEEZE) {
      gag.blown = true;
      var h = gagHead(gagPose(SNEEZE + .03));
      scatter(h.x, h.nose, 1.3);
    }
    if (!gag.off && s >= BILL_OFF) {
      gag.off = true;
      var b = gagBill(gagPose(BILL_OFF), BILL_OFF), j = -1, far = -1;
      notes.forEach(function (n, i) {                // it takes the place of the note furthest from the door
        if (n.coin) return;
        var dd = Math.hypot(n.x - DOOR.x, n.y - DOOR.y);
        if (dd > far) { far = dd; j = i; }
      });
      if (j >= 0) {
        var n = born(b.x, b.y); n.angle = b.angle; n.flip = 0; n.scale = 1; n.alpha = 1; n.vx = 40; n.vy = -120; n.spin = 2;
        notes[j] = n;
      }
    }
  }
  // A drawing faded as one piece (outlines and fills together): drawn on its own layer, then laid on the picture; with
  // HDR, the same shape is cut out of the lift layers so nothing lit shines through it.
  function gagLayer(l, k, alpha, draw) {
    if (alpha <= .01) return;
    if (!gagC) gagC = layer();
    var g = gagC.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); setBase(g);
    draw(g);
    [main].concat(l ? [l, k] : []).forEach(function (c, i) {
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = alpha;
      if (i) c.globalCompositeOperation = 'destination-out';
      c.drawImage(gagC, 0, 0); c.restore();
    });
  }
  function word(g, text, x, y, size, rot, sc) {     // sticker lettering: white, with the cat's ink round it
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(sc, sc);
    g.font = '800 ' + size + 'px ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = css(CAT_INK); g.lineWidth = size * .24; g.strokeText(text, 0, 0);
    g.fillStyle = css(WHITE); g.fillText(text, 0, 0);
    g.restore();
  }
  function gagOver(l, k, pose, s) {                  // over the money: the words, the puff, the note on her head
    var h = gagHead(pose), u = h.u, a = s - SNEEZE;
    // No words and no sneeze cloud (founder, Dec 1: "don't say achoo or the sneeze bubble, it's inferred with money
    // blowing everywhere"): only a flick of spray lines at the snap, and the notes blown off do the rest.
    if (a >= 0 && a < .25) {                         // the spray lines round her muzzle
      gagLayer(l, k, 1 - smooth((a - .1) / .15), function (g) {
        g.save(); g.translate(h.x, h.nose); g.scale(u, u);
        var q = a / .25, r0 = .34 + .26 * smooth(q), r1 = r0 + .05 + .08 * (1 - q);
        for (var i = 0; i < 9; i++) {
          var an = -Math.PI / 6 + i * (Math.PI * 4 / 3) / 8;
          seg(g, Math.cos(an) * r0, Math.sin(an) * r0, Math.cos(an) * r1, Math.sin(an) * r1, CAT_INK, 1, .024);
        }
        g.restore();
      });
    }
    if (s >= BILL_FALL && s < BILL_OFF) {            // the note on her head, drawn as the money is
      var b = gagBill(pose, s, h), cs = [main]; if (l) cs.push(l, k);
      cs.forEach(function (c) { c.save(); c.translate(b.x, b.y); c.rotate(b.angle); c.scale(KNOTE, KNOTE * b.sy); });
      piece(main, l, k, false, 1, 1);
      cs.forEach(function (c) { c.restore(); });
    }
  }

  // ---- the money (MoneyFlow) ----------------------------------------------------------------------------------
  // Notes ride a stream round the door, clockwise like the drum, and dive in over the last stretch; one swallowed is
  // born again at an edge. Every note and coin has a seed; the random numbers are seeded, so the still frame is always the same.
  var seed = 20261113;
  function rnd() {                                   // mulberry32
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function between(a, b) { return a + (b - a) * rnd(); }

  var COUNT = 17, COINS = [3, 8, 13];                // fourteen notes and three coins (the app: 61, one in five a coin, on a whole screen)
  if (PLAY) { COUNT = 30; COINS = [2, 7, 12, 17, 22, 27]; }   // the play field: about the app's density for its area
  function born(x, y) {                              // MoneyFlow.born
    return { x: x, y: y, vx: 0, vy: 0, angle: between(0, 6.2832), spin: between(-1.5, 1.5), flip: between(0, 6.2832),
             coin: false, scale: between(.75, 1.25), alpha: between(.75, 1) };
  }
  function onEdge() {                                // MoneyFlow.onEdge: just off the box, any side
    var m = 16;
    switch (Math.floor(rnd() * 4)) {
      case 0: return [between(0, LW), -m];
      case 1: return [between(0, LW), LH + m];
      case 2: return [-m, between(0, LH)];
      default: return [LW + m, between(0, LH)];
    }
  }
  var notes = [];
  for (var ni = 0; ni < COUNT; ni++) {
    var nb = born(between(0, LW), between(0, LH));
    if (COINS.indexOf(ni) >= 0) { nb.coin = true; nb.scale *= .9; }
    notes.push(nb);
  }
  var REACH = Math.max(Math.hypot(DOOR.x, DOOR.y), Math.hypot(LW - DOOR.x, DOOR.y), Math.hypot(DOOR.x, LH - DOOR.y), Math.hypot(LW - DOOR.x, LH - DOOR.y));

  // ---- the finger (the lock screen's LockTouch numbers, in points on a 440-point-wide phone; scaled by TS to this field) ----
  var TS = LW / 440;
  var TOUCH = { reach: 240 * TS, shove: 6000 * TS, carry: 16, tapReach: 280 * TS, tapPush: 1100 * TS,
                flickReach: 230 * TS, flickSpeed: 450 * TS, flickCarry: .9, flickMax: 2600 * TS, hover: .35 };
  var finger = null;                                 // { x, y, vx, vy, seen (s), power } in field units, or null
  function nowS() { return performance.now() / 1000; }
  function touchable() { return FIELD ? FIELD.notes.concat(FIELD.drift) : notes; }
  function scatter(px, py, more) {                   // MoneyFlow.scatter: a tap knocks the notes near it away (`more`: the sneeze's bigger blast)
    var reach = TOUCH.tapReach * (more || 1), shove = TOUCH.tapPush * (more || 1);
    touchable().forEach(function (n) {
      var dx = n.x - px, dy = n.y - py, d = Math.max(1, Math.hypot(dx, dy));
      if (d >= reach) return;
      var k = Math.pow(1 - d / reach, .7), a = Math.atan2(dy, dx) + (Math.random() - .5);
      var sp = shove * k * (.7 + .4 * Math.random());
      n.vx += Math.cos(a) * sp; n.vy += Math.sin(a) * sp; n.spin += (Math.random() * 18 - 9) * k;
    });
  }
  function fling(px, py, vx, vy) {                   // MoneyFlow.fling: a flick throws the notes near where it let go
    touchable().forEach(function (n) {
      var d = Math.hypot(n.x - px, n.y - py);
      if (d >= TOUCH.flickReach) return;
      var k = 1 - d / TOUCH.flickReach, dx = vx * TOUCH.flickCarry * k, dy = vy * TOUCH.flickCarry * k, sp = Math.hypot(dx, dy);
      if (sp > TOUCH.flickMax) { dx *= TOUCH.flickMax / sp; dy *= TOUCH.flickMax / sp; }
      n.vx += dx; n.vy += dy; n.spin += k * (Math.random() * 20 - 10);
    });
  }
  // What a finger adds on top of the stream (MoneyFlow.step): shove away from it, drag along with its movement; the
  // added speed dies away, and a finger that stops reporting fades out over 1.2 s. Knocked well off the box: born again.
  function push(n, dt) {
    if (finger) {
      var fp = Math.max(0, 1 - (nowS() - finger.seen) / 1.2) * finger.power;
      var fx = n.x - finger.x, fy = n.y - finger.y, fr = Math.max(1, Math.hypot(fx, fy));
      if (fp > 0 && fr < TOUCH.reach) {
        var k = (1 - fr / TOUCH.reach) * fp;
        n.vx += fx / fr * TOUCH.shove * k * dt + finger.vx * k * TOUCH.carry * dt;
        n.vy += fy / fr * TOUCH.shove * k * dt + finger.vy * k * TOUCH.carry * dt;
        n.spin += k * 7 * dt;
      }
    }
    var fade = Math.pow(.12, dt);
    n.vx *= fade; n.vy *= fade;
    n.x += n.vx * dt; n.y += n.vy * dt;
    n.spin *= Math.pow(.5, dt);
    return n.x < -70 || n.x > LW + 70 || n.y < -70 || n.y > LH + 70;
  }

  function step(dt) {                                // MoneyFlow.step, the part that moves the notes
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      var dx = DOOR.x - n.x, dy = DOOR.y - n.y, r = Math.max(1, Math.hypot(dx, dy));
      var nx = dx / r, ny = dy / r, tx = ny, ty = -nx;          // towards the door, and round it clockwise on screen
      var closeness = 1 - Math.min(1, r / REACH);
      var around = (22 + 190 * closeness * closeness) * Math.min(1, r / 46);   // the swirl dies away so the note dives in
      var pull = 42 + 70 * closeness;
      n.x += (tx * around + nx * pull) * dt;
      n.y += (ty * around + ny * pull) * dt;
      n.angle += n.spin * dt;
      n.flip += dt * (1 + closeness * closeness * 5);
      n.spin += (n.coin ? .4 : .9) * dt * (i % 2 ? -1 : 1);
      if (Math.abs(n.spin) > 2.4) n.spin *= Math.pow(.5, dt);
      var off = (PLAY || (GAG && gag.blown)) && push(n, dt);   // the sneeze page: what the blast gave the notes dies away as a tap's does
      if (off || Math.hypot(DOOR.x - n.x, DOOR.y - n.y) < 5) {  // swallowed (or, in the play field, knocked off the box)
        var e = onEdge(), coin = n.coin;
        n = born(e[0], e[1]); n.coin = coin; if (coin) n.scale *= .9; notes[i] = n;
      }
    }
  }

  // One note or coin in the money look in use, at the origin of `m` (ProfilePictureView.piece; the flow's note is 22 x 12).
  // `l` = the machine's lift layer (a note passing over a light hides it), `k` = the money's lift layer, `a` its opacity.
  // LIT: each note's border(s) and dot, each coin's ring; never the fill, the marks or the big bills' stripe.
  function piece(m, l, k, coin, hue, a) {
    var mo = MONEY[P.money] || MONEY.classic, rose = P.money === 'roseGold';
    if (coin) {
      circ(m, 0, 0, 6); fillC(m, rose ? ROSE_NOTE : GOLD, a);
      circ(m, 0, 0, 3.5); strokeC(m, rose ? ROSE_CREAM : WHITE, (rose ? .95 : .55) * a, 1);
      if (l) {
        erase(l, a, function (c) { circ(c, 0, 0, 6); });
        erase(k, a, function (c) { circ(c, 0, 0, 6); });
        circ(k, 0, 0, 3.5); strokeC(k, rose ? ROSE_CREAM : WHITE, (rose ? .95 : .55) * a, 1);
      }
      return;
    }
    var fill = mo.fill || WORLD[hue % WORLD.length], w = mo.w, h = mo.h, x = -w / 2, y = -h / 2;
    rr(m, x, y, w, h, 2.5); fillC(m, fill, a);
    if (l) {
      erase(l, a, function (c) { rr(c, x, y, w, h, 2.5); });
      erase(k, a, function (c) { rr(c, x, y, w, h, 2.5); });
    }
    if (P.money === 'marked') { marks(m, x, y, w, h, a); return; }
    var edge = rose ? ROSE_CREAM : WHITE;
    var ks = l ? [m, k] : [m];
    ks.forEach(function (c) {
      if (rose) { rr(c, x + .6, y + .6, w - 1.2, h - 1.2, 2.2); strokeC(c, edge, .95 * a, 1.2); }
      rr(c, x + 2.5, y + 2.5, w - 5, h - 5, 1.5); strokeC(c, edge, (P.money === 'mint' ? .85 : rose ? .7 : .5) * a, .8);
      circ(c, 0, 0, 2.5); fillC(c, rose ? ROSE_BLUSH : edge, (rose ? .95 : .7) * a);
    });
    if (P.money === 'hundreds') { m.fillStyle = css(WHITE, .45 * a); m.fillRect(x + 4, y, 2.5, h); }
  }
  // MarkedBill.marks: an inner border, the serial struck through in red, a red stamp a little off the square.
  function marks(m, x, y, w, h, a) {
    var k = w / 24;
    rr(m, x + 2.2 * k, y + 2.2 * k, w - 4.4 * k, h - 4.4 * k, 1.4 * k); strokeC(m, BLACK, .28 * a, .7 * k);
    m.fillStyle = css(BLACK, .35 * a); m.fillRect(x + 4 * k, y + 3.6 * k, 7 * k, 1.3 * k);
    m.fillStyle = css(MARK_RED, .78 * a); m.fillRect(x + 3.2 * k, y + 3.3 * k, 8.6 * k, 1.9 * k);
    m.save(); m.translate(x + w - 7.4 * k, y + h / 2 + .6 * k); m.rotate(-14 * DEG);
    var r = 4.1 * k;
    circ(m, 0, 0, r); strokeC(m, MARK_RED, a, 1.5 * k);
    m.beginPath(); m.moveTo(-r * .48, -r * .48); m.lineTo(r * .48, r * .48); m.moveTo(r * .48, -r * .48); m.lineTo(-r * .48, r * .48);
    m.lineCap = 'round'; strokeC(m, MARK_RED, a, 1.3 * k); m.lineCap = 'butt';
    m.restore();
  }

  // Draws the money in front of the machine (the flow).
  var KNOTE = PLAY ? 1.3 : 1.2;                                   // the app's notes are 22 x 12 pt on a screen; this picture is smaller than a screen
  function drawMoney(m, l, k) {
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      var r = Math.hypot(n.x - DOOR.x, n.y - DOOR.y);
      var nearDoor = clamp((r - 3) / 11, 0, 1);                 // into the door: fainter over the last stretch
      var edge = clamp(Math.min(n.x, LW - n.x, n.y, LH - n.y) / 24, 0, 1);
      var a = n.alpha * nearDoor * edge;
      if (a < .01) continue;
      var sc = n.scale * (.28 + .72 * Math.min(1, r / 60)) * KNOTE;   // and smaller: shrinking into the machine
      var sy = sc * (.55 + .45 * Math.abs(Math.cos(n.flip)));         // a lazy tumble
      var cs = [m]; if (l) cs.push(l, k);
      cs.forEach(function (c) { c.save(); c.translate(n.x, n.y); c.rotate(n.angle); c.scale(sc, sy); });
      piece(m, l, k, n.coin, i, a);
      cs.forEach(function (c) { c.restore(); });
    }
  }
  function erase(c, a, path) {
    c.globalCompositeOperation = 'destination-out'; path(c); fillC(c, WHITE, a); c.globalCompositeOperation = 'source-over';
  }

  // ---- the big money field (data-play only; founder, Nov 25: "make the money vortex bigger so that it comes in from the
  // upper text row and below, with more subtle floating money below"; then "the ambient money needs to extend down the
  // whole page and still be subtly affected by the gravity of the washer black hole, like on the app") ---------------
  // In the play field the money is not drawn on the washer's canvas. Two canvases, same painter (`piece`):
  //   - the vortex (`canvas.money-field`, absolute, the page's full width over the header and a little below the washer):
  //     notes born at the header's top (the upper text row), at both sides and below the washer, riding MoneyFlow.step's
  //     stream into the door; far away they are smaller and fainter, so they read as arriving from a distance;
  //   - the drift (`canvas.money-ambient`, fixed, the size of the screen; MoneyFlowAmbient): a few faint notes spread down
  //     the WHOLE page (about ten to a screen), floating slowly; the washer's door is a black hole whose pull fades with
  //     distance but never quite to nothing, so far down the page it points up towards it. A note that drifts into the
  //     header joins the stream, brightens and is swallowed, and is born again somewhere down the page.
  // Both sit OVER the washer (the money is in front of the machine, as on the lock screen) and UNDER the header's words,
  // the sections and the footer (index.html gives those z-index 2). Neither takes a pointer: the finger still goes to the
  // washer's canvas. Everything is in the vortex canvas's own pixels ("field" units: the page, from that canvas's top-left).
  // `k` = how big the washer's 440 x 400 box is drawn on the page.
  var FIELD = null;
  function makeField() {
    var hero = art.closest ? art.closest('.hero') : null;
    if (!hero || !document.body) return null;
    var amb = document.createElement('canvas'), cv = document.createElement('canvas');
    amb.className = 'money-ambient'; amb.setAttribute('aria-hidden', 'true');
    cv.className = 'money-field'; cv.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(cv, document.body.firstChild);
    document.body.insertBefore(amb, cv);                 // the drift under the vortex
    var f = { canvas: cv, ctx: cv.getContext('2d'), amb: amb, actx: amb.getContext('2d'), hero: hero, w: 0, h: 0, s: 1, k: 1,
              top: 0, door: { x: 0, y: 0 }, vTop: 0, vBottom: 0, docH: 0, vh: 0, aw: 0, as: 1, reach: 500, text: [], block: [],
              cover: [], notes: [], drift: [], frames: 0, on: true };
    if (!f.ctx || !f.actx) { cv.parentNode.removeChild(cv); amb.parentNode.removeChild(amb); return null; }
    fieldGeometry(f);
    for (var i = 0, nv = f.w < 600 ? 50 : 62; i < nv; i++) f.notes.push(vortexBorn(f, true, i % 5 === 2));
    driftCount(f);
    return f;
  }
  function relRect(el, o) {
    var r = el.getBoundingClientRect();
    return { l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top };
  }
  // Where everything is, in field units. Run at start, on resize and every half second (fonts, the flow's pictures and
  // the Duo's fold all move things), so the door follows the washer.
  function fieldGeometry(f) {
    var cv = f.canvas, vh = window.innerHeight || 800;
    var o0 = cv.getBoundingClientRect();
    var wr = relRect(canvas, o0), hr = relRect(f.hero, o0);
    var w = Math.max(1, Math.round(o0.width || document.documentElement.clientWidth || 400));
    f.k = Math.max(.5, (wr.r - wr.l) / LW);
    var h = Math.round(wr.b + 70 * f.k + 160);           // the vortex canvas: the header and a little below the washer
    if (Math.abs(h - f.h) > 1) cv.style.height = h + 'px';
    var s = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    if (w * h * s * s > 9e6) s = Math.max(1, Math.sqrt(9e6 / (w * h)));   // a very big desktop field: fewer backing pixels
    var bw = Math.round(w * s), bh = Math.round(h * s);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    f.w = w; f.h = h; f.s = s; f.top = o0.top + (window.scrollY || window.pageYOffset || 0);
    f.door = { x: wr.l + DOOR.x * f.k, y: wr.t + DOOR.y * f.k };
    f.vTop = Math.max(0, hr.t + 8);                       // the vortex: the header, down to a little below the washer
    f.vBottom = wr.b + 70 * f.k;
    f.docH = Math.max(f.vBottom + vh, (document.documentElement.scrollHeight || 0) - f.top);
    var d = f.door;
    f.reach = Math.max(Math.hypot(d.x, d.y - f.vTop), Math.hypot(w - d.x, d.y - f.vTop), Math.hypot(d.x, f.vBottom - d.y), Math.hypot(w - d.x, f.vBottom - d.y));
    var col = f.hero.firstElementChild;
    f.text = []; f.block = []; f.cover = [];
    if (col && col !== art) {
      Array.prototype.forEach.call(col.querySelectorAll('.eyebrow, h1, .lede, .fine'), function (el) { f.text.push(relRect(el, o0)); });
      Array.prototype.forEach.call(col.querySelectorAll('a, button'), function (el) { f.block.push(relRect(el, o0)); });
    }
    // Below the header the drift is fainter still behind words and cards.
    Array.prototype.forEach.call(document.querySelectorAll('section .eyebrow, section h2, section > p, .split p, .card, details, .table-wrap, footer'),
      function (el) { var q = relRect(el, o0); if (q.b > q.t) f.cover.push(q); });
    f.cover.sort(function (a, b) { return a.t - b.t; });
    ambientSize(f);
  }
  function ambientSize(f) {                              // the fixed canvas: the screen, at most 2x
    var a = f.amb, w = Math.max(1, a.clientWidth || f.w), h = Math.max(1, a.clientHeight || window.innerHeight || 800);
    var s = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    var bw = Math.round(w * s), bh = Math.round(h * s);
    if (a.width !== bw || a.height !== bh) { a.width = bw; a.height = bh; }
    f.aw = w; f.vh = h; f.as = s;
  }
  // About ten notes to a screen's height on a phone, twelve on a wide screen; never fewer than 20 or more than 160.
  function driftCount(f) {
    // Since Nov 25 the drift stays still on the screen while the page scrolls ("money is scrolling with the page, can stay
    // static"): one screen's worth, not the whole page's.
    var want = f.w < 600 ? 14 : 18;
    while (f.drift.length < want) f.drift.push(driftBorn(f, true, f.drift.length % 6 === 4));
    if (f.drift.length > want) f.drift.length = want;
  }
  function vortexBorn(f, anywhere, coin) {
    var x, y, r = rnd();
    if (anywhere) { x = between(0, f.w); y = between(f.vTop, f.vBottom); }
    else if (r < .42) { x = between(-10, f.w + 10); y = f.vTop + between(-6, 70); }                  // the upper text row
    else if (r < .72) { x = r < .57 ? -16 : f.w + 16; y = between(f.vTop, f.vBottom); }               // the sides
    else { x = between(f.w * .05, f.w * .95); y = f.vBottom + between(-30, 10); }                     // below the washer
    var n = born(x, y); n.age = anywhere ? 9 : 0; n.coin = !!coin; if (coin) n.scale *= .9;
    return n;
  }
  // A drift note: anywhere down the page below the vortex. Born again (after being swallowed or wandering off), it comes
  // in off the screen if it can: somewhere not in view, or at a side edge when its place would be on screen.
  function driftBorn(f, anywhere, coin) {
    var sy = (window.scrollY || window.pageYOffset || 0) - f.top;
    var x = between(0, f.w), y = sy + between(-20, f.vh + 20);
    if (!anywhere) {                                   // comes in from an edge of the screen
      var r = rnd();
      if (r < .7) x = r < .35 ? -14 : f.w + 14; else y = sy + f.vh + 30;
    }
    var n = born(x, y); n.age = anywhere ? 9 : 0; n.coin = !!coin; if (coin) n.scale *= .9;
    n.ph = between(0, 6.2832); n.fq = between(.05, .12); n.alpha = between(.7, 1); n.join = 0; n.lazy = 0;
    return n;
  }
  // The vortex rides MoneyFlow.step's stream, scaled to the washer on the page.
  function vortexStep(f, dt) {
    var k = f.k, d = f.door, i, n;
    for (i = 0; i < f.notes.length; i++) {
      n = f.notes[i];
      var dx = d.x - n.x, dy = d.y - n.y, r = Math.max(1, Math.hypot(dx, dy));
      var nx = dx / r, ny = dy / r, tx = ny, ty = -nx;
      var c = 1 - Math.min(1, r / f.reach);
      var around = (22 + 190 * c * c) * k * Math.min(1, r / (46 * k));
      var pull = (50 + 70 * c) * k;
      n.x += (tx * around + nx * pull) * dt; n.y += (ty * around + ny * pull) * dt;
      n.angle += n.spin * dt; n.flip += dt * (1 + c * c * 5); n.age += dt;
      n.spin += (n.coin ? .4 : .9) * dt * (i % 2 ? -1 : 1);
      if (Math.abs(n.spin) > 2.4) n.spin *= Math.pow(.5, dt);
      push(n, dt);
      if (Math.hypot(d.x - n.x, d.y - n.y) < 5 * k || n.x < -90 || n.x > f.w + 90 || n.y < f.vTop - 140 || n.y > f.h + 60) f.notes[i] = vortexBorn(f, false, n.coin);
    }
  }
  // The drift (MoneyFlow's ambient mode): its own slow wander, plus the black hole: a pull towards the door that is
  // strong near the washer and fades with distance to a faint 3 points a second (so far down the page the notes still
  // lean up towards it), with a little swirl round it. In the header a note JOINS the stream over about two seconds: it
  // takes the vortex's speed, brightens to the vortex's look and is swallowed. Notes well off the screen (more than a
  // screen away) are moved every sixth frame by six frames' worth: they cannot be seen, so the coarse step is free.
  // Keeps the drift still on the screen: every note not yet caught by the vortex moves with the scroll.
  function followScroll(f) {
    var sy = (window.scrollY || window.pageYOffset || 0) - f.top;
    if (f.lastSy == null) f.lastSy = sy;
    var dy = sy - f.lastSy; f.lastSy = sy;
    if (dy) for (var i = 0; i < f.drift.length; i++) if (!(f.drift[i].join > 0)) f.drift[i].y += dy;
    return sy;
  }
  function driftStep(f, dt) {
    var k = f.k, d = f.door, t = clock, sy = followScroll(f), vh = f.vh;
    for (var i = 0; i < f.drift.length; i++) {
      var n = f.drift[i], h = dt;
      var dx = d.x - n.x, dy = d.y - n.y, r = Math.max(1, Math.hypot(dx, dy)), nx = dx / r, ny = dy / r;
      var g = 3 + 24 * Math.exp(-r / (1.4 * vh));                     // the black hole's pull, fading with distance
      var vx = Math.sin(t * n.fq * 6.2832 + n.ph) * 12 + nx * g + ny * g * .6;
      var vy = Math.cos(t * n.fq * 4.4 + n.ph * 1.7) * 7 + ny * g - nx * g * .6;
      if (n.join > 0 || (n.y < f.vBottom - 30 && r < f.reach)) {       // in the header: into the stream
        n.join = Math.min(1, n.join + h / 2);
        var c = 1 - Math.min(1, r / f.reach);
        var around = (22 + 190 * c * c) * Math.min(1, r / (46 * k)), pull = 50 + 70 * c;
        vx += (( ny * around + nx * pull) - vx) * n.join;
        vy += ((-nx * around + ny * pull) - vy) * n.join;
        n.flip += h * c * c * 5 * n.join;
      }
      n.x += vx * k * h; n.y += vy * k * h;
      n.angle += n.spin * .5 * h; n.flip += h * .6; n.age += h;
      n.spin += .3 * h * (i % 2 ? -1 : 1); if (Math.abs(n.spin) > 1.2) n.spin *= Math.pow(.5, h);
      push(n, h);
      if (Math.hypot(d.x - n.x, d.y - n.y) < 5 * k || n.y > sy + vh + 90 || n.y < Math.max(f.vTop - 140, sy - 140) || n.x < -70 || n.x > f.w + 70) f.drift[i] = driftBorn(f, false, n.coin);
    }
  }
  function fieldStep(f, dt) { if (f.on) vortexStep(f, dt); driftStep(f, dt); }
  // 0 deep inside the header's words, 1 at 24 px or more clear of them.
  function clearOf(rects, x, y, pad) {
    var m = 1;
    for (var i = 0; i < rects.length; i++) {
      var q = rects[i], ox = Math.max(q.l - x, 0, x - q.r), oy = Math.max(q.t - y, 0, y - q.b);
      m = Math.min(m, clamp((Math.hypot(ox, oy) - pad) / 24, 0, 1));
    }
    return m;
  }
  function putNote(g, n, a, sc, idx) {
    var sy = sc * (.55 + .45 * Math.abs(Math.cos(n.flip)));
    g.save(); g.translate(n.x, n.y); g.rotate(n.angle); g.scale(sc, sy); piece(g, null, null, n.coin, idx, a); g.restore();
  }
  // The look of a note in the header (the vortex's, and a drift note that has joined it): fainter and smaller far from
  // the door and behind the words, never near the App Store button. Returns false when it is not drawn.
  function vortexLook(f, n, out) {
    if (f.block.length && clearOf(f.block, n.x, n.y, 4) < 1) return false;
    var k = f.k, r = Math.hypot(n.x - f.door.x, n.y - f.door.y), c = 1 - Math.min(1, r / f.reach);
    var tf = clearOf(f.text, n.x, n.y, -4);
    out.a = n.alpha * clamp((r - 3 * k) / (11 * k), 0, 1) * (.5 + .5 * Math.sqrt(c)) * (.42 + .58 * tf);
    out.sc = n.scale * (.28 + .72 * Math.min(1, r / (60 * k))) * KNOTE * k * (.7 + .3 * c) * (.85 + .15 * tf);
    return true;
  }
  var LOOK = { a: 0, sc: 0 };
  function drawField(f) {                                // the vortex canvas
    var g = f.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, f.canvas.width, f.canvas.height);
    if (!f.on) return;
    g.setTransform(f.s, 0, 0, f.s, 0, 0);
    var sy0 = (window.scrollY || window.pageYOffset || 0) - f.top, vis0 = sy0 - 60, vis1 = sy0 + f.vh + 60;
    for (var i = 0; i < f.notes.length; i++) {
      var n = f.notes[i];
      if (n.y < vis0 || n.y > vis1 || !vortexLook(f, n, LOOK)) continue;
      var a = LOOK.a * Math.min(1, n.age / .8);
      if (a >= .01) putNote(g, n, a, LOOK.sc, i);
    }
  }
  // The drift canvas, fixed on the screen: drawn from the page's scroll every frame (and on scroll when nothing moves).
  // About 0.3 opacity; half that again behind words and cards below the header; a joined note grows into the vortex's look.
  function drawAmbient(f) {
    var g = f.actx, sy = followScroll(f);
    if (Math.abs((window.innerHeight || 0) - f.vh) > 1 || f.amb.clientWidth !== f.aw) ambientSize(f);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, f.amb.width, f.amb.height);
    g.setTransform(f.as, 0, 0, f.as, 0, -sy * f.as);
    var vis0 = sy - 40, vis1 = sy + f.vh + 40, k = f.k, cov = [], drawn = 0;
    for (var c = 0; c < f.cover.length; c++) if (f.cover[c].b > vis0 && f.cover[c].t < vis1) cov.push(f.cover[c]);
    for (var i = 0; i < f.drift.length; i++) {
      var n = f.drift[i];
      if (n.y < vis0 || n.y > vis1) continue;
      var a = n.alpha * .3 * (.45 + .55 * clearOf(cov, n.x, n.y, -4)), sc = n.scale * .85 * KNOTE * k;
      if (n.join > 0) {
        if (!vortexLook(f, n, LOOK)) continue;
        a += (LOOK.a - a) * n.join; sc += (LOOK.sc - sc) * n.join;
      }
      a *= Math.min(1, n.age / 2);
      if (a >= .01) { putNote(g, n, a, sc, i + 3); drawn++; }
    }
    if (DEBUG) {                                     // ?hdr=debug: a fixed line about the drift, readable anywhere down the page
      if (!f.dbg) { f.dbg = document.createElement('div'); f.dbg.style.cssText = 'position:fixed;left:8px;bottom:120px;z-index:30;font:12px ui-monospace,Menlo,monospace;color:#f0f;background:rgba(0,0,0,.6);padding:4px 6px;pointer-events:none'; document.body.appendChild(f.dbg); }
      if (f.frames % 10 === 0) f.dbg.textContent = 'drift drawn ' + drawn + ' / ' + f.drift.length + '  scroll ' + Math.round(sy) + '  view ' + f.aw + 'x' + f.vh + ' (inner ' + innerWidth + 'x' + innerHeight + ')  canvas top ' + Math.round(f.amb.getBoundingClientRect().top) + '  frame ' + f.frames;
    }
  }
  if (PLAY) { try { FIELD = makeField(); } catch (e) { FIELD = null; } }
  if (DEBUG && FIELD) window.__moneyField = { f: FIELD, draw: function () { drawAmbient(FIELD); }, step: function (dt) { fieldStep(FIELD, dt); } };   // ?hdr=debug: for checking from the console

  // Mouse alone: the money goes round instead, each piece on its own ring at its own pace (ProfileMoney.spot), LOW in
  // front of Mouse and HIGH behind. Eleven notes and three coins, as in the app.
  var ORBIT_NOTES = 11, ORBIT_COUNT = 14;
  function unit(x) { var v = Math.sin(x) * 43758.5453; return v - Math.floor(v); }
  var RING = (function () {
    var reach = Math.ceil(Math.hypot(13, 6.5) * 1.06 * KNOTE) + 7, body = LH * .80, cy = LH * .52;
    var rx = Math.min(LW * .45, body * 1.08); rx = Math.max(0, Math.min(rx, (LW / 2 - reach) / 1.22));
    var ry = body * .44; ry = Math.max(0, Math.min(ry, (Math.min(cy, LH - cy) - (reach - 7) * .75 - 6) / 1.22));
    return { cx: LW / 2, cy: cy, rx: rx, ry: ry };
  })();
  function drawOrbit(m, l, k, t, front) {
    for (var i = 0; i < ORBIT_COUNT; i++) {
      var a = unit(i * 12.9898 + 1), b = unit(i * 78.233 + 2), c = unit(i * 37.719 + 3);
      var theta = i / ORBIT_COUNT * 2 * Math.PI + a * 1.7 + t * (2 * Math.PI / 20) * (.65 + .8 * b), s = Math.sin(theta);
      if ((s >= 0) !== front) continue;
      var share = .70 + .52 * a;
      var x = RING.cx + Math.cos(theta) * RING.rx * share + Math.sin(t * (.5 + b) + i * 1.9) * 6;
      var y = RING.cy + s * RING.ry * share + Math.sin(t * (.8 + c * .6) + i * 1.3) * 5;
      var depth = (s + 1) / 2, sc = (.68 + .38 * depth) * KNOTE, tumble = .5 + .5 * Math.abs(Math.cos(t * (.9 + b) + i * 2.3));
      var ang = (Math.sin(t * (.6 + .6 * a) + i) * 32 - Math.cos(theta) * 22) * DEG;
      var cs = [m]; if (l) cs.push(l, k);
      cs.forEach(function (q) { q.save(); q.translate(x, y); q.rotate(ang); q.scale(sc, sc * tumble); });
      piece(m, l, k, i >= ORBIT_NOTES, i, .5 + .5 * depth);
      cs.forEach(function (q) { q.restore(); });
    }
  }

  // ---- one frame ------------------------------------------------------------------------------------------------
  var hdr = null;                                    // set when the HDR layer is up (see below)
  var tmp = null;                                    // debug outlines
  function setBase(c) { c.setTransform(W / LW, 0, 0, H / LH, 0, 0); }

  function frame(t, live) {
    [main, lm, lk].forEach(function (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); setBase(c); });
    var l = hdr ? lm : null, k = hdr ? lk : null;
    var place = P.picture === 'washer' || P.picture === 'fish' ? null : catPlace();
    if (P.picture === 'fish') {
      var ft = live ? t : 5;
      drawOrbit(main, l, k, ft, false);              // the money goes round the plaque as it goes round Mouse alone
      drawPlaque(main);
      if (l) [l, k].forEach(function (c) { c.save(); c.globalCompositeOperation = 'destination-out'; drawPlaque(c); c.restore(); });
      drawOrbit(main, l, k, ft, true);
    } else if (P.picture === 'mouse') {
      var ot = live ? t : 5;                         // Reduce Motion: the app's still moment (ProfilePictureView: t = 5)
      drawOrbit(main, l, k, ot, false);              // behind Mouse
      cat(place, t, live, l, k);
      drawOrbit(main, l, k, ot, true);               // in front
    } else {
      var gs = place ? gagS(t) : null, pose = gs == null ? null : gagPose(gs);   // the sneeze (data-gag only)
      [main].concat(l ? [l] : []).forEach(function (c) { c.save(); c.translate(OX, OY); });
      drawMachine(main, l, t, live);
      [main].concat(l ? [l] : []).forEach(function (c) { c.restore(); });
      if (place) cat(place, t, live, l, k, pose);    // Mouse: in front of the machine, under the money, never lifted
      if (FIELD) drawField(FIELD); else drawMoney(main, l, k);   // the play field's money is on its own big canvas
      if (pose) gagOver(l, k, pose, gs);
    }
    if (hdr) {
      try { hdr.draw(t); } catch (e) { var h = hdr; hdr = null; h.off(); info.approach = 'plain 2D canvas (HDR layer failed: ' + (e && e.message || e) + ')'; report(); return; }
      if (DEBUG) outline();
    }
  }
  // Mouse on the ordinary canvas; with HDR, the same shape is cut out of both lift layers so nothing behind Mouse
  // (a light, a note going round behind) shines through it.
  function cat(place, t, live, l, k, pose) {
    drawCat(main, t, live, place.feet, place.u, pose);
    if (l) [l, k].forEach(function (c) { c.save(); c.globalCompositeOperation = 'destination-out'; drawCat(c, t, live, place.feet, place.u, pose); c.restore(); });
  }

  // ?hdr=debug: a magenta outline round every lifted part, so a screenshot shows what is lifted.
  function outline() {
    if (!tmp) { tmp = layer(); }
    var c = tmp.getContext('2d');
    [liftM, liftK].forEach(function (src) {
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
      for (var a = 0; a < 6.28; a += .79) c.drawImage(src, Math.cos(a) * 1.6 * S, Math.sin(a) * 1.6 * S);
      c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ff00d0'; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'destination-out'; c.drawImage(src, 0, 0); c.globalCompositeOperation = 'source-over';
      main.setTransform(1, 0, 0, 1, 0, 0); main.drawImage(tmp, 0, 0); setBase(main);
    });
  }

  // ---- the HDR layer --------------------------------------------------------------------------------------------
  // Where it can be had on a phone today: WebGPU's extended tone mapping (Safari 26+ "HDR support in WebGPU Canvas",
  // Chrome 129+). The two lift layers go up as textures; the shader multiplies the machine's lit parts by GAIN_MACHINE
  // and the money's by a number that drifts between GAIN_MONEY_LO and _HI across the picture and over time (the
  // slow shimmer HDRGlow gives the app's money). Values are encoded display-p3 in a float16 canvas, where 1.0 is the
  // page's white and more is brighter, up to what the screen has (the browser clips there).
  var GAIN_MACHINE = 2.0, GAIN_MONEY_LO = 1.6, GAIN_MONEY_HI = 2.6;
  var info = { approach: 'plain 2D canvas (no HDR layer)', notes: [] };
  function say(s) { info.notes.push(s); }

  var WGSL = [
    'struct U { t: f32, gm: f32, lo: f32, hi: f32 };',
    '@group(0) @binding(0) var smp: sampler;',
    '@group(0) @binding(1) var texM: texture_2d<f32>;',
    '@group(0) @binding(2) var texK: texture_2d<f32>;',
    '@group(0) @binding(3) var<uniform> u: U;',
    'struct V { @builtin(position) p: vec4<f32>, @location(0) uv: vec2<f32> };',
    '@vertex fn vs(@builtin(vertex_index) i: u32) -> V {',
    '  var q = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));',
    '  var o: V; o.p = vec4(q[i], 0.0, 1.0); o.uv = vec2(q[i].x * 0.5 + 0.5, 0.5 - q[i].y * 0.5); return o;',
    '}',
    '@fragment fn fs(v: V) -> @location(0) vec4<f32> {',
    '  let a = textureSample(texM, smp, v.uv);',
    '  let b = textureSample(texK, smp, v.uv);',
    '  let sh = 0.5 + 0.5 * sin(u.t * 1.7 + v.uv.x * 7.0 + v.uv.y * 4.0);',
    '  let money = vec4(b.rgb * (u.lo + (u.hi - u.lo) * sh), b.a);',
    '  let mach = vec4(a.rgb * u.gm, a.a);',
    '  return money + mach * (1.0 - money.a);',
    '}'
  ].join('\n');

  function initHDR() {
    var mq = window.matchMedia ? matchMedia('(dynamic-range: high)') : { matches: false };
    info.dynamicRangeHigh = mq.matches;
    info.videoDynamicRangeHigh = window.matchMedia ? matchMedia('(video-dynamic-range: high)').matches : false;
    info.gamutP3 = window.matchMedia ? matchMedia('(color-gamut: p3)').matches : false;
    info.limitProperty = !!(window.CSS && CSS.supports && CSS.supports('dynamic-range-limit', 'no-limit'));
    info.webgpu = !!navigator.gpu;
    if (OFF) { say('?hdr=off: plain picture forced'); return Promise.resolve(); }
    if (!navigator.gpu) { say('no navigator.gpu: no extended-range canvas here'); return Promise.resolve(); }
    if (!mq.matches && !FORCE) { say('(dynamic-range: high) is false: this screen or browser says standard range'); return Promise.resolve(); }
    if (!mq.matches) say('(dynamic-range: high) is false but ?hdr=force: trying anyway');
    var gpuCanvas = document.createElement('canvas');
    gpuCanvas.width = W; gpuCanvas.height = H; gpuCanvas.setAttribute('aria-hidden', 'true');
    gpuCanvas.style.dynamicRangeLimit = 'no-limit';
    var ctx = gpuCanvas.getContext('webgpu');
    if (!ctx) { say('getContext("webgpu") gave nothing'); return Promise.resolve(); }
    return navigator.gpu.requestAdapter().then(function (adapter) {
      if (!adapter) throw new Error('no GPU adapter');
      var ai = adapter.info || {};
      info.adapter = [ai.vendor, ai.architecture, ai.description].filter(Boolean).join(' ') || '(adapter gave no info)';
      return adapter.requestDevice();
    }).then(function (device) {
      ctx.configure({ device: device, format: 'rgba16float', colorSpace: 'display-p3', toneMapping: { mode: 'extended' }, alphaMode: 'premultiplied' });
      var conf = ctx.getConfiguration ? ctx.getConfiguration() : null;
      info.configured = conf ? JSON.stringify({ format: conf.format, colorSpace: conf.colorSpace, toneMapping: conf.toneMapping, alphaMode: conf.alphaMode }) : '(getConfiguration missing)';
      if (conf && conf.toneMapping && conf.toneMapping.mode !== 'extended') throw new Error('extended tone mapping not kept: ' + info.configured);
      var mod = device.createShaderModule({ code: WGSL });
      var pipe = device.createRenderPipeline({
        layout: 'auto', vertex: { module: mod, entryPoint: 'vs' },
        fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] }, primitive: { topology: 'triangle-list' }
      });
      function tex() { return device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT }); }
      var tM = tex(), tK = tex();
      var ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      var bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
        { binding: 1, resource: tM.createView() }, { binding: 2, resource: tK.createView() }, { binding: 3, resource: { buffer: ub } }] });
      var dead = false;
      device.lost.then(function (why) { dead = true; hdr = null; gpuCanvas.style.display = 'none'; info.approach = 'plain 2D canvas (GPU lost: ' + why.reason + ')'; report(); });
      device.addEventListener && device.addEventListener('uncapturederror', function (e) { say('GPU error: ' + (e.error && e.error.message)); report(); });
      var shown = true;
      hdr = {
        off: function () { dead = true; gpuCanvas.style.display = 'none'; },
        draw: function (t) {
          if (dead || !shown) return;
          device.queue.copyExternalImageToTexture({ source: liftM }, { texture: tM, premultipliedAlpha: true }, [W, H]);
          device.queue.copyExternalImageToTexture({ source: liftK }, { texture: tK, premultipliedAlpha: true }, [W, H]);
          device.queue.writeBuffer(ub, 0, new Float32Array([t, GAIN_MACHINE, GAIN_MONEY_LO, GAIN_MONEY_HI]));
          var enc = device.createCommandEncoder();
          var pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }] });
          pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
          device.queue.submit([enc.finish()]);
        }
      };
      gpuCanvas.className = 'hdr';
      if (PLAY) gpuCanvas.style.pointerEvents = 'none';   // the finger goes to the picture underneath
      art.appendChild(gpuCanvas);
      info.approach = 'WebGPU rgba16float canvas, toneMapping extended, over the 2D canvas';
      info.canvas = gpuCanvas;
      if (!FORCE && window.matchMedia) {             // go back to the plain picture if the screen stops being HDR (display change, Low Power)
        var on = function () { shown = matchMedia('(dynamic-range: high)').matches; gpuCanvas.style.display = shown && !dead ? '' : 'none'; };
        if (mq.addEventListener) mq.addEventListener('change', on);
      }
    }).catch(function (e) { hdr = null; say('HDR layer not available: ' + (e && e.message || e)); });
  }

  // ---- debug text ------------------------------------------------------------------------------------------------
  var pre = null;
  function report() {
    if (!DEBUG) return;
    if (!pre) { pre = document.createElement('pre'); pre.id = 'hdr-debug'; pre.style.cssText = 'font:11px/1.35 ui-monospace,Menlo,monospace;text-align:left;white-space:pre-wrap;margin:.6rem 0 0;color:#c026d3;overflow-wrap:anywhere'; art.parentNode.insertBefore(pre, art.nextSibling); }
    pre.textContent = [
      'approach: ' + info.approach,
      '(dynamic-range: high): ' + info.dynamicRangeHigh + '   (video-dynamic-range: high): ' + info.videoDynamicRangeHigh + '   (color-gamut: p3): ' + info.gamutP3,
      'navigator.gpu: ' + info.webgpu + '   adapter: ' + (info.adapter || '-'),
      'canvas configuration: ' + (info.configured || '-'),
      'CSS dynamic-range-limit known: ' + info.limitProperty + '   lifted by ' + GAIN_MACHINE + 'x (machine), ' + GAIN_MONEY_LO + 'x to ' + GAIN_MONEY_HI + 'x (money) in encoded display-p3',
      'devicePixelRatio: ' + (window.devicePixelRatio || 1) + '   backing: ' + W + 'x' + H + '   reduced motion: ' + STILL,
      FIELD ? 'money field: ' + FIELD.canvas.width + 'x' + FIELD.canvas.height + ' backing, ' + FIELD.notes.length + ' vortex + ' + FIELD.drift.length + ' drift notes (drift canvas ' + FIELD.amb.width + 'x' + FIELD.amb.height + ', page ' + Math.round(FIELD.docH) + ' px), frame ' + (info.frameMs == null ? '-' : info.frameMs.toFixed(2) + ' ms') : '',
      'no way found to read the headroom itself: the browser clips the lift at what the screen has',
      info.notes.join('\n'),
      'picture: ' + JSON.stringify(P),
      navigator.userAgent
    ].filter(Boolean).join('\n');
  }

  // ---- run ------------------------------------------------------------------------------------------------------
  var running = false, last = 0, clock = 0, rafId = 0;
  function tick(now) {
    rafId = 0;
    if (!running) return;
    var dt = Math.min(1 / 20, Math.max(0, (now - last) / 1000)); last = now;
    clock += dt;
    var t0 = DEBUG ? performance.now() : 0;
    if (FIELD) {                                     // the header's washer and vortex only while the header is in view; the drift always
      if (++FIELD.frames % 30 === 0) { fieldGeometry(FIELD); driftCount(FIELD); }
      fieldStep(FIELD, dt);
      if (FIELD.on) frame(clock, true);
      drawAmbient(FIELD);
    } else { if (GAG) gagTick(clock); step(dt); frame(clock, true); }
    if (DEBUG) {                                     // ?hdr=debug: what a frame costs on the main thread (step + draw)
      info.frameMs = info.frameMs == null ? performance.now() - t0 : info.frameMs * .95 + (performance.now() - t0) * .05;
      if (FIELD && FIELD.frames % 60 === 0) report();
    }
    rafId = requestAnimationFrame(tick);
  }
  var onScreen = true;                               // the play field pauses while it is scrolled out of view
  function start() { if (running || STILL || !onScreen || HOLD != null) return; running = true; last = performance.now(); rafId = requestAnimationFrame(tick); }
  function stop() { running = false; if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });   // a hidden tab stops drawing
  if (FIELD) {                                       // the field follows the page's layout (a turn, a fold, the fonts, pictures)
    var relayout = function () { fieldGeometry(FIELD); driftCount(FIELD); if (!running) { frame(0, !STILL); drawAmbient(FIELD); } };
    window.addEventListener('resize', relayout);
    window.addEventListener('load', relayout);
    if (STILL) {                                     // Reduce Motion: the drift stands still, but its canvas is fixed, so it follows the scroll
      var queued = false;
      window.addEventListener('scroll', function () {
        if (queued) return; queued = true;
        requestAnimationFrame(function () { queued = false; drawAmbient(FIELD); });
      }, { passive: true });
    }
  }

  if (STILL) {                                       // Reduce Motion: one still frame, money caught mid-stream
    for (var w = 0; w < 75; w++) { if (FIELD) vortexStep(FIELD, 1 / 30); else step(1 / 30); }   // the drift stays scattered as born
    if (GAG && P.picture === 'both') {               // the sneeze page: the notes already blown off by the sneeze
      gag.blown = true;
      var hz = gagHead(gagPose(SNEEZE + .03));
      scatter(hz.x, hz.nose, 1.3);
      for (var w2 = 0; w2 < 5; w2++) step(1 / 30);
    }
    frame(0, false);
    if (FIELD) drawAmbient(FIELD);
  } else {
    frame(0, true);                                  // first picture at once, in ordinary colours
    if (HOLD != null) {                              // ?gag=<s> on localhost: run the clock to that moment, then hold it
      for (var hs = 1 / 60; clock + hs <= HOLD + 1e-9;) { clock += hs; gagTick(clock); step(hs); }
      frame(clock, true);
    }
  }
  initHDR().then(function () {
    report();
    if (STILL) frame(0, false); else start();
  });
  if (!STILL && !document.hidden) start();

  // ---- the play field: off-screen pause and the finger (data-play only) -------------------------------------------
  if (PLAY && !STILL) {
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) {
        var seen = es[es.length - 1].isIntersecting;
        if (FIELD) { FIELD.on = seen; return; }      // the drift runs the whole page down: only the header's part rests
        onScreen = seen;
        if (!onScreen) stop(); else if (!document.hidden) start();
      }).observe(FIELD ? FIELD.canvas : canvas);
    }
    var down = null, trail = [];                     // the press (where and when it began) and the last ~100 ms of moves
    var here = function (e) {
      if (FIELD) { var o = FIELD.canvas.getBoundingClientRect(); return { x: e.clientX - o.left, y: e.clientY - o.top, t: e.timeStamp / 1000 }; }
      var r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * LW / Math.max(1, r.width), y: (e.clientY - r.top) * LH / Math.max(1, r.height), t: e.timeStamp / 1000 };
    };
    var report_ = function (p, power) {              // FingerTracker.onMove: position, velocity since the last report
      var vx = 0, vy = 0;
      if (finger && finger.t != null) { var d = Math.max(1 / 240, p.t - finger.t); vx = (p.x - finger.x) / d; vy = (p.y - finger.y) / d; }
      finger = { x: p.x, y: p.y, vx: vx, vy: vy, t: p.t, seen: nowS(), power: power };
      trail.push(p); while (trail.length > 2 && p.t - trail[1].t > .1) trail.shift();   // keep one move from just before the window
    };
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var p = here(e); down = { x: p.x, y: p.y, t: p.t, id: e.pointerId }; trail = []; finger = null;
      if (e.pointerType === 'mouse') { try { canvas.setPointerCapture(e.pointerId); } catch (x) {} }
      report_(p, 1);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (down && e.pointerId === down.id) { report_(here(e), 1); return; }
      if (!FIELD && !down && HOVER && e.pointerType === 'mouse' && !e.buttons) report_(here(e), TOUCH.hover);
    });
    if (FIELD && HOVER) {                            // with the big field a mouse pushes the money anywhere over the header
      FIELD.hero.addEventListener('pointermove', function (e) { if (!down && e.pointerType === 'mouse' && !e.buttons) report_(here(e), TOUCH.hover); });
      FIELD.hero.addEventListener('pointerleave', function (e) { if (!down && e.pointerType === 'mouse') finger = null; });
    }
    var end = function (e, cancelled) {
      if (!down || e.pointerId !== down.id) return;
      var p = here(e), was = down; down = null;
      if (!cancelled) {
        var first = trail[0], dt = first ? p.t - first.t : 0, ok = dt > .012 && dt < .25;   // the speed over the last ~0.1 s
        var vx = ok ? (p.x - first.x) / dt : 0, vy = ok ? (p.y - first.y) / dt : 0;
        if (Math.hypot(vx, vy) > TOUCH.flickSpeed) fling(p.x, p.y, vx, vy);
        else if (Math.hypot(p.x - was.x, p.y - was.y) < 12 * TS && p.t - was.t < .35) scatter(p.x, p.y);
      }
      finger = null; trail = [];                    // FingerTracker.onEnd: the finger is gone; what it gave the notes dies away
      if (HOVER && e.pointerType === 'mouse' && !cancelled) report_(p, TOUCH.hover);
    };
    canvas.addEventListener('pointerup', function (e) { end(e, false); });
    canvas.addEventListener('pointercancel', function (e) { end(e, true); });   // the page took the touch to scroll
    canvas.addEventListener('pointerleave', function (e) { if (!FIELD && !down && e.pointerType === 'mouse') finger = null; });
  }

  // ---- someone's own look ------------------------------------------------------------------------------------------
  // card.js hands over the public card (`GET /v1/referrals/profiles/<name>`: `card`, plus the service's own founder and
  // invite numbers). It is someone else's data, so every field is only ever a KEY into the fixed tables above: a word
  // that is not in a table is today's default for that part, anything that is not a string, a boolean or a small whole
  // number is ignored, and nothing from it is put into the page (the label below is built from the tables' own words).
  // The picture switches in place: same canvas, same size, nothing on the page moves.
  function has(table, v) { return typeof v === 'string' && v.length <= 24 && Object.prototype.hasOwnProperty.call(table, v); }
  function whole(v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi ? v : null; }
  function fromCard(card, founder, invite) {
    var p = { picture: 'washer', skin: 'classic', style: 'cartoon', plate: '', money: 'classic', coat: 'torbie', bow: null, hat: null, size: 0 };
    if (!card || typeof card !== 'object' || Array.isArray(card)) return DEFAULT;
    // ProfilePicture.visitorChoice: Mouse, or the two together, only if the card says so; anything else is the washer.
    if (card.picture === 'mouse' || card.picture === 'both' || card.picture === 'washer') p.picture = card.picture;
    // The mounted fish alone (Nov 14 in the app): only when the card has a trophy; without one the app draws the washer.
    var tr = card.trophy;
    if (card.picture === 'fish' && tr && typeof tr === 'object' && !Array.isArray(tr) && typeof tr.species === 'string' && /^[A-Za-z0-9]{1,40}$/.test(tr.species)) p.picture = 'fish';
    // The washer's style: the glass or the line machine (a skin other than Classic is always the cartoon one).
    if (card.washer_style === 'glass' || card.washer_style === 'line') p.style = card.washer_style;
    if (has(SKINS, card.washer)) p.skin = card.washer;
    if (has(MONEY, card.money)) p.money = card.money;
    if (has(COATS, card.coat)) p.coat = card.coat;
    // The bow tie: on when the card names a colour (an unknown word: red, as the app reads it); a hat when `hat` is true
    // (an unknown style: the top hat, as MouseLook.hatWorn reads it).
    if (typeof card.bow === 'string' && card.bow.length <= 24) p.bow = has(BOWS, card.bow) ? card.bow : 'red';
    if (card.hat === true) p.hat = has(HAT_NAMES, card.hat_style) ? card.hat_style : 'top';
    p.size = whole(card.size, 0, 4) || 0;
    var n = SKINS[p.skin].plate === 'founder' ? whole(founder, 1, 99999) : SKINS[p.skin].plate === 'invite' ? whole(invite, 1, 99999) : null;
    p.plate = n ? String(n) : '';
    return p;
  }
  function label(p) {
    var mouse = 'a ' + COAT_NAMES[p.coat] + ' cat' + (p.bow ? ' in a bow tie' : '') + (p.hat ? ', wearing a ' + HAT_NAMES[p.hat] : '');
    var machine = p.skin === 'classic' && p.style === 'glass' ? 'glass washing machine' : p.skin === 'classic' && p.style === 'line' ? 'washing machine drawn in green line' : SKIN_NAMES[p.skin];
    var washer = 'A ' + machine + ' with ' + MONEY_NAMES[p.money] + ' flying in';
    if (p.picture === 'fish') return 'A mounted fish on a wooden plaque, with ' + MONEY_NAMES[p.money] + ' going round';
    if (p.picture === 'mouse') return 'Mouse, ' + mouse + ', with ' + MONEY_NAMES[p.money] + ' going round';
    return p.picture === 'both' ? washer + ', and Mouse beside it, ' + mouse : washer;
  }
  window.MLPicture = {
    show: function (card, founder, invite) {
      var p;
      try { p = fromCard(card, founder, invite); } catch (e) { return; }
      var was = [P, W_, CO];
      P = p; W_ = SKINS[p.skin]; CO = COATS[p.coat];
      // Drawn once off screen first: should anything in it ever fail, the picture stays as it was.
      try { var t0 = layer().getContext('2d'); t0.setTransform(W / LW, 0, 0, H / LH, 0, 0); if (p.picture === 'fish') drawPlaque(t0); else if (p.picture !== 'washer') drawCat(t0, 0, false, catPlace().feet, catPlace().u); }
      catch (e) { P = was[0]; W_ = was[1]; CO = was[2]; return; }
      canvas.setAttribute('aria-label', label(p));
      report();
      if (STILL || !running) frame(0, !STILL);       // a still or hidden page gets the new picture at once
    }
  };
})();
