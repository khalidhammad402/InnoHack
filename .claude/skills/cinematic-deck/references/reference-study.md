# Studying a reference

Use this when the user shares something whose motion or look they like and wants the skill to learn from it.

## 1 · Get the material

Try in this order, and stop at the first that gives you the real thing:
1. **Source.** A URL you can fetch, a repo, or an HTML file the user saved. Source tells you exact easings, durations and mechanisms.
2. **A recording or screenshots** the user provides. Read them frame by frame.
3. **A description** from the user of what impressed them.

Some pages cannot be read by a tool: published Claude artifacts, for example, load behind a browser check. Do not try to get around such a check. Say plainly that you could not read it and ask the user for one of:
- the page saved from their browser, or the artifact's code copied into a file;
- a screen recording of the parts they like;
- three sentences on what exactly felt good.

Never describe a reference you could not see. Do not fill the gap with guesses about what it "probably" does.

## 2 · Take it apart

For each thing that moves, write down:

| Question | Example |
|---|---|
| What moves? | each line of the headline |
| From what to what? | from below its own mask to rest |
| How long, how delayed, which easing? | 0.9 s, 60 ms between lines, long ease-out |
| What triggers it? | slide entry |
| What job does it do? | directs reading order |
| What is the mechanism? | overflow-hidden wrapper, transform on the inner span |

Then the same for the whole: how slides hand over, what stays constant, how dense a slide is, what the reference does *not* animate.

In source, look for: `@keyframes`, `transition`, `cubic-bezier`, `animation-delay` and `calc()` stagger, `clip-path`, `mask`, `stroke-dasharray`, `transform`, `requestAnimationFrame`, `IntersectionObserver`, `animate(`, View Transitions, and libraries (GSAP, Motion, three.js, Lottie).

## 3 · Decide what earns a place

A technique goes into the skill only if all three hold:
- it does one of the four jobs of motion (`motion.md`, rule 1);
- it fits the five ideas (`SKILL.md`): one world, presenter owns time, state-driven;
- it works with no build step, from disk, and has a reduced-motion form.

A technique that only looks impressive goes into the backlog in `motion-log.md` with the reason, not into the template.

## 4 · Build it in the template

1. Implement it in `template/` in its general form (a class, an attribute or a kit helper), not as a one-off on a slide.
2. Use it on one demo slide and name it in that slide's `PATTERNS` caption.
3. Add the reduced-motion behaviour.
4. Capture it mid-flight and at rest with `tools/shots.cjs`, and run the full set to make sure nothing else moved.
5. Add an entry to the catalogue in `motion.md` (what it is for, how to use it, constraints) and a row to the timing table if it has a tuned duration.
6. Record it in `motion-log.md`: the reference, what was learned, what was adopted, what was left out and why.

## 5 · Tell the user

Say which techniques you adopted, which you left out and why, and show the demo slide. If the reference could not be read, say that first.
