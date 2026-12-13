# laundering.app

The static site for Money Laundering (GitHub Pages, plain HTML/CSS/JS, no build step, no libraries).

## The washer and the money (`washer.js`)

One file draws the app's washing machine, Mouse and the money stream on a `<canvas id="washer">`. The source of
each shape is listed at the top of `washer.js`. It makes no network request and stores nothing.

- `u.html`, `r.html`: the profile and invite pages. A 320 x 232 picture; `card.js` can hand it a person's look
  (`MLPicture.show`).
- `index.html` header: the same painter in **play** mode, switched on by an attribute on the canvas:

  ```html
  <canvas id="washer" data-play="touch hover" role="img" aria-label="..."></canvas>
  ```

  - `data-play` (present at all): a 440 x 400 field with the washer and Mouse inside it and 30 pieces of money,
    and the loop pauses while the canvas is off screen.
  - `touch`: a press or drag shoves the notes aside and drags them along, a tap scatters them, a flick throws them.
    Same rules and numbers as the app's lock screen (`LockTouch` in `Ledger/Views/MoneySwirl.swift`: reach 240,
    shove 6000, carry 16, tap 280 / 1100, flick 230 / 450 / 0.9 / 2600), in points of a 440-point-wide phone,
    scaled to the field's width.
  - `hover`: a mouse with no button down also pushes the notes, at 0.35 of a press.

  Pointer Events only. The canvas has `touch-action: pan-y`, so a vertical swipe on it still scrolls the page (the
  browser takes the touch and the money lets go); sideways drags and taps go to the money.
  With `prefers-reduced-motion: reduce` it is one still frame and nothing listens for touches.
  Without JavaScript the header shows the Today screenshot instead (`<noscript>`).

- Query switches, for checking only: `?hdr=off`, `?hdr=debug`, `?hdr=force` (see the top of `washer.js`).

## Safe areas

`index.html` uses `viewport-fit=cover`. The background is on `html`, so it paints under the safe areas (the iPhone
Duo's camera column, a phone on its side); text stays inside `max(1.25rem, env(safe-area-inset-*))` gutters. The
screenshot row runs to the screen's edges with its ends faded out, its first picture lined up with the text.

## The question page (`verdict.html`, `verdict.js`)

"Clean or dirty?" for a friend without the app: `laundering.app/verdict#v=1&i=...&s=...`, the link inside the app's Messages
bubble. The question is after the `#`, which a browser never sends, so neither this site nor any log sees the shop.

- `verdict.js` reads it as strictly as the app does (Ledger, `TownKit/Verdict/VerdictAsk.swift`): known keys once each, every
  value held to its characters and length. Anything else shows the question with no detail. What is read reaches the page
  through `textContent` only. It makes no request and stores nothing; a vote here changes the page and goes nowhere.
- A format change goes into both files in the same piece of work, with a new `v`. A newer `v` says "Update to vote".
- `node tools/verdict_test.js` checks the reader against the app's own list of bad links.
- `img/verdict-{ask,dirty,clean}.jpg` are the app's stills (`TownKit/Verdict/Art`), `img/verdict-card.jpg` the preview card.
- `hit.js` counts the visit as `verdict`, without the part after the `#`.

## The header bar (`header.css`, `header.js`, `tools/header.py`)

One bar on every page but the hand-over ones (get, join, friend, r, u, links, verdict). Its links live in `tools/header.py`: change them
there and run `python3 tools/header.py`, which stamps the markup into each page (safe to run again). A new wiki topic gets
it the same way; any other new page is added to `PAGES` first.

## The wiki (`wiki.html`, `wiki/<topic>.html`) and the updates page (`updates.html`)

Plain pages sharing `wiki.css`; only the hub loads `wiki.js` (the search). Pages serves `/wiki` from `wiki.html` and
`/wiki/<topic>` from `wiki/<topic>.html`; `wiki/index.html` only sends `/wiki/` to `/wiki`. `body.town` gives a game page
its dusk colours and amber accent.

- The search reads the hub's own links: the title, the line and the words in `data-k`. When a topic page gains a fact,
  add its words to that link's `data-k` in `wiki.html`, or the search will not find it.
- A new topic: copy a page, then add it to `wiki.html`, `sitemap.xml` and `llms.txt`.
- Visits to topic pages are counted under two names, `wiki-money` and `wiki-town` (`window.hitPage`), because the counter
  keeps 80 page names a day and the ad links use some of them.
- A release: add an `<article class="post">` at the top of `updates.html` once the version is out, and refresh the
  "New in" section and `softwareVersion` in `index.html`. A version that is not out yet may go up early (the founder did this for
  4.0): tag it `<span class="tag soon">Coming soon</span>` in place of "Newest", leave its date off, and put the same tag on every wiki
  page, section and hub link that describes something new in it (`.tag.soon` in `wiki.css`). When it ships, the post's tag
  becomes "Newest" and the date goes in, the tags come off the wiki, and `index.html` is refreshed.
- Every fact comes from the app's code (`Ledger`). Hidden things are hinted at, not given away.
