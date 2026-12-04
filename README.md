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

## Desktop app (Mac and Windows)

The desktop app is the same spotONgo in its own window, with the Eos helper built in:
no Node.js, no Terminal window. Show files get their own icon and open with a double-click.
Get it from [Releases](https://github.com/jeffadavis/spotONgo/releases/latest):

| Download | For |
| --- | --- |
| `spotONgo-<version>-mac.dmg` | macOS 13 Ventura or later (Intel and Apple Silicon) |
| `spotONgo-<version>-mac-10.11-and-later.zip` | Older Macs, OS X 10.11 El Capitan or later |
| `spotONgo-<version>-windows-setup.exe` | Windows 10 or later |

- **Same files everywhere.** The desktop app and the browser read and write the same `.spoton` files.
  On an iPad, use the browser version and its Open button.
- **Updates.** Each time the app opens online it checks GitHub, the same as `spotONgo.html` in a
  browser, and downloads a newer show editor and Eos helper. It uses its own certificates, so this
  works on old macOS too. A version that fails to start is set aside and the previous one runs. When a new version of the desktop
  app itself comes out (rare), it shows a message with a Download button.
- **First launch.** The app is not signed with an Apple or Microsoft certificate yet. On a Mac,
  right-click the app and choose Open the first time (on macOS 15 and later, use System Settings >
  Privacy & Security > Open Anyway). On Windows, choose More info > Run anyway.
- **Operator screens.** Help > Operator Screen Addresses lists the addresses to open on phones and iPads.

## Features

- Cue sheet with tracking for character, color, size and intensity per spot
- Command line for fast cue entry with Eos keyboard habits (`A 75 I 3 W nell L DSR`). Press `~` to turn it on,
  `?` for the keys. Leave the action off and it is worked out from what changed (pick up, fade out, bump, swap, iris)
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
| `desktop/` | Desktop app (Electron). Uses `dist/spotONgo.html` and `dist/eos-bridge.js` as they are |

### Desktop releases

1. Run `python3 build.py` so `dist/` is current.
2. Bump `version` in `desktop/package.json`, commit and push.
3. On GitHub, go to Releases > Draft a new release, create the tag `desktop-v<version>` (for example
   `desktop-v1.0.1`) on `main`, and Publish. GitHub Actions builds the Mac, older Mac and Windows
   downloads and attaches them to the release in about 15 minutes. Installed desktop apps then offer it.

Only changes to the desktop wrapper (`desktop/`) need a desktop release. App changes reach desktop
installs through the normal release steps above. To try it locally: `cd desktop && npm install && npm start`.
To redraw the icons: `python3 desktop/build/make-icons.py`.

© Davis Entertainment, LLC
