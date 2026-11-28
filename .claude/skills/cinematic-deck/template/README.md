# Stage deck

An interactive 16:9 presentation. One 3D scene stays on screen for the whole talk; the camera moves around it from slide to slide.

Everything is local: no build step, no CDN.

## Run it

```
python -m http.server 8765
```

Open <http://localhost:8765> in Chrome or Edge and press `F` for fullscreen. Double-clicking `index.html` works too.

## Controls

| Key | Action |
|---|---|
| `→` `Space` `Enter` `PageDown` | next step, then next slide |
| `←` `Backspace` `PageUp` | back |
| `↓` / `↑` | next / previous slide, skipping steps |
| `Home` / `End` | first / last slide |
| `Esc` or `O` | slide overview (arrows + Enter to jump) |
| `S` | full list of sources, evidence and assumptions |
| `P` | presenter window |
| `F` | fullscreen |

Mouse: click the right part of the stage for next, the left edge for back. Swipe on a touch screen. The dots at the bottom jump to a slide.
Nothing advances on its own. The counter at the bottom right shows `slide / total · step`.

Direct links: `#6` opens slide 6, `#6.2` opens slide 6 at its third step.

## Source labels

Every number carries a small label. Hover, focus or click it to open its card.

| Label | Meaning | Look |
|---|---|---|
| `[S#]` | external source | outlined |
| `[P#]` | our own evidence (measurement, simulation, log) | outlined, second colour |
| `[A#]` | explicit assumption | dashed |

All entries live in `js/data.js`.

## Presenter mode

Press `P`. A second window opens with the speaker notes, the sources used on the current slide, what comes next and a timer.
Keep the deck window on the projector and the presenter window on your laptop screen. Arrow keys work in both.
Allow pop-ups for the page if the window does not open.

## Reduced motion

The deck follows the system setting "reduce motion": camera moves become cuts and loops stop on a representative frame.
`?motion=reduce` or `?motion=full` in the address overrides it.

## Where things are

| File | Holds |
|---|---|
| `index.html` | the slides: text, lists, speaker notes |
| `css/deck.css` | colours and fonts (top of the file), layout per slide (end of the file) |
| `js/data.js` | sources and data series |
| `js/slides.js` | what the camera and the scene do on each slide |
| `js/stage.js` | the 3D scene |
| `js/deck.js` | the engine (navigation, animation, presenter window) |

## Tools

Screenshots of every slide with a layout check, and a PDF export. Both need Playwright (`PLAYWRIGHT_PATH` can point at an existing copy).

```
node tools/shots.cjs shots all
node tools/export.cjs deck.pdf
```

## Hosting

Any static host works. For Vercel: `npx vercel login`, then `npx vercel deploy --prod` in this folder.
Linking the folder creates `.env.local` and `.vercel/`; do not share them.

## Credits

three.js r147 (MIT, `vendor/`). Fonts: Inter, Inter Tight, JetBrains Mono (SIL Open Font License, `assets/fonts/`).
