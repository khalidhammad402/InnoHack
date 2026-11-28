# Motion log

What this skill has learned, from where. Newest first. Add an entry for every reference studied and every technique ported back from a deck.

## Pending

**Claude artifact shared by the user, 2026-11-28** (`https://claude.ai/artifact/Cy2d8Vn63CnzCtonA1LSah`)
Not studied. The page loads its content behind a browser check and could not be read by a tool (plain fetch and headless browser both got only the shell). Nothing in this skill comes from it. To study it, the user needs to provide the artifact's code, a saved copy of the page, or a screen recording; then follow `reference-study.md`.

## 2026-11-28 · Added when the skill was created

Not taken from a reference. These are established motion-design techniques, added because the DigitalHeat deck's text and transitions were plainer than its 3D work. Each was implemented in `template/` and checked mid-flight.

| Technique | Where | Why it earned a place |
|---|---|---|
| Masked word reveal (`.split`) | `deck.js: splitWords`, `deck.css` | directs reading order on the one line every slide has |
| Count-up numbers (`data-count`) | `deck.js: counters` | shows a quantity arriving; reserved for the hero number |
| Shared element between slides (`data-flip`) | `deck.js: flipPlay` | proves "this is the same number" across a slide change |
| Direction-aware enter and leave (`--dir`, `.leaving`) | `deck.js: go`, `deck.css` | makes going back feel like going back |
| Travel-scaled camera duration, optional `_arc` | `deck.js: retarget` | long moves no longer feel rushed or clip through objects |
| Pointer parallax | `deck.js: frame` | depth for people who open the link instead of watching the talk |
| Underline sweep (`.hl`) | `deck.css` | attention on one phrase |
| Spring curve for markers | `deck.css: --spring` | small things land with weight; never used on text or camera |
| Film grain | `deck.css: .grain` | hides banding on projectors |
| Palette tokens shared by CSS and WebGL | `stage.js: readPalette`, `color-mix` in CSS | one place to re-theme; verified with a second palette |
| Hero visibility key | `stage.js: apply` | far shots without a stray object |
| Swipe navigation | `deck.js` | the hosted deck on phones |
| Layout audit in the screenshot tool | `tools/shots.cjs` | catches overflow, overlap, small text, lost labels |

## 2026-11-22 · DigitalHeat pitch deck (the origin)

`https://digitalheat-deck.vercel.app` · source in the user's `pitch-deck` folder. 15 slides, one server rack on screen throughout.

Adopted as the foundation of the skill:
- persistent WebGL stage, flat state model, tween from the shown state, shortest-path azimuth;
- camera layout with `setViewOffset` (`sx`, `sy`);
- drawing style: dark solids, fat bright edges, additive glows, a `wire` slider between product shot and diagram;
- `Prop` fade groups, `Flow` lights along curves, particle cloud that gathers into a pipe, exploded view, map with a draw-range count;
- HTML labels pinned to world points;
- step system (`data-at`, `data-only`, `data-until`), staggered `.rv` reveals;
- SVG charts built in `build()`: bars that grow, lines that draw, a clip that scrubs time, a liquid vessel;
- scripted timelines computed from `ctx.t`, with a change detector for DOM writes;
- real screenshots in device frames with rings and a cursor;
- source labels in three kinds, popover cards, full source list;
- overview, presenter window over a BroadcastChannel, hash routing;
- reduced motion with a representative frame per slide (`stillT`);
- 1920 x 1080 stage scaled as one unit, no build, works from disk.

Left in that deck, not generalised (too specific): the YouTube clip player with a licensed-file fallback, the scheduler day simulation, the Switzerland outline, the QR slide that finds the laptop's network address. Read them in the original when a project needs the same thing.

## Backlog

Ideas that may earn a place when a reference or a project calls for them. Each needs the three tests in `reference-study.md`.

- Line-by-line (not word-by-word) masked reveals for paragraphs, with line detection after fonts load.
- SVG shape morphing between two charts with the same number of points.
- A scroll-driven mode for decks embedded in a web page (steps mapped to scroll position).
- View Transitions API as a simpler path for DOM-only decks without a 3D stage.
- Depth of field or bloom. Needs post-processing passes, which the vendored build does not include.
- Sound cues on step changes, off by default.
- A light theme (normal blending, darker accents).
