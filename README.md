# Halcyon GP

An original open-wheel racing game that runs in the browser, built with Three.js. The championship, teams, drivers, sponsors and circuit are all fictional.

- **Single race** against up to 11 AI drivers
- **Two players**, on one screen or each on their own phone
- **Auto drive**: an AI drives your car, and you can take over at any moment
- **Phones as controllers**: scan a code, then pick one of four control presets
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
| `--https` | Also serves `https://` on the next port up, with a self-signed certificate made by `openssl`. Needed for tilt steering. |
| `--port 8080` | Another port (`PORT` works too) |
| `--host 127.0.0.1` | Listen on this computer only. Phones cannot join. |
| `--public https://…` | Address to put in the QR code when the server is behind a proxy |

With npm, put `--` before options: `npm start -- --https`.

`npm run dev` serves the source code to anyone on your network. On a network you do not trust, use `npm start`.

## Play with a phone

1. Put the phone on the same Wi-Fi as the computer.
2. In the game open **Controllers** and scan the code. You can also open the address shown and type the six-character room code.
3. Choose a control preset and turn the phone sideways.

The first phone gets seat 1, the second seat 2. If a phone drops out during a race the game pauses, and the seat is held for ten minutes. **Swap players** in Controllers exchanges the two sides.

| Preset | You do | The car does |
|---|---|---|
| Easy | Swipe to change lane, brake, boost | Steering, throttle, braking for corners |
| Tilt | Tilt to steer. Hold the left half to brake, the right half to boost | Throttle |
| Touch | Steer with one thumb, brake and boost with the other | Throttle |
| Pro | Steering, throttle, brake, gears, DRS, boost | Nothing beyond your assists |

The button at the bottom of the phone screen switches to the next preset, also during a race. The phone's settings have a left-handed layout. In Tilt and Touch the automatic throttle eases off before corners if **Ease off for corners** is on in Race setup, but you still have to brake.

**Tilt needs `--https`.** Browsers only give motion sensor data to secure pages. The certificate is self-signed, so each phone shows a warning once that you have to accept. Without `--https`, steering is by touch.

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
| Reset car (hold 0.7 s) | R | J | D-pad down | Circular arrow |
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

- iPhones do not let web pages vibrate or go full screen. Adding the controller page to the Home Screen removes the browser bars.
- Keeping the phone screen awake also needs `--https`. Without it, turn off auto-lock if the screen dims.
- The phone link is meant for one local network. No STUN or TURN server is used, so the direct link will not cross the internet. When WebRTC is blocked, input goes through the game server instead. The phone shows `direct` or `relay` next to its delay.
- Many keyboards cannot register every key combination, so two players on one keyboard may lose presses. A phone or gamepad for one of them fixes it.
- Every view is drawn separately, so Individual with two phones draws up to four. Two phones share the frame rate, about 30 pictures a second each on a 60 Hz PC. Lower **Quality** in Settings if it stutters.
- There is no online multiplayer.

## Development

`ARCHITECTURE.md` describes the modules. `node tools/e2e.mjs` runs the end-to-end check: it starts the real server and drives a PC page and two emulated phones through pairing, menus, racing, and reconnection. It has two parts, pairing and Shared (`--part=1`), and Individual (`--part=2`). Add `--prod` to test the build. It expects a global Playwright install.

The phone link lives in `src/net/protocol.js` (packets), `src/net/phones.js` (PC side), `src/net/video.js` (phone pictures), `src/controller/link.js` (phone side) and `server/rooms.js` (rooms and relay).

The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the SIL Open Font License.
