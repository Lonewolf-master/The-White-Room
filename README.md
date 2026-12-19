# STRATAGEM Chess — v0.8.2 Academy Edition

STRATAGEM is an offline-first chess workspace with local bots, LAN challenges, mobile-browser participation, online invitation rooms, a strategy archive, match records and an optional Class Adviser.

## Start on Linux / Pop!_OS

Requirements: Node.js 18 or newer. No npm packages or build step are required.

```bash
chmod +x start.sh
./start.sh
```

Open `http://localhost:4173` in your browser. To use another port:

```bash
PORT=4180 ./start.sh
```

## Start on Windows

Double-click `start.bat`, or run it from Command Prompt. Open `http://localhost:4173`.

## LAN and phone-browser play

1. Connect the laptop and phone to the same normal Wi-Fi router.
2. Run STRATAGEM on the laptop with `./start.sh`.
3. Open the LAN URL printed in the terminal on the phone, for example `http://192.168.1.25:4173`.
4. The phone registers as a browser player. It does not need Node.js.
5. Use Campus Network to see nearby STRATAGEM devices and send challenges.

The router must allow client-to-client traffic. Guest Wi-Fi / AP isolation can block direct LAN play. On Pop!_OS with UFW enabled, allow the helper ports:

```bash
sudo ufw allow 4173/tcp
sudo ufw allow 4174/udp
```

Do not enable router port forwarding for ordinary LAN play.

## Internet invitation links (optional)

Internet invitations need a publicly reachable host. A free Cloudflare Quick Tunnel can be used for temporary testing without opening an inbound router port:

Terminal 1:

```bash
cloudflared tunnel --url http://localhost:4173
```

Copy the generated `https://....trycloudflare.com` URL. Start/restart STRATAGEM with that public base URL configured:

```bash
PUBLIC_BASE_URL=https://YOUR-URL.trycloudflare.com ./start.sh
```

Keep both terminals running. Quick Tunnel URLs are temporary and change when a new tunnel is created. Your laptop and internet connection must remain available. A permanent deployment should use a hosted server and persistent database. Do not expose the app directly through router port forwarding without adding production-grade authentication, rate limits, HTTPS and server-side chess move validation.

## Main features in this release

- **No board on the opening screen:** the academy lobby is shown until a new assessment is created or an unfinished match is resumed.
- **Classroom environment selection:** the general Classroom of the Elite quote collage is the first-run lobby background. Class-specific wallpapers include the supplied Ayanokoji and Arisu images.
- **Sound effects:** move, capture, check, checkmate and undo effects are generated locally with Web Audio. Use SFX in the top bar to toggle them.
- **Spoken adviser:** your selected adviser can speak tactical commentary in the background. Opponent advisers speak received chat messages using the browser/device text-to-speech voice. Use VOICE in the top bar to toggle it. Browser speech voices and their quality vary by device; this is not an official anime voice recording.
- **Character portraits:** the host and opponent portraits appear beside the board when matching character PNGs are supplied. Add them under `assets/characters/` using the exact filenames in `CHARACTER-PORTRAIT-FILES.md`.
- **Appearance:** the application palette also updates the chessboard square colours.
- **Responsive study cards:** the right-side analysis cards have their own scroll container and can be reordered with drag-and-drop or their up/down buttons. On narrow screens, Study tools opens the cards as a separate full-screen workspace.
- **Board controls:** undo, flip, piece collection, save/export, chat, 3D perspective and study tools are in the toolbar above the board. Status and connection indicators are also above the board.
- **Optional 3D perspective:** this is a CSS perspective/depth effect on the normal legal 8×8 chessboard, not a WebGL 3D model or a different ruleset.
- **2v2 Partner Relay (experimental):** four named people form two teams on the standard 8×8 board. The two partners on each team alternate moves for their colour. This first implementation is local/same-device; it is not the four-sided four-player chess variant and does not yet provide four separate remote seats.
- **Class Adviser selection:** choose your character from the profile menu at the right of the top navigation. The portrait and voice identity are sent with LAN/browser/online player details.
- **Match records:** active matches are autosaved locally and can be reviewed, replayed and exported.

## Tests

Run the chess engine regression tests:

```bash
node tests/chess-engine-tests.cjs
```

The test suite covers legal starting moves, pawn movement and captures, piece blocking, king safety, castling, en passant, promotion, checkmate and stalemate.

## Storage and privacy

- Offline match history and preferences are stored in the browser's local storage on that device.
- Online room data is stored by the Node.js helper under `data/`. This folder is intentionally excluded from Git and must be backed up separately if the host's online room records need preserving.
- There is no cloud account or cloud sync for offline-only play.

## Project files

- `index.html` — complete browser UI and chess logic.
- `server.js` — local network helper and optional online-room API.
- `assets/wallpapers/` — supplied academy and character background images.
- `assets/characters/` — create this folder and add your transparent PNG character portraits.
- `CHARACTER-PORTRAIT-FILES.md` — exact filenames and character mapping.
- `DESIGN-SYSTEM.md` — academy visual language and palette documentation.
- `tests/chess-engine-tests.cjs` — executable move-rule tests.


## Version 0.8.3 — match-start visibility fix

This release fixes the assessment lobby remaining visible after starting a match. The lobby's inline `display:block` was not cleared by the earlier body-class toggle. Starting or resuming a match now explicitly hides the lobby and reveals the live game layout. The fresh-load state explicitly hides the game layout until a match begins.

The lobby is also constrained to the available width, with vertical-only scrolling and horizontal overflow containment. No game rules or move-generation code changed in this patch.
# The-White-Room
