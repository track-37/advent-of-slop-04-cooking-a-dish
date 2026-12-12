# Peanut butter & honey sandwich

Made for day 4 of [Advent of AI Slop](https://advent-of-slop.quesma.com) — "Cooking a dish".
This dish is the eternal one: a peanut butter and honey sandwich, built in a small white-tiled
kitchen room, on a wooden table, on a plate.

## How it works

- **Tap the peanut butter jar** to pick up the knife. Drag on the plate or on any bread slice to
  spread peanut butter — the smear is painted onto a live canvas texture on the surface, thicker
  where you move slowly.
- **Tap the honey bear** to pick it up. It flies over the plate and pours a continuous stream of
  honey wherever you drag; the pool paints itself with glossy highlights and the odd run.
- **Tap the bread loaf** and click to drop a slice — on the plate, on the stack, or on the table.
  Slices stack, and you can spread or pour on any of them. There is no finish: keep building.
- **Drag the table or the room** to orbit the camera; scroll to zoom. On touch, one finger does
  whatever the selected thing does; drag the background to look around.
- **Clear the table** (bottom right) starts over.

Everything is drawn in code — three.js, no models, no textures, no image or sound files. The
knife scrape, honey plinks, bread thuds and selection pops are synthesised with WebAudio.

## Sources

None. Every mesh, texture and sound on the page is generated procedurally at runtime.

## How it was made

- Model: Qwen 4 (strata), agent: OpenCode, on 2026-12-11/12.
- Tokens for the session (as of the first push): 30,121 in / 34,132 out / 27,150 reasoning /
  3,487,385 cache-read.
- The paint trick: each bread slice top and the plate well carry a `CanvasTexture`; pointer drags
  are raycast onto those planes and stamped as blobs (peanut butter: overlapping tan ellipses and
  scrape streaks; honey: radial amber gradients with a baked highlight). Stacking works because a
  new slice lands on the topmost painted surface under the pointer.
- Lighting lesson from this build: with a bright `RoomEnvironment` IBL, a directional sun's shadows
  vanish unless `scene.environmentIntensity` is kept low (~0.3) — the fill light was drowning the
  shadow map even at 2048².

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/; must pass before a push
```

## Publishing

Push to `main`. The page is served from `https://track-37.github.io/advent-of-slop-04-cooking-a-dish/`.