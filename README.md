# Halcyon GP

An original open-wheel racing game that runs in the browser, built with Three.js. The championship, teams, drivers, sponsors and circuit are all fictional.

- **Single race** against up to 11 AI drivers
- **Two players**, on one screen or each on their own phone
- **Auto drive**: an AI drives your car, and you can take over at any moment
- **Phones as controllers**: scan a code, pick one of four control presets, steer by turning the phone and feel the road through vibration
- **Streaming View**: turn the PC into a live race broadcast while players watch their own phones

## Run it

Needs Node 20 or newer and a desktop browser with WebGL 2.

```bash
npm install
npm run dev                 # development, http://localhost:5173

npm run build && npm start  # production build
```

| Option | Effect |
|---|---|
| `--port 8080` | Another port (`PORT` works too). The secure address uses the next port up. |
| `--https-port 8443` | Another port for the secure address |
| `--http-only` | No secure address. Motion steering is then unavailable. |
| `--host 127.0.0.1` | Listen on this computer only. Phones cannot join. |
| `--public https://…` | Address to put in the QR code when the server is behind a proxy |

With npm, put `--` before options: `npm start -- --port 8080`.

`npm run dev` serves the source code to anyone on your network. On a network you do not trust, use `npm start`.

## Play with a phone

1. Put the phone on the same Wi-Fi as the computer.
2. In the game open **Controllers** and scan the code. You can also open the address shown and type the six-character room code.
3. The first time, the phone warns about the certificate. In Chrome on Android tap **Advanced**, then **Proceed**. In Safari on iPhone tap **Show Details**, **visit this website**, then **Visit Website**.
4. Hold the phone sideways and choose a control preset. Held upright, it tells you to turn it.

The first phone gets seat 1, the second seat 2. If a phone drops out during a race the game pauses, and the seat is held for ten minutes. **Swap players** in Controllers exchanges the two sides.

| Preset | You do | The car does |
|---|---|---|
| Easy | Swipe or lean to change lane, brake, boost | Steering, throttle, braking for corners |
| Tilt | Turn the phone like a wheel. Hold the left half to brake, the right half to boost | Throttle, braking for corners |
| Touch | Steer with one thumb, brake and boost with the other | Throttle, braking for corners |
| Pro | Steering, throttle, brake, gears, DRS, boost | Nothing beyond your assists |

The button at the bottom of the phone screen switches to the next preset, also during a race. The phone's settings have a left-handed layout. **Brake help** is on for Easy, Tilt and Touch, and off for Pro. It slows the car enough to get round each corner, and braking yourself is quicker. Each preset remembers its own setting. Keyboard and gamepad players find it in Race setup, where it is on at Beginner until you change it.

The first race is set to Beginner. Change it in Race setup, and the game keeps your choice. After a last place the results also offer the same race one level down.

Left alone, **Easy** laps slower than the opponents. Three things make it faster, and each fades again: boost on the straights opens the throttle further, a brake press just before a corner carries more speed through it, and a lane change around a car ahead adds to both.

### Motion steering

Tilt uses it, Pro can use it, and in Easy it changes lanes. Switch it in the phone's settings under **Controls**. Any comfortable angle works, in both landscape directions. The way you hold the phone during the start lights becomes straight ahead, and the crosshair button sets it again with one tap. **Steering** in the settings has sensitivity, dead zone, curve and a live preview.

If motion access is declined, or the phone has no sensors, steering goes to touch and the phone says why.

### Why there is a certificate warning

Browsers give motion sensors only to secure pages, so the game serves `https://` as well as `http://`. It makes the certificate itself, for the addresses of this computer, and keeps it in `.certs`. The private key is never served or committed. No certificate authority knows it, hence the warning. It returns when the computer gets a new address, and once a year.

**Use the plain code** in Controllers avoids the warning. Everything works there except motion steering and keeping the screen awake.

### What each phone can do

| | Chrome on Android | Safari on iPhone |
|---|---|---|
| Motion steering | Yes, on the secure address | Yes, on the secure address. Asks once per visit |
| Vibration | Yes, with strength and an off switch | No. Web pages cannot vibrate an iPhone. Screen-edge pulses show the same events |
| Landscape lock | Locked during a race, free in menus and pause | Cannot be locked. Held upright, the picture is turned, so it is always landscape |
| Full screen | Yes | Add the page to the Home Screen to lose the browser bars |
| Screen stays on | Yes, on the secure address | Yes, on the secure address, from iOS 16.4 |
| Own picture (Individual) | Yes | Yes |

This table follows what the browsers document. Automated tests cover both columns in an emulated phone, not on real devices.

You can feel contact, walls, kerbs, gravel, grass, locking brakes, braking, wheelspin, acceleration, gears, boost, DRS, the start lights, each lap and the finish. Vibration stops in menus, when paused and while the AI drives. The switch is on the phone's pause screen and in its settings under **Feel**, with samples to try. Gamepads rumble for the same events (**Gamepad vibration** in Settings).

**If the phone cannot open the page**, the cause is usually a guest network that isolates devices, or a firewall on the computer. If the computer has several network adapters, Controllers offers **Try another address**.

## Shared and Individual view

Choose in Race setup, Controllers or the pause menu.

- **Shared**: everyone watches the PC, and phones are only controllers.
- **Individual**: each phone also shows its own player's camera, under the controls. The PC shows the main view.

In Individual each player has a **Streaming View** switch, on the phone and on the PC. It works at any time.

| Player 1 | Player 2 | The PC shows |
|---|---|---|
| On | On | Live broadcast, full screen |
| On | Off | Broadcast and player 2 |
| Off | On | Broadcast and player 1 |
| Off | Off | Both players |

The broadcast has its own cameras and director, a timing tower, battle gaps and race news. A player without a working phone picture always keeps a view on the PC.

Individual needs a direct WebRTC link between phone and PC. On networks that block it the phone still works as a controller and says so. The phone's settings show picture size, frame rate and estimated delay.

## Controls

| | Player 1 | Player 2 | Gamepad | Phone |
|---|---|---|---|---|
| Steer | A D | ← → | Left stick, D-pad left and right | Depends on the preset |
| Throttle, brake | W, S | ↑, ↓ | RT, LT | Pads. Press higher for more |
| Gear up, down | E, Q | `.`, `,` | RB, LB | + and − |
| Reverse (hold, when stopped) | S | ↓ | LT | Brake |
| Reset car (hold 0.7 s, then 8 s wait) | R | J | D-pad down | Circular arrow |
| Streaming View | V | K | D-pad up | Streaming View |
| Boost (tap or hold) | Left Shift | Right Shift, Enter | A | Boost |
| DRS | F | `/` | X | DRS, outlined when available |
| Camera | C | M | Y | Camera |
| Look back (hold) | X | N | B | Arrow |
| Auto drive on, off | T | L | View | Wheel |
| Pause | Esc, P | Esc, P | Menu | Pause |

Playing alone you can use either half of the keyboard, plus Space for boost and B to look back. In menus use the arrow keys, Enter and Esc, or a mouse, gamepad or phone.

With automatic gears on (the default) you never need to shift. Short driving tips appear the first time each control is useful. H hides them, and Settings brings them back.

## Limitations

- If the phone page loads over `https://` but never connects, use the plain code. Some browser versions are strict about WebSockets with a self-made certificate.
- The phone link is meant for one local network. No STUN or TURN server is used, so the direct link will not cross the internet. When WebRTC is blocked, input goes through the game server instead. The phone shows `direct` or `relay` next to its delay.
- Many keyboards cannot register every key combination, so two players on one keyboard may lose presses. A phone or gamepad for one of them fixes it.
- Every view is drawn separately, so Individual with two phones draws up to four. Two phones share the frame rate, about 30 pictures a second each on a 60 Hz PC. Lower **Quality** in Settings if it stutters.
- There is no online multiplayer.

## Development

`ARCHITECTURE.md` describes the modules. `node tools/e2e.mjs` runs the end-to-end check: it starts the real server and drives a PC page and emulated phones through pairing, menus, racing, and reconnection. It has three parts that can run side by side: pairing and Shared (`--part=1`), Individual (`--part=2`), and sensors, haptics, orientation and the secure address (`--part=3`). Add `--prod` to test the build. It expects a global Playwright install.

The phone link lives in `src/net/protocol.js` (packets), `src/net/phones.js` (PC side), `src/net/video.js` (phone pictures), `src/controller/link.js` (phone side), `src/controller/motion.js` (sensor fusion), `src/controller/haptics.js` (vibration), `src/controller/frame.js` (orientation) and `server/rooms.js` (rooms and relay).

The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the SIL Open Font License.
