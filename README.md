# spotONgo

Followspot tracking sheets for ETC Eos productions, by Davis Entertainment, LLC.
Based on the FileMaker solution by Cory Pattak.

spotONgo runs in a web browser with no installs. Show files (`.spoton`) live wherever you keep them,
so every show picks up app updates automatically.

## Download

Get **[spotONgo.zip](dist/spotONgo.zip)** and unzip it. Inside:

| File | What it does |
| --- | --- |
| `spotONgo.html` | The app. Open it in Chrome or Edge. |
| `Start spotONgo (Mac).command` | Double-click to follow Eos live (Mac). |
| `Start spotONgo (Windows).bat` | Double-click to follow Eos live (Windows). |
| `eos-bridge.js` | The helper the Start files run. Keep it in the same folder. |
| `READ ME FIRST.txt` | Setup steps, including the Eos OSC settings. |

Following Eos live needs [Node.js](https://nodejs.org) installed once.

## Features

- Cue sheet with tracking for character, color, size and intensity per spot
- Eos import from ASCII (USITT) or CSV exports, with palette names and color swatches
- Clean and Classic print layouts on letter paper (portrait per spot, landscape master)
- Live Eos follow over OSC (TCP, SLIP) with cue highlight and cue/label pull
- Operator screens for iPad and iPhone served by the helper on the show network
- Read-only Viewer mode for the spot caller
- Shared editing: other computers open the host's address, view the show live, and can switch to Edit
  (optionally behind an edit PIN). The helper keeps the master copy and passes changes to everyone.

## Updates

`spotONgo.html` carries a full copy of the app and checks this repository for a newer version
each time it opens online. The helper does the same when started. Offline, both run the newest
version they already have. Updates never modify show files.

## Building a release

1. Make changes in `src/`. Run `node tests/collab.test.js` if you touched shared editing.
2. Bump `APP_VERSION` in `src/app.html`.
3. Run `python3 build.py`. This writes `dist/` and `version.json`.
4. Commit and push to `main`. Installs pick it up the next time they open online.

| Path | Purpose |
| --- | --- |
| `src/app.html` | The app (single file, no build step needed to run it) |
| `src/launcher.html` | Self-updating wrapper that becomes `dist/spotONgo.html` |
| `src/eos-bridge.src.js` | Eos helper source (OSC/SLIP, WebSocket, operator screen server, self-update) |
| `src/operator.html` | iPad/iPhone operator screen, built into the helper |
| `src/collab.js` | Shared-editing diff/merge core, pasted into the app and the helper (`node tests/collab.test.js` checks the copies match) |
| `src/eos.js`, `src/eoscsv.js` | Eos ASCII and CSV parsers (also embedded in the app) |
| `src/start/` | Start files and read-me for the download package |
| `version.json` | What installs check for updates |

© Davis Entertainment, LLC
