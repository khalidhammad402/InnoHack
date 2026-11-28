# Checks before anyone sees it

Run the tool, then look at every screenshot. The audit catches geometry; only reading the images catches composition.

```
node tools/shots.cjs out all
node tools/shots.cjs out all --reduce
```

## Per slide

- [ ] The title is a claim and fits in two lines.
- [ ] Text does not sit on a busy part of the scene. The hero is fully in frame or cropped on purpose.
- [ ] Nothing touches the bottom 100 px (chrome) or leaves the 110 px side margins.
- [ ] The last step is a complete, calm picture: it is what stays on screen while the speaker talks.
- [ ] Every number has a label, the label opens the right card, and the card says where the number comes from.
- [ ] Colours mean what they mean on every other slide.
- [ ] Labels pinned to the scene do not overlap each other or the object they name, at every step.
- [ ] The reduced-motion still shows the idea of the slide (set `stillT` if it shows an empty moment).

## Whole deck

- [ ] No console errors in either run.
- [ ] Forward through every step, then all the way back: nothing is left visible from another slide, counters show their final values, shared elements land.
- [ ] Jump with the overview from the first slide to the last and back: the camera finds its way without flying through an object (add `_arc` if it does).
- [ ] Opens from disk (`file://`) without errors.
- [ ] Presenter window (`P`): notes for every slide, sources listed, stays in sync.
- [ ] `S` lists every source; no entry is unused, no label points at a missing entry.
- [ ] Looks right at 1280 x 720 and on a phone held sideways (the stage scales as one unit).
- [ ] The story reads from the overview titles alone.

## Motion

Capture a transition mid-flight when you add or change one: go to the previous slide, wait for it to settle, go to the slide, screenshot after 300 to 500 ms. In the tool: `"2.2 3.0@350"`.

- [ ] One signature move per slide.
- [ ] Old content is gone before new content is readable.
- [ ] Nothing advances by itself; loops hold or repeat.
- [ ] Step reveals follow the order of the speaker notes.

## Failures that have happened

Add to this list whenever a check misses something.

| Symptom | Cause | Fix |
|---|---|---|
| The scene runs through the text column | camera was chosen before the layout | re-block the slide: `sx`/`sy`/`dist` until the text area is quiet; park the scene in a free band on chart slides |
| An object floats at the top of a far shot | the hero is still visible from the map camera, and fat lines ignore fog | give it a visibility key and set it to 0 for that slide |
| A number inside a list renders small and grey | a component rule like `.facts span` also matched the `data-count` span | use child selectors for component parts (`.facts li > span`) |
| Exploded parts fly into the headline | spread was tuned at one camera only | tune `open` offsets and the camera together, check at the slide's real pose |
| A label sits on top of a pipe or edge | anchor point too close to geometry | raise the anchor point in `stage.project()` |
| An animation inside a step already ran before the step | CSS animation started when the slide became active | scope it to the step group: no animation without `.on` (see the chart rules in `deck.css`) |
| A long caption at the bottom runs into the key hint | the bottom band is shared with the hint and the dots | keep slide content above y = 980 |
| In reduced motion a bar or marker driven from `tick()` stays at its start value | a leftover CSS transition on an element that is written every frame | give tick-driven elements `transition: none`; the reduced-motion rule switches transitions off entirely |
| The whole stage sits a few pixels to the side | the browser scrolled the stage to a focused or hovered element; a `hidden` box can still scroll | the stage uses `overflow: clip` and resets its scroll; never remove either |
| A QR code or link points to the wrong place when hosted | address was derived for the local network only | derive it from `location` and handle the hosted case (see the DigitalHeat `scan.js`) |
| Git or files in a synced folder got corrupted | a sync tool wrote while the session ended | keep backups of a deck that is not under version control; prefer a git repo outside synced folders |
