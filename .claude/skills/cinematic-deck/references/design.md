# Design: the visual language

Extracted from the DigitalHeat pitch deck (the deck this skill was built from). The values are the ones that worked on a projector and on a phone.

## The stage

- A fixed **1920 x 1080** canvas, scaled to the window as one unit (`deck.js: fit()`). Every size in CSS is a stage pixel. Never use `vw`, `rem` or media queries inside the deck: layout must be identical on every screen.
- Layers, back to front: WebGL canvas, vignette, film grain, slides (HTML and SVG), chrome (dots, counter), popovers and overlays.
- Margins: **110 px** left and right, **74 px** top. The bottom 100 px belongs to the chrome. Content stays inside x 110 to 1810, y 74 to 980.
- The **vignette** (radial gradient to near-black at the corners) pulls the eye to the centre and hides the canvas edge. The **grain** (SVG noise at 7 % opacity, blend mode overlay) removes gradient banding on projectors and takes the plastic look off flat fills.

## Layout

The scene and the text share one picture. Decide per slide who gets which part.

| Archetype | Text | Scene | Camera hint |
|---|---|---|---|
| Statement | left column, 780 px wide | hero in the right third | `sx: 0.24` |
| Two-shot | left column | hero and a second object, right half | `dist: 16, tx` between them |
| Diagram | title top-left, labels pinned to the scene, one line at the bottom | the whole system, centred | `az: 0, fov: 24, wire: 1` |
| Evidence | facts left, chart right | small, in the free band below | `dist: 25, sy: -0.27` |
| Inside | title top-left, labels pinned to parts | exploded hero, left of centre | `az: -46, open: 1` |
| Scale | facts left, big counter top-right | far field, right two thirds | `el: 42, room: 0` |
| Close | wordmark, title, one line, the ask | the whole system, slow orbit | `dist: 16, sx: 0.18` |

Rules:
- Text never sits on top of a busy part of the scene. Move the camera (`sx`, `sy`, `dist`) until the text area is quiet. If it still is not, add a scrim (`scrim-l`, `scrim-r`, `scrim-b` on the section): a gradient of the background colour, 90 % at the text edge to transparent.
- One column of text per slide. A second block of content is a chart, a list or the scene, not another paragraph.
- Leave one third of the stage empty on statement slides. Emptiness is what makes the hero look important.
- Lists are separated by 1 px lines at 14 % ink, not by bullets or cards. Avoid boxes: the only bordered containers are popovers, the drawer and device frames.

## Type

Three families, each with one job. They are bundled (OFL) so the deck needs no network.

| Role | Family | Use |
|---|---|---|
| Display | Inter Tight 600, tracking -0.025 to -0.03em | titles, big numbers, list headings |
| Text | Inter 400/500 | sentences |
| Mono | JetBrains Mono 500, uppercase, tracking 0.12 to 0.16em | kickers, axis labels, source labels, clocks, units |

Scale on the 1920 stage:

| Element | Size / line-height |
|---|---|
| Title, statement slide | 100 / 1.0 (86 if three lines) |
| Title, content slide (`.title.sm`) | 64 / 1.05 |
| Hero number (`.fact b`, counter) | 84 to 116 / 1.0 |
| List number (`.facts b`) | 46 to 60 |
| Lead sentence | 34 / 1.32, max 660 px wide |
| Punch line | 40 |
| List text | 21 to 28 |
| Kicker | 19 mono |
| Captions, axis ticks | 14 to 15 mono |

- Titles are two lines at most, with `text-wrap: balance`. The second half is the emphasis: wrap it in `<em>`, which is not italic but the brand colour. One emphasis per title.
- Numbers use `font-variant-numeric: tabular-nums` wherever they change.
- Minimum 19 px for anything the audience is meant to read, 14 px for captions.

A different brand font replaces Inter Tight for display only. Keep a neutral sans for text and a mono for labels, or the system loses its three voices.

## Colour

**Every colour has one meaning for the whole deck.** In DigitalHeat: cyan was compute, amber was heat, red was cost or backup heat, bronze was brand and structure. The audience learns the code on slide 3 and reads every later chart without a legend.

Tokens (top of `css/deck.css`; the 3D stage reads the same variables):

| Token | Role |
|---|---|
| `--bg`, `--bg-deep`, `--surface` | the room; a little darker (letterbox, overlays); a little lighter (popovers) |
| `--ink`, `--mut`, `--dim` | text; secondary text; captions and inactive |
| `--brand`, `--brand-hi` | structure (outlines, hairlines, wall wash); the readable brand tone (kickers, `<em>`, list numbers) |
| `--accent`, `--accent-hot` | quantity A; the same, glowing |
| `--accent2` | quantity B |
| `--neg` | cost, loss, risk |
| `--on-accent`, `--on-accent2` | text on a filled accent |

How to derive a palette for a new project:
1. Write the meanings first: "A = …, B = …, negative = …". Two quantities at most. If the story has only one, leave `--accent2` for secondary structure and never fill with it.
2. `--bg`: near-black with a slight tint of the brand hue (lightness 4 to 6 %). Pure black looks like a hole; mid-grey kills the glow.
3. `--ink`: off-white leaning the opposite temperature of the accents (warm ink with a cool accent, or the reverse) at about 95 % lightness.
4. `--accent` and `--accent2`: far apart in hue (complementary or split), similar lightness (65 to 75 %), both at least 7:1 against `--bg`. Check them as glows: additive light looks more saturated than the swatch.
5. `--brand`: the brand hue, dark and desaturated enough to recede (it draws outlines). `--brand-hi`: the same hue at about 65 % lightness for text.
6. `--neg`: a muted red or coral that is clearly neither accent.
7. Screenshot slides 1, 3 and 4 of the starter with the new tokens before building anything.

Verified presets (each was rendered with the starter deck):

```css
/* Ember (the DigitalHeat look): charcoal, bronze structure, amber A, cyan B */
--bg:#0b0c0b; --ink:#f8f4ea; --mut:#b9b3a6; --dim:#807a70; --brand:#935a30; --brand-hi:#e2a06a;
--accent:#ffb35d; --accent-hot:#ff8a3c; --accent2:#7fd6d8; --neg:#d9796f;
--on-accent:#1c1204; --on-accent2:#082021; --bg-deep:#050605; --surface:#151615;

/* Signal: blue-black, steel-blue structure, green A, violet B */
--bg:#0a0d12; --ink:#eef2f6; --mut:#a9b3c0; --dim:#6f7a88; --brand:#2f5d8a; --brand-hi:#7fb2e5;
--accent:#5ad1a0; --accent-hot:#2fe08f; --accent2:#b79cff; --neg:#ff7a6b;
--on-accent:#04170f; --on-accent2:#140b2e; --bg-deep:#05070a; --surface:#131820;
```

The stage is dark-first: glows and light trails are additive, which only works on a dark room. A light theme needs normal blending and darker accents; treat it as a redesign, not a token swap.

## Drawing style of the 3D scene

- Objects are **dark solids with thin bright edges**. The edge lines carry the form; the lit surfaces only give volume.
- Two styles, one slider (`wire`): **0** = lit, materials, brand-coloured edges (product shot); **1** = lights down, edges in ink white, slightly thicker (engineering diagram). Use the diagram style whenever labels explain parts.
- Light is information: a lamp, a trace, a glow or a travelling point of light always means something is running or flowing. Nothing glows for decoration.
- The room is a floor with a soft pool of light, a faint grid, a back wall with two hairlines, and a wash of brand colour. It disappears (`room: 0`) for map-scale shots.

## Copy

- Titles are claims: "Payback in 3.7 years", not "Financials". Reading only the titles in the overview should tell the whole story.
- One number per slide gets the big size. Others are supporting and smaller.
- A sentence per line of thought. Cut every word that is not needed to say it out loud.
- Kickers name the section in two or three words: "The problem", "Proof", "Go to market".
- Say what a number is *of* and *per what*: "CHF 319k per rack per year".
- Mark estimates in the copy as well as with the label: "our plan, not a forecast".
- Speaker notes are written as speech, in quotes, one paragraph per step, starting with "Next:" for every step after the first. Add the honest caveat the speaker should give if asked.

## Honest numbers

Three kinds of label, visually distinct:

| Label | Meaning | Look |
|---|---|---|
| `[S#]` | external source | brand-hi outline |
| `[P#]` | our own evidence: measurement, simulation, log | accent2 outline |
| `[A#]` | explicit assumption | accent, dashed, tinted fill |

Hover, focus or click opens a card: title, why it matters, the calculation if there is one, where to find or rebuild it, link. `S` opens the full list. The presenter window shows the sources of the current slide. This is what makes a jury trust the deck; do not skip it to save time.
