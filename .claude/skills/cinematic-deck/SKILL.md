---
name: cinematic-deck
description: Build an animated, interactive HTML presentation (pitch deck, keynote, product or research story) as a 16:9 stage with one persistent 3D scene, camera moves instead of slide cuts, step-by-step reveals, sourced numbers and a presenter window. Use when the user asks for a slide deck, pitch deck, HTML or web presentation, animated slides, or "a deck like the DigitalHeat one". Also use to extend or restyle a deck built with this skill, and to study an animation reference and add its techniques to the skill.
---

# Cinematic deck

A deck built with this skill is a plain static site: `index.html`, one CSS file, four JS files, three.js vendored. No build step, no CDN, works from disk and on any static host. The starter in `template/` is a working seven-slide deck; every project starts as a copy of it.

Do not use this skill when the user needs a `.pptx`, a document, or a dashboard.

## The five ideas

Everything else follows from these. When a decision is unclear, come back here.

1. **One world, never cut.** A single 3D scene stays on screen for the whole talk. Slides do not replace each other; the camera moves and things in the world switch on and off. The audience never has to find their place again.
2. **The subject is the hero.** One object that *is* the story (a machine, a building, a molecule, a network, a product) sits at the origin. Every slide is a view of it, a look inside it, or a step back from it.
3. **State, not animation.** The world is a flat list of numbers (`DK.BASE`). A slide lists only the numbers it changes. The runtime tweens from wherever it is to wherever it must go, so any slide can follow any slide, forwards or backwards.
4. **The presenter owns time.** Nothing advances on its own. Steps reveal things in the order the speaker says them. Loops may run, but they hold or repeat and can be explained at any frame.
5. **Every number is accountable.** Each figure carries a label that opens its source, our own evidence, or the assumption behind it. Assumptions look different from facts.

## Workflow

Work in passes. Do not polish a slide before the pass that polishes all of them. Screenshot after every pass (step 7 explains how).

### 0 · Intake
Find out, from the conversation and the project files first, by asking only for what is missing:
- audience, occasion, talk length (about one slide per 40 to 60 seconds);
- the one sentence the audience should repeat afterwards;
- the numbers, and where each comes from;
- brand: name, colours, fonts, tone (if none, derive them, see `references/design.md`);
- presented live, sent as a link, or both.

### 1 · Story before pixels
Write `STORY.md` in the deck folder: one row per slide with **claim** (the title, a full sentence or a sharp phrase, never a topic label), **the one number**, **what the stage does**, **steps**, **speaker note**. Typical arc: hook, problem, idea, why now, how it works, proof, business, scale, how we win, close. 10 to 15 slides. Get the user to agree to the story before building.

### 2 · Design the world
Read `references/stage.md`. Decide:
- the hero object and its two or three visible behaviours (active or idle, output A, output B, opened up);
- the props each slide needs (a source, a destination, a chart drawn in space, a map of many);
- the list of state keys. Every prop gets a 0 to 1 visibility key; every behaviour gets a number.

Replace PART 2 of `js/stage.js`. Keep PART 1 (the kit).

### 3 · Look
Read `references/design.md`. Set the colour tokens at the top of `css/deck.css`: write down what each colour *means* before picking hues. The 3D scene reads the same tokens. Set fonts if the brand has them.

### 4 · Blocking pass (camera only)
Copy `template/` to the project. For every slide write the `<section>` with only kicker and title, and its pose in `js/slides.js`. Screenshot all slides. Fix composition now: where the hero sits, where text will go, which third stays empty. A slide whose text would cover the scene needs a different camera, not a smaller font.

### 5 · Content pass
Add the text, lists, charts and source labels. Register every number in `js/data.js`. Chart data lives in `data.js`, chart drawing in the slide's `build()`. Write the speaker notes into each `<aside class="notes">`.

### 6 · Motion pass
Read `references/motion.md`. Per slide: choose **one** signature move, define the steps, add `tick()` only where something must run. Set `stillT` on every slide that loops. Use the catalogue in `motion.md`; do not invent a new mechanism when an existing one fits.

### 7 · Check
Read `references/qa.md`. Run the screenshot tool and look at every image yourself:

```
node tools/shots.cjs <outDir> all              # every slide and step, plus a layout audit
node tools/shots.cjs <outDir> all --reduce     # the reduced-motion stills
```

The audit finds overflow, overlapping text, tiny text and labels that fell off stage. It cannot judge composition; you must read the screenshots. For a motion feature, capture it mid-flight (short wait, e.g. `"3.0@350"`), not only at rest.

### 8 · Hand over
Update the deck's `README.md` (how to run, keys, what each source label means). Tell the user how to present (`F` fullscreen, `P` presenter window) and what was not verified. Offer `node tools/export.cjs deck.pdf` as a fallback and static hosting (`vercel.json` is included).

## Rules that are not negotiable

- Nothing advances without the presenter. No auto-play between slides or steps.
- One idea per slide; the title states it.
- Body text is never below 19 px on the 1920 x 1080 stage; captions never below 14 px.
- Colour meanings are fixed for the whole deck. No colour is used "because it looks nice here".
- Every figure has a `[S#]`, `[P#]` or `[A#]` label. No number without an entry in `data.js`. Never invent a number or a source.
- Anything that can appear in the 3D scene can also fade out. No object pops.
- Text that states a quantity the scene also shows is derived from the same state value.
- Reduced motion must give a complete, readable deck: moves become cuts, loops rest on a meaningful frame.
- Everything is local. The only network use allowed is an explicit embed the user asked for, and the slide must say so when offline.
- The deck works from `file://` (no `fetch`, no ES modules, no build).

## Where things are

| Read | When |
|---|---|
| `references/design.md` | choosing palette, type, layout, slide archetypes, copy |
| `references/motion.md` | any animation decision; the catalogue of techniques with code pointers |
| `references/stage.md` | building or changing the 3D world, camera grammar, performance |
| `references/engine.md` | HTML attributes, slide definition API, keys, URL parameters, tools, hosting |
| `references/qa.md` | before showing the user anything; lists the failures that actually happened |
| `references/reference-study.md` | the user shares an inspiration link or asks to improve the motion |
| `references/motion-log.md` | what has been learned from which reference, and the backlog |

`template/` is the starter. Its slides are a demo story; each carries a `PATTERNS` caption naming the techniques it shows. Delete the captions (`.pattern`) and the demo story when building a real deck.

## Improving this skill

This skill is meant to get better with every deck and every reference.

- When the user shares an inspiration, follow `references/reference-study.md`: study it, name each technique, decide whether it earns a place, implement it in the template, and record it in `references/motion-log.md`.
- When a deck needed a technique the template lacked, port it back into `template/` in its general form and add it to the catalogue in `references/motion.md`.
- When something went wrong that the checks did not catch, add it to `references/qa.md`.

After changing `template/`, run `node tools/shots.cjs <outDir> all` there and look at the result before relying on it.
