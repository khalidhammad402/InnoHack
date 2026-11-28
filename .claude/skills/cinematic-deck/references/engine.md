# Engine reference

## Files of a deck

| File | Holds | Edit per project |
|---|---|---|
| `index.html` | one `<section class="slide">` per slide, the chrome, script tags | yes: all slides |
| `css/deck.css` | 1 tokens, 2 base, 3 type, 4 components, 5 chrome, 6 per-slide layout | tokens and section 6; add components only when reused |
| `js/data.js` | `DK.META`, `DK.SOURCES`, data series | yes |
| `js/stage.js` | PART 1 kit, PART 2 world | PART 2 |
| `js/slides.js` | `DK.BASE` and one `DK.SLIDES.key` per slide | yes |
| `js/deck.js` | runtime | no. Fix bugs in the skill's template, not per deck. |
| `vendor/` | three.js r147 and its fat-line helpers (MIT) | no |
| `assets/fonts/` | Inter, Inter Tight, JetBrains Mono (OFL) | add brand fonts here |
| `tools/` | `shots.cjs`, `export.cjs`, `lib.cjs` | no |

Script order matters: three, line helpers, `data.js`, `stage.js`, `slides.js`, `deck.js`. Plain scripts on purpose: ES modules and `fetch` do not work from `file://`.

## A slide in HTML

```html
<section class="slide s-proof" data-key="proof" data-title="Demand is there all year" data-steps="2">
  <div class="col">
    <p class="kicker rv">Evidence</p>
    <h1 class="title sm split" style="--d:1">Demand is there <em>all year.</em></h1>
    <ul class="facts">
      <li class="rv" style="--d:4"><b><span data-count>82</span></b><span>needed on a January day. <i class="r" data-src="S1"></i></span></li>
      <li class="rv big" data-at="1"><b>4.0</b><span>expected by 2030. <i class="r" data-src="A1"></i></span></li>
    </ul>
  </div>
  <aside class="notes"><p>"…"</p><p>Next: "…"</p></aside>
</section>
```

| Attribute or class | Effect |
|---|---|
| `data-key` | links the section to `DK.SLIDES.key` |
| `data-title` | overview, dots, presenter window |
| `data-steps` | number of steps (or the length of `steps` in the definition, whichever is larger) |
| `.rv`, `style="--d:n"` | reveal on slide entry, delayed by n x 90 ms |
| `data-at="n"` / `data-only="n"` / `data-until="n"` | visible from step n / on step n only / before step n. Gets class `on`. |
| `.split` | masked word reveal (titles) |
| `data-count` | count up to the element's text (or to the attribute's value) |
| `data-flip="id"` | shared element between consecutive slides |
| `data-anchor="name"` | pinned to a world point from `stage.project()`; gets class `offstage` when it leaves the frame |
| `<i class="r" data-src="S1 P2">` | source labels; `data-src-open="S1"` on any button opens a card |
| `data-step-to="2"` / `"toggle:1:2"` | a button that sets the step |
| `data-no-nav` | clicks inside do not advance the deck |
| `<aside class="notes">` | speaker notes, hidden on the slide |
| `.scrim-l`, `.scrim-r`, `.scrim-b` on the section | gradient of the background colour behind text |

The deck sets `data-key`, `data-slide` and `--dir` on `#deck`, and `data-step` on the active section, so CSS can react: `.deck[data-key="title"] .chrome-top { opacity: 0 }`, `.s-x[data-step="1"] .thing { … }`.

## A slide in JS

```js
DK.SLIDES.proof = {
  pose:  { az: 8, dist: 25, sy: -0.27, wire: 0.5, dst: 1 },   // differs from DK.BASE for the whole slide
  steps: [{}, { az: 14 }],                                     // per step, on top of pose
  stillT: 6,                 // reduced motion: the moment a loop rests on
  build: function (el) {},   // once: create SVG, cache nodes on `this`
  enter: function (ctx) {},  // slide becomes active
  step:  function (ctx) {},  // on enter and on every step change
  leave: function (ctx) {},
  tick:  function (ctx, state, live) {}   // every frame while active
};
```

`ctx`: `step`, `t` (seconds on the slide), `ts` (seconds on the step), `dt`, `still` (reduced motion), `el` (the section), `deck`, `stage`.
In `tick`, change `state` for motion on top of the tween and set `live.*` for values the stage reads directly.
Reserved keys in a pose or step: `_dur` (seconds), `_ease` (`inOut`, `out`, `expo`, `soft`), `_arc` (extra distance mid-move).

## Runtime API

`DK.deck.go(slideIndex, step)`, `.next()`, `.prev()`, `.setStep(n)`, `.cur`, `.step`, `.n`, `.stepsOf`, `.scale`, `.reduced`, `.stage`.
`DK.svg(tag, attrs, parent, text)` creates an SVG element. `DK.util`: `clamp`, `lerp`, `smooth`. `DK.ease`. `DK.kit` (see `stage.md`).

## Keys and URL

| Key | Action |
|---|---|
| Right, Space, Enter, PageDown | next step, then next slide |
| Left, Backspace, PageUp | back |
| Down / Up | next / previous slide, skipping steps |
| Home / End | first / last slide |
| Esc or O | overview (arrows and Enter to jump) |
| S | all sources, evidence and assumptions |
| P | presenter window (notes, sources of the slide, next, timer) |
| F | fullscreen |

Click the right part of the stage for next, the left 16 % for back; swipe on touch screens. `#6` opens slide 6, `#6.2` its third step. `?motion=reduce` or `?motion=full` overrides the system setting. The presenter window is the same page with `?presenter=1`, kept in sync over a `BroadcastChannel` named `DK.META.id` (give each deck its own id).

## Sources

```js
DK.SOURCES.S1 = { kind: 'source' | 'proof' | 'assumption', title, rel, calc, note, where, url };
```
`rel` says why the number matters, `calc` shows the arithmetic, `where` says how to find or rebuild it, `note` is a caveat. `DK.KIND` holds the display names and the order of the full list.

## Tools

All start their own local server and need Playwright. They look for it in `PLAYWRIGHT_PATH`, then `playwright`, `@playwright/test`, `playwright-core`. They use installed Chrome or Edge, so no browser download is needed.

```
node tools/shots.cjs out all                 every slide and step + layout audit
node tools/shots.cjs out "3.1 6.3@4000"      chosen slide.step, optional wait in ms
node tools/shots.cjs out all --reduce        reduced-motion stills (fast)
node tools/export.cjs deck.pdf [--steps]     PDF, one page per slide (or per step)
```

If no Playwright is available, ask before installing; `npm i -D playwright-core` in a scratch folder is enough, then point `PLAYWRIGHT_PATH` at it.

## Running and hosting

- Local: `python -m http.server 8765` in the deck folder, or open `index.html` from disk. Embeds such as YouTube need http.
- Hosting: any static host. `vercel.json` and `.vercelignore` are included (`npx vercel deploy --prod`). Linking a folder to Vercel creates `.env.local` and `.vercel/`; keep both out of anything that is shared.
- Deploying publishes the deck. Ask the user before doing it.
