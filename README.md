# BattleTech Board

A browser-based classic BattleTech tabletop board and map editor. It is a shared board, not a rules engine: players handle record sheets, movement, attacks, heat, and damage outside the app.

- **Play / host:** https://bt-map.theboxofwires.com
- **GitHub:** https://github.com/BennyWoolbert/battletech-board
- **GitHub Pages:** https://bennywoolbert.github.io/battletech-board/
- **Map editor:** `/editor.html`

## How to play

### Host a game
1. Use a desktop or laptop. Open the game page and choose **Host a game**.
2. Pick a starting board: blank 30 × 34 map, the bundled sample map, a map file from the editor, or a saved game.
3. Press **Start hosted game**, then **Copy join link** and send it to your players (or give them the 5-character room code).
4. **Keep the host tab open and visible.** Browsers slow down hidden tabs, which can freeze the game for everyone. If the host tab closes, the game ends until you reopen the page and choose **Resume saved game**.

### Join a game
Open the join link, or enter the room code on the game page. Enter your name, then choose **Join as player** or **Spectate**. You pick a free seat (up to 4 players; the host takes seat 1). If you reload or lose connection, the same browser reclaims your seat and pieces automatically. The host can **Release** a seat (the player picks again) or **Kick** it (disconnect and free the seat) in the Players panel.

### On the board
- Drag empty board to pan; mouse wheel or two-finger pinch to zoom.
- **Add piece / Add marker:** enter a name, then tap a hex. Each seat can have 12 pieces and 12 markers, and two pieces can't share a hex.
- Tap a piece or marker to open its details. Owners (and the host) can edit, rotate (`Q` / `E` keys or the popup buttons), move by dragging, and delete. Other players can read but not change it.
- The small square beside a piece shows its movement mode (white walk, black run, red jump, yellow prone) and TMM number. The attack modifier appears only in the popup.
- **Measure** shows hex distance. **Line of sight** highlights the hexes the line crosses and lists terrain and elevation in order; hexes the line only touches at an edge are tinted differently so you can rule on them. The app never decides blocking. Drag either end to re-pick it. Tick **Share with everyone** to show your line to the whole table.
- **Theme** (top bar) switches the look of the page, with 14 to choose from; it is saved per browser. **Climate** (Summer, Spring, Fall, Winter, Desert, Jungle bog) recolours the board only. The host picks it for the whole table, and it is saved in game saves and, if not Summer, in map files.
- **Terrain edit** (host only) paints terrain in the live game. These edits change only this game, never a map file.
- `Esc` clears the current tool.

## Files and saves

- `*.btmap.json`: terrain only, plus an optional `climate` (appearance only); create and edit in the standalone editor (**Save map**). The editor autosaves work in progress and warns before you close with unsaved changes.
- `*.btgame.json`: complete game state (**Save game**, host only). Treat these as private: they contain the seat tokens that let players rejoin.
- The host's browser autosaves the game after every change. After an accidental close, reopen the game page and choose **Resume saved game**. It tries to reuse the same room code and offers a new one if the old code is still held. Clearing the browser's site data erases the autosave, so download a game save now and then.

## Run it locally

Serve the repository root over HTTP (ES modules do not work from `file://`):

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/`. Multiplayer still needs internet access, because PeerJS uses its public signalling server to introduce players; game data then goes directly between browsers.

## Deploying

The site is plain static files with no build step and only relative paths, so it works under `https://<user>.github.io/<repo>/`.

- **GitHub Pages:** `.github/workflows/pages.yml` deploys on every push to `main`. In the repository, open **Settings → Pages** and set the source to **GitHub Actions** (or use *Deploy from a branch* with `main` / root).
- **Container:** `.github/workflows/container.yml` also publishes a multi-architecture image to `ghcr.io/bennywoolbert/battletech-board` on pushes to `main`. The Kubernetes deployment is managed separately through `MyFluxCluster`.

## Development

Requires a current Node.js runtime (built-in `node:test`); Docker only for container builds. No runtime dependencies.

```sh
npm test
```

[`DESIGN.md`](DESIGN.md) is the full product specification. `hex.js`, `mapfile.js`, `state.js` and `tools.js` are DOM-free and unit tested; `render.js`, `input.js`, `ui.js`, `toolcontroller.js`, `painttool.js` and the `main-*.js` files handle the browser; `net.js` is the PeerJS host/client protocol; `storage.js` does autosave and downloads. PeerJS is vendored in `vendor/` (MIT licence included).

## Scope and limitations

- No accounts, combat/rules resolution, dice, chat, fog of war, undo, custom token images, mid-game map swaps, or server-side persistence.
- **Signalling:** the free PeerJS cloud server is shared and occasionally unreliable. Its address is in `js/config.js` (`PEER_OPTIONS`), so a self-hosted `peerjs-server` or TURN server can be swapped in. Networks that isolate devices (some guest Wi-Fi) or strict firewalls can block direct connections.
- **Trust:** seat tokens are a convenience for rejoining, not security; the group is assumed to be friendly.
- **Host loss:** the host tab is authoritative and its closure ends the live room until the host resumes. There is no host migration.
- **Spectators** are not capped in code, but each connected browser adds load on the host, so large crowds are best effort.
- **Live drag** shows the target hex to other players, not the exact pointer position.
- **Offline editor:** after one visit, `sw.js` lets `editor.html` open with no connection. It fetches from the network first and falls back to its cache, so updates still arrive when online; bump `CACHE` in `sw.js` if you ever need to force a reset.
