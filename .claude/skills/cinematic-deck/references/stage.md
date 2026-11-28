# The 3D stage

`template/js/stage.js` has two parts. **PART 1, the kit**, is reusable as it is. **PART 2, the world**, is the demo scene (a stack of six modules, a source, a destination, a far field). Replace PART 2 with the subject of the deck.

## Designing the world

1. **Pick the hero.** The one object the talk is about, simplified to boxes, cylinders and lines. It must be recognisable in silhouette at 300 px and still interesting at 900 px. Give it 20 to 40 edges, not 2,000 triangles: the look is drawn, not rendered.
2. **Give it visible behaviour.** Two or three things it can do that the story needs: parts light up with activity, a level rises, a door opens, parts separate. Each is one number in `DK.BASE`.
3. **List the props.** For every slide, what else must be in the picture: where the input comes from, where the output goes, the "many of them" shot. Each prop gets a 0 to 1 key. Place props along the X axis (input left, output right) so one elevation shot explains the system.
4. **Decide the far shot.** Most stories end with scale. Build one far field (a map outline, a grid of sites, a city) well away from the origin, lit by its own points, revealed by a count.
5. **Name the anchors.** Every place a label will point at gets a name in `S.project()`.

Units: the hero is about 2 units tall and stands on y = 0 at the origin. The default camera is 9 units away with a 28 degree field of view.

## The state model

```js
DK.BASE = {
  tx, ty, tz, dist, az, el, fov, sx, sy, fogN, fogF,     // camera
  room, grid, wire, glow,                                // look
  hero, heroX, power, outA, outB, open,                  // hero
  src, srcFlow, dst, dstFlow, warm, cloud, toPath,       // props
  field, count, ring                                     // far field
};
```

- Every key is a number, because the runtime linearly interpolates all of them. A switch is 0 or 1 and fades in between.
- `S.apply(state, live, t, dt)` reads the numbers and sets positions, opacities, colours and draw ranges. It never creates objects.
- `live` carries per-frame values a slide computes in `tick()` that are not tweened (an array of activity per module, a level that oscillates). Read it as `live.x != null ? live.x : s.x`.
- Adding a prop: build it as a `Prop` in PART 2, add its key to `BASE` with resting value 0, call `S.thing.alpha(s.thing)` in `apply()`, set `thing: 1` in the slides that need it.

## Camera grammar

`az` and `el` are degrees, `dist` is the distance from the target. `sx`, `sy` shift the picture by a fraction of the stage: positive `sx` moves the scene right, positive `sy` moves it up.

| Shot | Typical numbers | For |
|---|---|---|
| Hero | `az -30, el 8, dist 7.5 to 8.5, sx 0.24` | opening, statement slides |
| Insert | `dist 3.5, fov 30` | a detail while a panel explains it |
| Two-shot | `dist 15 to 16, tx` midway, `sx 0.16` | cause and effect |
| Elevation | `az 0, el 5, fov 24, dist 20, wire 1` | the system diagram; the low field of view flattens it |
| Three-quarter | `az -46, el 9, dist 9 to 10.5` | exploded view, parts with labels |
| Parked | `dist 25, sy -0.27` (or `+0.2`) | chart slides: the scene waits small in a free band |
| Map | `el 38 to 46, dist` 4 x the field radius, `room 0`, fog pushed out | scale |
| Tracking | `tick`: `s.tx += speed * progress` | following a marker along a line |
| Settling orbit | `tick`: `s.az += 12 * (1 - Math.exp(-t / 7))` | the close |

- Consecutive slides should differ in at least two of angle, distance and drawing style, or the move reads as a glitch. They should not differ in everything, or the audience loses the object.
- Keep `el` between 3 and 12 for object shots (eye level reads as "real"), 35 to 46 for maps.
- When zooming out by more than about 10 x, set `fogN`/`fogF` beyond the new distance and `room: 0`, or the floor and fog swallow the picture.

## The kit (PART 1)

| Helper | What it gives you |
|---|---|
| `lineMat(color, widthPx, opacity, dashed)` | fat line material; width is in stage pixels and scales with the canvas |
| `new Segs().box().ring().path().seg().build(mat)` | edges of boxes, rings and polylines as one draw call |
| `solid(color)`, `unlit(color, opacity, additive)` | lit dark surface; flat or glowing surface |
| `boxMesh`, `plane` | positioned meshes |
| `glow(color, size, opacity)` | additive sprite: the stand-in for bloom |
| `new Prop()` + `p.m(material)` + `p.add(object)` + `p.alpha(a)` | a group that fades as one |
| `curveOf(points, radius)`, `arc(a, control, b)` | rounded polyline, or a single bend |
| `tube(points, radius, mat)`, `curveLine(curve, n, mat)` | a pipe; a thin line along a curve |
| `new Flow(curve, n, color, size, square)` + `.update(t, intensity, speed, camPos)` | lights travelling along a curve |
| `mulberry(seed)` | seeded random, so the scene is identical on every load |
| `DK.COL` | the palette as `THREE.Color`, read from the CSS tokens |

Colours: use `DK.COL.accent` and the others, never hex literals, so the CSS tokens stay the single source. Derived tones (`COL.body`, `COL.dim`, `COL.edge`) are computed from the background and brand.

## Pitfalls that cost time

- **Fat lines ignore fog** and `Points`/sprites here are created with `fog: false`. An object you want gone in a far shot must be faded with a key (`hero: 0`), not hidden by fog.
- **Everything must be able to fade.** A material that `apply()` sets every frame has to multiply by its owner's visibility, or it pops back in. The hero's own fade (`ha`) shows the pattern.
- **Transparent surfaces need `depthWrite: false`** (the `unlit` helper does it), and `polygonOffset` on solids keeps edge lines from z-fighting with their faces (`solid` does it).
- **Point sizes are world units** (`sizeAttenuation: true`). When the far field is scaled up or down, scale the sizes with it. Check the far shot at the first and at the last count.
- **Draw order of the room** is fixed with `renderOrder` (wall -3, wash -2.5, floor -2, grid -1). New background planes need one too.
- **`setViewOffset`** is how `sx`/`sy` work. Do not also move the canvas with CSS.
- **Performance.** One renderer, one scene, device pixel ratio capped at 2. Keep under about 150 draw calls: merge edges into one `Segs` per material, reuse geometries, use `Points` for anything counted in hundreds. The headless screenshot tool uses software GL, so slowness there is not a verdict; test on the real machine.
- **No WebGL.** `DK.Stage.init` returns `null` and the deck still works as text and SVG. Do not put information only in the 3D scene.
- **Not included:** post-processing (bloom, depth of field), shadows, textures, glTF models. The look does not need them, and they would break the no-build, works-from-disk rule. If a project truly needs a model, vendor the loader and say so in the README.
