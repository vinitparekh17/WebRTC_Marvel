# Halcyon GP: architecture and module contracts

An original open-wheel racing game in Three.js. Fictional championship, teams, drivers, sponsors and circuit.
Never use real series, teams, drivers, sponsors, tracks, logos, liveries, or assets/designs from another game.

PC renders the game. Phones are optional gamepads (WebRTC data channel, WebSocket fallback). Modes: single player vs bots, 2-player split screen, auto (AI drives, take over any time).

## Conventions
- Metres, seconds, radians, Y up. Car local: +Z forward, +X LEFT, +Y up. Car origin = on the ground plane, centre of wheelbase. yaw = atan2(dir.x, dir.z).
- Track: `lateral > 0` = right of travel. `curv > 0` = left turn. Player `steer > 0` = right. Main straight runs along +X at z≈325; sea is to the south (+Z), hills to the north (−Z).
- `src/core/track.js` is the only source of geometry truth (`point`, `profile`, `project`, `surfaceAt`, `groundHeight`, wall/kerb/gravel offsets). Walls sit at lateral −wallL / +wallR.
- Quality comes from `quality` (src/core/config.js). Respect it.
- Wheel order: 0 front-left, 1 front-right, 2 rear-left, 3 rear-right. Front track ±0.80, rear ±0.78, axles at z = +1.75 / −1.75, wheel radius 0.36. Car ≈ 5.5 m long, 2.0 m wide, 0.95 m high.

## Modules (one owner each; edit only your own directory)
| Dir | Exports |
|---|---|
| core/ | main.js loop and `window.__game`; track.js; config.js; noise.js. Shared, changed by the lead only |
| track/visual.js | `createTrackVisuals(ctx) -> {ready, update(dt, game)}`: road, kerbs, lines, verge out to the walls, gravel, barriers, fences, gantries, pit building, grandstands and crowd, marshal posts, signage |
| world/index.js | `createWorld(ctx) -> {ready, update(dt, time, views)}`: terrain outside the walls (starts at wall+1 m), vegetation, sea, harbour, town, mountains |
| render/index.js | `createRenderer({canvas,scene,track,quality}) -> {renderer, sun, sunDirection, ready, setSize, render(scene, views, dt, game)}`: sky, clouds, sun, fog, IBL (`scene.environment`), shadows, post, split screen |
| render/cameras.js | `createCameraRig({view,track,cars,scene}) -> {mode, setMode, next, update(dt, game)}`, `MODES` |
| car/index.js | `createCarVisual({...ctx, team, driver, isPlayer}) -> {group, update(car, dt, game), dispose}` |
| physics/index.js | `createCar(...)`, `stepCars(cars, dt, track)` (fixed 120 Hz); car fields as in the stub are the public state |
| ai/index.js | `createDriverAI({car,track,driver,difficulty}) -> {update(dt, cars, race) -> controls}`; also `getRacingLine(track)` -> `{lateral, speed, brake}` typed arrays, length track.N |
| race/index.js | `createRace({cars,track,laps,session}) -> {phase:'grid'|'racing'|'finished', lights 0..5, lightsOut, laps, time, order, step(dt), skipCountdown()}` + per-car `car.timing = {lap, lapTime, lastLap, bestLap, sector, sectors, gapAhead, gapBehind, gapLeader, penalties}`, `race.events` queue `{type, car, time, ...}` |
| fx/index.js | `createFx(ctx) -> {update(dt, game), reset(cars)}`: smoke, dust, sparks, skid marks, debris, heat |
| audio/index.js | `createAudio(ctx) -> {unlock, raceStart, raceStop, update, setPaused, ui(name), setVolume(bus, v)}` all synthesised |
| ui/index.js | `createUI({root,...}) -> {loading, show(screen, game), update(dt, game), setPaused, toast}`: menus, HUD, results |
| net/input.js | `createInput(ctx) -> {update(dt, game), read(inputId) -> {steer,throttle,brake,gearUp,gearDown,drs,boost}, devices}`; keyboard, gamepad, phone |
| controller/ | phone web app; server/ | static + signalling + QR |

Shared visual look: late golden afternoon on a warm coast, sun low in the south-west over the sea (direction ≈ (−0.62, 0.42, 0.66)), physically plausible, no cartoon colour. Tone mapping belongs to render/ (materials stay physically based: asphalt albedo 0.04 to 0.09, grass 0.05 to 0.12, white paint ≤ 0.75).

## Display modes (src/core/display.js, main.js)
- `session.display`: `'shared'` (phones are controllers, everybody watches the PC) or `'individual'` (each phone also shows its own player's camera). `session.players[i].streaming`: per-player Streaming View, switch live with `game.setStreaming(i, on)`.
- `game.views` = PC panes `{kind:'pane'|'broadcast', player, car, camera, rig, rect, index}`; `game.streams` = phone pictures `{kind:'stream', player, ...}`; `game.allViews` = both. `game.viewOf(player)` is the view that player looks at. Arrays are replaced when the layout changes, so never cache them.
- Individual: one pane per player with streaming OFF, plus one broadcast pane if anyone is ON. A player with no live phone picture always keeps a pane.
- input: `hasPicture(inputId)` (phone connected over WebRTC and ready for video), `viewsChanged(game)`. ui: `viewsChanged(game)` rebuilds HUDs.
- render: `gfx.renderStreams(scene, streams, dt, game)` runs BEFORE `gfx.render` in the same task. For each due stream it draws the view and copies it to `view.canvas` (a plain 2D canvas created by render, size from `view.size = [w, h]`, which net sets from the phone's screen), then calls `view.onFrame?.()`. Phones are refreshed in turn to spread the cost.
- net: `view.canvas.captureStream()` goes to the phone as a WebRTC video track on the existing peer connection.
- render/director.js: `createDirector({view, track, scene}) -> {update(dt, game), shot}` chooses car and shot for the broadcast pane; `view.shot = {kind, car, rival, reason, since}` feeds the broadcast graphics.

## Budgets (high, 1080p, mid-range GPU, single view)
Total ≤ 450 draw calls and ≤ 2.5 M triangles. Track 90 calls/600 k, world 90/900 k, each car 18 calls/60 k near with LODs, fx 12 calls. Use InstancedMesh/merged geometry. No per-frame allocation in hot paths.

## Capturing
`node tools/capture.mjs shots.json` (see header of the file). Rendering here is software GL: capture 960x540 while iterating and batch several shots per run. Never `playwright install`, never kill other processes.
