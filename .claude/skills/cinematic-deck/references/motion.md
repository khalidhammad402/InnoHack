# Motion

How things move in a deck built with this skill, why, and which mechanism to use. Part 1 is the rules, part 2 the timing, part 3 the catalogue of techniques with pointers into `template/`, part 4 what not to do.

## 1 · Rules

1. **Motion has four jobs, and only four.** It takes us somewhere (camera), shows a quantity changing (a bar grows, a tank fills, a number counts), directs attention (a ring, an underline, a reveal in speaking order), or shows a process running (packets travel, a job pauses). If a movement does none of these, remove it. The single exception is the slow ambient sway of the camera, which keeps a still slide alive.
2. **The camera moves; the slides do not.** A slide change is a camera move through one continuous world plus a crossfade of the text. Never a wipe, a flip or a zoom of the slide itself.
3. **One signature move per slide.** The cloud gathering into a pipe. The view exploding. The pull-back to the map. Everything else on that slide is quiet reveals.
4. **Reveal in the order of speech.** Use steps (`data-at`) so that what the speaker has not said yet is not on screen. Within a step, stagger in reading order: top to bottom, left to right, 90 ms apart, at most about twelve items.
5. **Arrive slowly, leave quickly.** Entrances ease out over 0.75 to 1 s; exits ease in over 0.3 to 0.45 s. The old content must be gone before the new content is half in.
6. **Travel direction is real.** Going forward, new content comes from the right and old content leaves to the left; going back, the reverse (`--dir`). The offsets are small (26 px): direction should be felt, not watched.
7. **Text and picture share a number.** When the scene shows 250 sites, the headline counter reads the *same tweened value* in `tick()`. Never animate the two separately.
8. **Time-based, not keyframe-based, for anything that has to stay in sync.** Loops and scripted sequences compute their state from `ctx.t` each frame. That makes them restartable, pausable, identical in reduced-motion mode (`stillT`) and in sync with the 3D scene. CSS animations are for one-shot reveals only.
9. **Follow, do not jump.** Values that react to something (activity bars, glow following a flow) chase their target: `x += (target - x) * Math.min(1, dt * 7)`.
10. **Reduced motion is a first-class version.** Moves become cuts, loops rest on the frame that best explains them, counters show their final value.

## 2 · Timing

Easing tokens (`css/deck.css`) and their JS twins (`DK.ease`):

| Token | Curve | Use |
|---|---|---|
| `--ease` | `cubic-bezier(.2,.7,.2,1)` | default for UI and fades |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` | big type, bars, anything that arrives and settles |
| `--ease-in` | `cubic-bezier(.5,0,.75,0)` | exits only |
| `--ease-io` | `cubic-bezier(.65,0,.35,1)` | things that start and end on screen (a line drawing) |
| `--spring` | `cubic-bezier(.34,1.56,.64,1)` | small markers, rings, chart points. Never text blocks. |
| `DK.ease.inOut` | cubic in-out | camera |
| `DK.ease.out`, `.expo`, `.soft` | cubic out, expo out, smootherstep | counters; snappy landings; gentle scripted moves |

Durations that are tuned and should stay unless there is a reason:

| What | Duration | Starts |
|---|---|---|
| Camera, slide change | 0.95 s x (1 + up to 0.7 for long travel) | at once |
| Camera, step change | 0.85 s | at once |
| Old slide content out | 0.3 to 0.45 s | at once |
| New slide content in (`.rv`) | 0.75 s fade, 0.9 s rise | 0.3 s + `--d` x 90 ms |
| Step content in | 0.7 to 0.8 s | 0.12 s + `--d` x 90 ms |
| Headline words (`.split`) | 1 s each | 0.2 s + word x 55 ms |
| Bars | 0.9 s | 0.5 s + bar x 45 ms |
| Line draws | 1.2 to 1.4 s | 0.7 s (0.15 s inside a step) |
| Count-up | 1.5 s, ease out | 0.35 s |
| Shared element flight | 0.95 s | at once |
| Underline sweep (`.hl`) | 1 s | 1 s |
| Source popover | opens after 90 ms hover, closes after 260 ms | |
| Scripted loop | 7 to 14 s per cycle | |
| Ambient sway | 1.2 degrees azimuth at 0.21 rad/s, 0.3 degrees elevation at 0.17 rad/s | always |
| Opening push-in | distance -0.022 per second, azimuth +0.12 degrees per second, stops after 24 s | |

A long slide (map, close) may set `_dur: 1.8` in its pose.

## 3 · Catalogue

Each entry: what it is for, how to use it, where the code is. "Origin" says whether it comes from the DigitalHeat deck or was added to this skill afterwards.

### Camera and world

**State tween** (origin: DigitalHeat). The basis of everything. `DK.BASE` lists every number; a slide's `pose` and `steps` override some. `deck.js: retarget()` copies the *currently shown* state as the start, so interrupting a move never jumps. Azimuth takes the shortest way round.

**Camera grammar.** Orbit (`az`, `el`, `dist`) around a target (`tx`, `ty`, `tz`), plus `sx`, `sy`, which shift the finished picture on screen without changing perspective. `sx`/`sy` are the layout tool: they put the hero in the right third without turning the camera. See `stage.md` for shot types.

**Slide motion on top of the tween** (`tick(ctx, s)`). Change `s` after the tween: a slow push-in (`s.dist -= t * 0.022`), an orbit that settles (`s.az += 12 * (1 - Math.exp(-t / 7))`), a drift (`s.az += Math.sin(t * 0.16) * 5`), or following a marker (`s.tx += 1.4 * yr`). The runtime keeps this as the start of the next move, so leaving the slide is seamless.

**Auto duration and arc** (added). Moves get longer with travel distance. `_arc: 4` in a pose pulls the camera back by that much mid-move, for a move that would otherwise fly through an object.

**Drawing-style morph** (origin: DigitalHeat). `wire` 0 to 1 dims the lights and brightens the edges: a product shot becomes a diagram in one continuous move.

**Prop fade** (origin: DigitalHeat). Every thing a slide can switch on is a `Prop` whose materials fade together (`stage.js: Prop`). Slides only set `thing: 1`.

**Exploded view** (origin: DigitalHeat). A key (`open`) slides the hero's parts apart; HTML rows pinned to the parts explain them. Template slide 5.

**Particle morph** (origin: DigitalHeat). The same particles are a rising cloud or points along a pipe; `toPath` blends the two layouts. Use it for "this waste becomes that flow". Template slide 2, `stage.js: updateCloud`.

**Flow lights** (origin: DigitalHeat). Sprites travel along a curve, fading in and out at the ends, lifted slightly towards the camera so they sit on top of the tube (`Flow`). Round sprites for a substance, square ones for data packets.

**Pull back to scale** (origin: DigitalHeat). The room fades, fog is pushed out, the camera rises to 40 degrees and a far field of sites appears, revealed in a fixed order by a draw range (`count`). Steps multiply the count; the headline numbers follow. Template slide 6.

**Pointer parallax** (added). The camera leans up to 2.2 degrees towards the pointer, smoothed. Gives depth to a deck viewed as a link. `DK.META.parallax`, 0 switches it off.

### Text and DOM

**Staggered reveal** `.rv` with `style="--d:n"` (origin: DigitalHeat, direction added). Fade and rise, delayed by `n` stagger steps.

**Step reveal** `data-at`, `data-only`, `data-until` (origin: DigitalHeat). Content that belongs to a step.

**Masked word reveal** `.split` (added). Each word of a headline rises out of its own mask, 55 ms apart. For titles only; do not combine with `.rv` on the same element. `deck.js: splitWords`.

**Count-up** `<span data-count>1,026</span>` (added). The text is the final value; the runtime counts to it when the element becomes visible. Decimals and thousands separators follow the text. `data-from`, `data-dur` optional. Use for the one hero number of a slide, not for every figure.

**Shared element** `data-flip="id"` (added). The same id on two consecutive slides makes the element fly from its old place and size to the new one. Use it when a number or a word from one slide becomes an entry on the next: the audience sees that it is the same thing. Constraints: same text in both places; the element itself must not have `.rv` and must not sit inside one. Template slides 2 and 3.

**Underline sweep** `.hl` (added). A line draws under the one phrase that matters, a second after the slide arrives.

**Labels pinned to 3D points** `data-anchor="name"` (origin: DigitalHeat). The runtime projects a world point every frame and writes the transform; labels that leave the stage fade out. Position the label relative to its point with `translate` in CSS (centred above, to the right, etc.).

**Checklist that walks with the steps** `.musts` (origin: DigitalHeat). The slide's `step()` toggles `.on` and `.done` on list items.

**Drawer** `.drawer` (origin: DigitalHeat). Supporting detail that opens on the last step or on a button (`data-step-to="toggle:1:2"`), so it never competes with the main point.

### Charts (SVG, built in `build()`)

**Bars grow** from the baseline with `--i` stagger. **Lines draw** with `pathLength="1"` and a dash offset. **Points pop** with the spring curve. Inside a `data-at` group all three wait for the step. `css/deck.css`, section 4.

**Scrub with a clip** (origin: DigitalHeat, the scheduler slide). Draw the future faint, draw the past solid inside a `<clipPath>` rectangle, and widen the rectangle with time: a cursor sweeps a day. Good for any "watch it happen" time series.

**Flowing stroke** `.run` (origin: DigitalHeat). A dashed stroke whose offset animates forever: something is running through this line.

**Liquid vessel** (origin: DigitalHeat, the business-case slide). Streams fall into a glass; stacked bands rise to the total; a second step drains the costs and what stays is the profit. Heights are computed in `tick()` from `smooth((t - start) / dur)` per stream, so the picture is exact at every frame.

### Scripted sequences

**Timeline in a tick** (origin: DigitalHeat, the workflow demo). One function of `t` decides everything: which screenshot each device shows, which part is ringed, where the cursor is, which packet is on which wire. Use a tiny change detector so the DOM is touched only when a value changes:

```js
set: function (key, val, fn) { if (this.last[key] !== val) { this.last[key] = val; fn(val); } },
tick: function (ctx) {
  var t = ctx.still ? 12 : ctx.t - this.t0, self = this;
  this.set('phase', t < 2.9 ? 0 : t < 5.4 ? 1 : 2, function (p) { /* toggle classes */ });
  var f = (t - 2.0) / 0.9;                                   // a packet's trip from 2.0 s to 2.9 s
  if (f > 0 && f < 1) { var p = wire.getPointAtLength(smooth(f) * len); pk.setAttribute('transform', 'translate(' + p.x + ',' + p.y + ')'); }
}
```

It runs once and holds; a Replay button resets `t0`. In reduced motion it shows the final state.

**Real screens in device frames** (origin: DigitalHeat). `.dev` frames with real screenshots, a ring that lands on the relevant part (spring), a cursor that travels and presses. Far more convincing than drawn mock-ups. Capture the screenshots with a script so they can be regenerated.

**Looping jobs** (origin: DigitalHeat). Several rows with their own duration and pause point cycle forever, phase-shifted; each drives a progress bar, a status word and the matching part of the 3D hero through `live`. Template slide 5.

## 4 · Do not

- Do not advance anything on a timer between slides or steps.
- Do not animate layout properties (`width`, `top`, `margin`). Use `transform` and `opacity`; in SVG, attributes set from a tick are fine.
- Do not put a CSS animation on something whose state also drives the 3D scene. Compute it in `tick()`.
- Do not use the spring curve on text blocks or on the camera.
- Do not stagger more than about twelve items, or the last one arrives after the speaker has moved on.
- Do not add a second signature move to a slide. Split the slide.
- Do not let a loop end on an empty or ambiguous frame; hold on the result.
- Do not write to the DOM every frame when nothing changed.
- Do not rely on hover for anything the presenter needs on stage; hover is for the reader of the link.
