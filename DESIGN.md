# BattleTech Tabletop Board — Design Specification

Audience: Claude Code (implementing agent) and the human reviewer.
Status: all product decisions below are LOCKED unless listed under "Assumptions to confirm" (section 16).

---

## 1. Goal

A browser-based virtual gameboard for **classic BattleTech** (hex map, mechs as tokens). It is a *board*, not a game engine: think "Google Drawings for BattleTech".

- Two or more people share one live board. One person hosts; the host's browser is the server.
- Mech stats, damage, movement costs, to-hit math and firing resolution are handled by the players outside the app (record sheets). The app does none of it.
- Hosted as static files on GitHub Pages. No backend we operate.

### Non-goals (do NOT build)

Mech variant/stat databases, movement point calculation, firing/to-hit calculation, heat tracking, damage tracking, undo, chat, fog of war, custom token images, reloading a different map mid-game, user accounts, any server we have to run.

---

## 2. Locked decisions (summary)

| Topic | Decision |
|---|---|
| Rules system | Classic BattleTech, flat-top hexes |
| Board size | Default **30 columns x 34 rows** (2x2 grid of standard 15x17 mapsheets). Map files store their own width/height (allow 1–60 each). Mapsheet borders drawn every 15 columns / 17 rows |
| Hosting | Static site on GitHub Pages; plain JS ES modules, no build step |
| Networking | WebRTC via **PeerJS**, host browser is authoritative. PeerJS library vendored into the repo (no CDN) |
| Roles | Host, up to **4 player seats**, unlimited spectators |
| Ownership | Players move/edit/delete only their own pieces and markers; host can move/edit/delete anything |
| Terrain | One terrain type per hex + independent elevation 0–5 (see 5.1) |
| Map editing | Standalone browser map editor (`editor.html`) saving/loading map files; host also has terrain tools in a live game |
| Map vs game state | Map files = terrain only. Game save = everything including the map. In-game terrain edits live only in the game state and are never written back to map files |
| Persistence | Host autosaves to `localStorage`; manual file download of map and game saves |
| Devices | Host must use a desktop/laptop. Players and spectators: desktop, tablet, phone (touch supported) |

---

## 3. Architecture

**One repository, one GitHub Pages site, two entry pages** that share modules, with a link in each header to the other:

- `index.html` — the game board (lobby, host/join, live board).
- `editor.html` — the standalone map editor (no networking, no PeerJS loaded).

Rationale: hex math, terrain definitions, rendering and the painting tools are shared by both pages; separate repos would duplicate them.

**Offline behaviour of the editor:** `editor.html` makes no network requests after its files are loaded. Once the page is open, painting and downloading map files keep working if the connection drops. (Optional Stage 7 task: a small service worker so the editor can also be *opened* with no connection after a first visit.)

**Constraints**
- Vanilla JS, ES modules (`<script type="module">`), no bundler, no npm runtime dependencies, no framework. All paths relative so the site works under `https://<user>.github.io/<repo>/`.
- PeerJS minified file committed at `vendor/peerjs.min.js` with its MIT license file beside it.
- Include an empty `.nojekyll` file.
- Rendering: HTML5 Canvas 2D. UI chrome: plain DOM + CSS. All user text is inserted with `textContent` / canvas `fillText`, never `innerHTML`.
- Keep each module under roughly 500 lines. Commit after each stage.

### Repository layout

```
/
  index.html            game page
  editor.html           map editor page
  README.md             setup, deployment, how to play (written for non-developers)
  DESIGN.md             this file
  .nojekyll
  css/
    style.css
  js/
    config.js           constants (limits, colours, signalling options)
    hex.js              hex math, coordinate conversions, labels, distance, line walk
    terrain.js          terrain type definitions, colours, patterns, rule notes
    render.js           canvas renderer: static terrain layer + dynamic layer, pan/zoom
    input.js            pointer events: mouse/touch/pen, pan, pinch, drag, hit testing
    mapfile.js          map file schema, validate(), serialize(), parse()
    mapeditor.js        painting tools (shared by editor.html and host-in-game)
    state.js            game state, action reducer, permissions, snapshot/restore
    pieces.js           piece + marker helpers, TMM squares, modifier defaults
    tools.js            measure tool, line-of-sight tool, results panel
    net.js              PeerJS host/client, protocol, reconnect, live drag
    storage.js          localStorage autosave/resume, file download/upload helpers
    ui.js               lobby, toolbars, seat panel, popups, toasts
    main-game.js        entry point for index.html
    main-editor.js      entry point for editor.html
  vendor/
    peerjs.min.js
    PEERJS-LICENSE
  test/
    hex.test.js         node:test unit tests (no dependencies)
    mapfile.test.js
    state.test.js
    los.test.js
  samples/
    sample-map.btmap.json
```

---

## 4. Coordinates, grid and labels

- Hexes are **flat-top**. Columns are numbered 1..width left to right, rows 1..height top to bottom.
- Label format `CCRR`, zero padded, e.g. column 1 row 1 = `0101`, bottom-right of the default map = `3034`.
- Official-mapsheet layout: **even-numbered columns are shifted down half a hex.** Internally use 0-based `{col,row}` (odd-q style) plus axial/cube coordinates for math. Isolate the offset convention in `hex.js` so it can be flipped in one place.
- `hex.js` exports at least: `toCube`, `fromCube`, `neighbors`, `distance` (hex distance), `hexToPixel`, `pixelToHex`, `label`, `lineHexes`.
- Draw heavier border lines between mapsheets (every 15 columns, every 17 rows). Coordinates are drawn small in each hex (toggleable; default on).
- Facing is an integer 0–5: 0 = pointing at the top (north) edge, increasing clockwise in 60 degree steps.

---

## 5. Data model

### 5.1 Hex

Every hex has:

| Field | Type | Rule |
|---|---|---|
| `t` | terrain code | one of `clear`, `rough`, `lightWoods`, `heavyWoods`, `water1`, `water2`, `building` |
| `e` | integer | elevation 0–5, independent of terrain. Water, woods, rough and buildings may sit at any elevation (e.g. a mountain-top lake) |
| `bh` | integer 1–5 | building height in levels; only when `t = building` |
| `cf` | integer >= 0 | building construction factor (health); free number, editor default 40; only when `t = building` |

Defaults: `t = clear`, `e = 0`. `water1` / `water2` mean depth 1 / depth 2.
In game state each building hex additionally tracks `cfMax` (initial value) so the UI can show `current/max`.

### 5.2 Map file (`*.btmap.json`)

Terrain only. Sparse: only non-default hexes are listed.

```json
{
  "format": "btmap",
  "version": 1,
  "name": "Highland Lake",
  "width": 30,
  "height": 34,
  "sheet": { "cols": 15, "rows": 17 },
  "hexes": [
    { "c": 0, "r": 0, "t": "lightWoods", "e": 2 },
    { "c": 4, "r": 7, "t": "building", "e": 0, "bh": 3, "cf": 40 },
    { "c": 9, "r": 9, "t": "water2", "e": 4 }
  ]
}
```

`c`, `r` are 0-based. `mapfile.js` `validate()` must reject: wrong `format`, unknown version, out-of-range dimensions, out-of-bounds hexes, unknown terrain, elevation outside 0–5, building fields on non-buildings, `bh` outside 1–5. Return human-readable errors. Unknown extra fields are ignored. Maximum file size 1 MB.

### 5.3 Game state (authoritative on host)

```json
{
  "format": "btgame",
  "version": 1,
  "roomCode": "K7M2Q",
  "seq": 0,
  "map": { "...same shape as the map file, plus cfMax on buildings..." },
  "seats": [
    { "seat": 1, "color": "#0072B2", "playerName": "Alex", "token": "<secret>", "connected": true }
  ],
  "pieces": [
    {
      "id": "p12", "seat": 1, "name": "Atlas AS7-D",
      "c": 10, "r": 12, "facing": 2,
      "mode": "walk", "tmm": 1, "attackMod": 1
    }
  ],
  "markers": [
    { "id": "m3", "seat": 2, "name": "Minefield", "description": "Conventional, density 20", "c": 4, "r": 5 }
  ],
  "counters": { "piece": 12, "marker": 3 }
}
```

- `mode` is one of `none`, `walk`, `run`, `jump`, `prone`.
- `tmm` is an integer (allow -2..9, default 0).
- `attackMod` auto-fills from `mode` when mode changes (`none` 0, `walk` +1, `run` +2, `jump` +3, `prone` +2) and the owner can overwrite it freely.
- Piece `name` max 24 chars. Marker `name` max 24 chars, `description` max 500 chars.
- Limits per seat (constants in `config.js`): **12 pieces and 12 markers**.
- Occupancy: **no two pieces may share a hex.** Markers also may not share a hex with another marker. A marker may share a hex with a piece (see 6.4).

---

## 6. Rendering and visuals

### 6.1 Terrain look (must be distinguishable without colour)

Layer order per hex: elevation tan fill -> terrain tint -> terrain pattern -> border -> labels.

- **Elevation fill** (tan, light to dark): 0 `#F3E9D2`, 1 `#E6D3A8`, 2 `#D6BC85`, 3 `#C3A263`, 4 `#A98445`, 5 `#8A6A31`. The elevation number is also printed in the hex (omit the number at elevation 0).
- **Terrain overlay** (semi-transparent tint + pattern):
  - Clear: no tint, no pattern.
  - Rough: grey-brown tint, **dot/stipple** pattern.
  - Light woods: light green tint, **sparse diagonal hatch** (one direction).
  - Heavy woods: dark green tint, **dense cross-hatch**.
  - Water depth 1: light blue tint, **thin horizontal wave lines**; depth 2: darker blue, **double-density wave lines**. Print the depth number.
  - Building: grey tint, **square grid/brick** pattern. Print height and `CF` (e.g. `H3 CF 40/40`).
- Patterns are drawn as cached canvas patterns; a **"Patterns" toggle** (default on) lets users turn them off. A **legend** panel lists all terrain types with swatches.
- Terrain palette should remain distinguishable for the common forms of colour blindness; pattern is the primary cue, colour secondary.

### 6.2 Pieces

- A token is a filled circle (radius ~ 0.42 hex) in the **seat colour** with a high-contrast outline, the piece **name** drawn below/over it (always visible, auto-contrast text with a halo), and a **facing arrow** pointing at the facing edge.
- **TMM indicator**: a small square drawn at a fixed offset (upper right) *next to* the token, always visible. Colour by mode: **walk = white, run = black, jump = red, prone = yellow**, `none` = no square. The TMM number is printed inside the square, text colour auto-contrast.
- The attack modifier is **not** drawn on the board; it only appears in the click popup.

### 6.3 Seat colours

Seat 1 `#0072B2` (blue), seat 2 `#D55E00` (vermillion), seat 3 `#009E73` (green), seat 4 `#CC79A7` (pink). Fixed per seat. (Okabe-Ito colour-blind-safe subset; seat number is also shown on the token's outline label or popup.)

### 6.4 Markers

General-purpose markers snap to hex centers, are drawn as a **diamond** in the owner's seat colour, **always show their display name**, and show their **description when clicked** (popup). They have no facing, TMM or modifiers. Same permissions as pieces (owner creates/moves/edits/deletes; host can do all). If a marker shares a hex with a piece, draw the marker smaller at the hex's lower-right so both stay visible.

### 6.5 Performance

- Static layer (terrain, patterns, labels, borders) rendered to an offscreen canvas, redrawn only when the map, zoom, or toggles change.
- Dynamic layer (pieces, markers, tool overlays, selection) redrawn through `requestAnimationFrame` with a dirty flag.
- Respect `devicePixelRatio`. Zoom range roughly 0.3x–3x, centered on pointer/pinch midpoint. 1,020 hexes must stay smooth on a mid-range tablet.

---

## 7. Input and UI

### 7.1 Pointer handling (`input.js`)

Use Pointer Events for mouse, touch and pen. Canvas has `touch-action: none`.

- Drag on empty board = pan. Mouse wheel / two-finger pinch = zoom.
- Press on an owned piece/marker and drag = move it (snaps to nearest hex centre on release; shows a ghost at the target hex while dragging). Dropping on an occupied hex is rejected and the item returns to its origin with a short toast.
- Tap/click an item = select it and open its popup. Tap empty board = deselect.
- Non-owners (and spectators) can select/click items to read the popup but cannot drag or edit.
- Minimum hit target 44 px for all buttons; pieces get an enlarged invisible hit radius on touch.

### 7.2 Layout

- Top bar: site title, link to the other page (Editor / Game), room code + "Copy join link", role (Host / Seat N / Spectator), connection status.
- Left toolbar: Select/Move, Measure, Line of Sight, Add Piece, Add Marker, (host only) Terrain Edit.
- Right panel (collapsible; becomes a bottom sheet on narrow screens): seats and players, legend, LOS results list.
- Popup: floating card on desktop, bottom sheet on phone.

### 7.3 Piece popup

Shows: name (editable by owner/host), owner seat/player, coordinates `CCRR`, terrain, elevation, building height and CF if a building, and the **woods note**:

- Light woods: "Light Woods: +1 defense (target-number modifier)"
- Heavy woods: "Heavy Woods: +2 defense (target-number modifier)"

(Text strings live in `terrain.js` so the wording can be adjusted.) Editable fields (owner/host): movement mode selector (4 modes + none), TMM number, attack modifier (auto-filled on mode change, overwritable), facing rotate left/right buttons (plus `Q`/`E` keys on desktop), Delete button.

### 7.4 Marker popup

Name, description (editable by owner/host), coordinates, terrain/elevation of its hex, Delete.

### 7.5 Adding things

"Add Piece" / "Add Marker" -> prompts for a name (and marker description), then places the item on the hex the user taps next (placement mode). Piece defaults: facing 0, mode `none`, tmm 0, attackMod 0. Enforce the per-seat limits.

---

## 8. Measure and line-of-sight tools

Both tools are available to **everyone including spectators**. Results are **private to the user** by default; a **"Share" toggle** broadcasts the current overlay (in the user's seat colour or neutral grey for spectators) to all participants until cleared. These tools do not touch game state and are not saved.

- **Pick points:** tap/click hex A, then hex B (tapping a piece/marker uses its hex). Either end can be re-picked by dragging its handle.
- **Measure:** draws a line between hex centres and displays the **hex distance** (integer, via cube coordinates).
- **Line of sight:** draws the **straight line from the centre of A to the centre of B** and highlights every hex the line crosses.
  - Compute the crossed set twice, nudging the line by a tiny epsilon to each side. Hexes in both sets = **crossed** (solid highlight). Hexes in only one set = **edge/vertex ambiguous** (different tint). Official rule (Total Warfare, "LOS Exactly Between Two Hexes"): the player controlling the target decides which of the two hexes lies along the LOS, and that choice holds for all attacks between the two units that turn. The app shows both and leaves the choice to the players.
  - Side panel lists the hexes in order from A to B with: label, terrain, elevation, building height; plus A and B's elevations. **The app does not decide blocking or modifiers**, it only lists.
- `lineHexes` and the crossed/ambiguous logic must be unit tested (horizontal, vertical, 60-degree diagonal that runs exactly along edges, A = B, adjacent hexes).

---

## 9. Networking (`net.js`)

### 9.1 Topology and rooms

- Host creates a PeerJS `Peer` with id `btbrd-<CODE>`, where `<CODE>` is 5 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no look-alikes). Clients connect with `peer.connect('btbrd-' + CODE)`.
- Join link: `location.origin + location.pathname + '#' + CODE`. Opening a link with a hash pre-fills the join form.
- Signalling uses the default PeerJS cloud server; put the peer options (host/port/path/ICE servers) in `config.js` so a self-hosted signalling server or TURN can be swapped in later. Game traffic runs peer-to-peer (WebRTC data channels, reliable/ordered).

### 9.2 Roles and seats

- On joining, a client sends `hello { name, token? }`. If `token` matches a seat, that seat is reclaimed (reconnect). Otherwise the host replies with the free seats and the client chooses a seat or "Spectate".
- The host is a normal participant: auto-assigned seat 1, may release it.
- Seat tokens are random strings kept in the client's `localStorage` (key per room code). This is a convenience for rejoining, not security; the group is trusted.
- A disconnected player's seat and pieces are held until the host releases the seat or the player returns. Latest connection with a token wins.

### 9.3 Authority and messages

Clients send **requests**; the host validates (shape, types, bounds, permission, limits, occupancy), applies via the reducer in `state.js`, increments `seq`, and broadcasts the resulting **action** to everyone including the requester. Clients never mutate state locally except by applying broadcast actions (optimistic drag preview excepted).

Message types (all JSON, each with a `type` field; the first build used `t` but `type` is what the code and saves use):

- Session: `hello`, `welcome` (includes full snapshot + your role/seat), `seatClaim`, `seatRelease`, `seatUpdate`, `kick` (host), `ping`/`pong` every 5 s.
- Actions: `pieceAdd`, `pieceUpdate` (partial fields), `pieceMove`, `pieceRemove`, `markerAdd`, `markerUpdate`, `markerMove`, `markerRemove`, `terrainSet` (batch of hex changes, host only), `buildingCf` (host only), `playerName`.
- Ephemeral (not stored, not sequenced): `drag { id, c, r, x, y }` throttled to ~20/s while dragging; `toolShare { kind, a, b, hexes }` and `toolClear`.
- Recovery: if a client sees a `seq` gap it sends `resync` and the host replies with a full snapshot.

### 9.4 Permission matrix (enforced on host)

| Action | Spectator | Player (own seat) | Player (other's item) | Host |
|---|---|---|---|---|
| Read everything | yes | yes | yes | yes |
| Add/move/edit/delete pieces & markers | no | own only | no | all |
| Change terrain / building CF | no | no | no | yes |
| Use measure / LOS (private or shared) | yes | yes | yes | yes |
| Release/kick seats, load/save game | no | no | no | yes |

### 9.5 Connection handling

- Status indicator (connecting / connected / reconnecting / host lost). Clients auto-retry with backoff. If the host disappears, show a banner; the game remains on the host's disk (section 10).
- The host's tab must stay open and visible: browsers throttle hidden tabs. Show a persistent hint on the host's screen ("Keep this tab open. Don't minimise or switch to a phone").
- Display a clear error for common failures: room not found, room full for seats (spectate instead), signalling unreachable.

---

## 10. Persistence (`storage.js`)

### 10.1 Host autosave

- After every state change, debounce (500 ms) and write the full game state to `localStorage` key `btbrd.game.v1`. Handle quota errors with a visible warning ("Autosave failed - please download a game save").
- On loading `index.html` as host, if an autosave exists, offer **Resume saved game / Start new / Discard**. Resuming restores state and **tries to reclaim the same room code** (retry `Peer` creation for about 15 s if the id is still held by the signalling server; if it cannot be reclaimed, offer a new code and tell players).
- `localStorage` is used instead of cookies because a full state exceeds cookie size limits. Clearing site data erases it, so the manual download stays as backup. Add a `beforeunload` warning for the host while a game is live.

### 10.2 Files

- **Map file** `*.btmap.json` (editor "Save map"; host loads one when starting a new game).
- **Game save** `*.btgame.json` (host "Save game"; host can load one when starting a room). Contains the entire state of 5.3 including the map, but **no seat tokens, player names or connection flags**: seats load free and players reclaim them (decision, issue 18). Only the host browser's own autosave (`localStorage`) keeps tokens, so a resumed room reconnects players automatically.
- Download via `Blob` + temporary `<a download>`. Load via `<input type="file">` plus drag-and-drop on the lobby/editor page. Always run `validate()` and show errors; never trust file contents.
- Starting a new room offers: **Blank 30x34 map**, **Load map file**, **Bundled sample map**, **Load game save**. After the room starts, the map cannot be swapped.

### 10.3 Editor autosave

`editor.html` autosaves the work-in-progress map to `localStorage` key `btbrd.editor.v1` and warns on `beforeunload` if there are changes since the last file download.

---

## 11. Map editor (`mapeditor.js`, used by `editor.html` and by the host in a live game)

Tools:

1. **Paint terrain**: choose a terrain type; click/drag to paint. Building: choose height 1–5 and CF (free number, default 40) before painting.
2. **Set elevation**: choose 0–5; click/drag to paint elevation without changing terrain. Mode toggle: "terrain only / elevation only / both".
3. **Erase** (reset to clear, elevation 0).
4. **Fill** (flood fill contiguous hexes with the same terrain+elevation).
5. **Rectangle fill** (drag two corners in hex space).
6. **Eyedropper** (pick terrain/elevation from a hex).

Editor-page-only: map name, width/height inputs (with a confirm before shrinking), New / Save to file / Load from file. Live legend and hex info under the cursor (label, terrain, elevation).

In a live game the same tools appear for the **host only**, applying `terrainSet` batches (one batch per stroke). Buildings' **current CF** is editable by the host in the hex/piece popup. Changes affect only the game state. No save-back-to-map-file option exists.

Not included: undo/redo (see Assumptions).

---

## 12. Security and robustness notes

- Trusted-group app; no authentication beyond seat tokens. Still validate every incoming message and file on the host/in `mapfile.js`; ignore malformed input and cap message size (e.g. 256 KB; snapshots excepted but bounded by the 1 MB map limit).
- Never use `innerHTML` with user-supplied text. Truncate names/descriptions to their limits on the host.
- Basic rate limit on the host (drop bursts above ~60 messages/s from one peer).

---

## 13. Testing

- Unit tests with Node's built-in runner (`node --test`, no dependencies): hex math and distance, `pixelToHex`/`hexToPixel` round-trip for every hex of a 30x34 map, label formatting, `lineHexes` edge cases, `mapfile` validate/serialize/parse round-trip and rejection cases, reducer permission and occupancy rules, attackMod auto-fill.
- Manual / browser-automation tests (Playwright or similar) for UI and networking: two or three browser contexts (host, player, spectator) on localhost with internet access for PeerJS signalling.
- Each stage below ends with acceptance checks that must pass before moving on. Commit per stage.

---

## 14. Staged build plan with acceptance checks

### Stage 0 — Scaffold
Create repo layout, `config.js`, vendor PeerJS + license, `.nojekyll`, basic `index.html` / `editor.html` shells with the cross-links, `README.md` skeleton, `node --test` wired.
**Accept:** both pages load locally via any static server with no console errors; `node --test` runs.

### Stage 1 — Grid and terrain rendering
`hex.js`, `terrain.js`, `render.js`, `input.js` (pan/zoom only). Draw a 30x34 hex board with labels, sheet borders, elevation tans/numbers, all terrain patterns, legend, Patterns toggle.
**Accept:** hex unit tests pass; every hex label matches `CCRR`; sheet borders fall after column 15 and row 17; board pans/zooms with mouse and with touch pinch; legend and patterns render; each terrain type is distinguishable in greyscale.

### Stage 2 — Map editor and map files
`mapfile.js`, `mapeditor.js`, `main-editor.js`. All tools in section 11, save/load, validation, editor autosave.
**Accept:** paint all terrain types at elevations 0–5 (including water on a hill); building height/CF stored; save, reload the page, load the file -> identical map; invalid files rejected with readable errors; with the network disabled after page load, editing and downloading still work; fill and rectangle tools correct on borders and map edges.

### Stage 3 — State, pieces and markers (single-user local mode)
`state.js` reducer/actions, `pieces.js`, popups, TMM squares, add/move/rotate/delete, per-seat limits, occupancy rule, marker behaviour. In this stage "local mode" lets one user act as host with all seats for testing.
**Accept:** reducer tests pass; names always visible; TMM square colour/number correct for each mode and updates immediately; attackMod hidden on board, shown in popup, auto-fills and overwrites correctly; facing rotates through all six sides; stacking two pieces is rejected; marker + piece may share a hex; woods popup note shows correct +1/+2; touch drag works on a tablet/emulator.

### Stage 4 — Measure and line-of-sight tools
`tools.js`, results panel.
**Accept:** `los.test.js` passes; measure shows the correct hex distance for several known pairs; LOS highlights crossed hexes, marks edge-ambiguous hexes in a distinct tint, and lists terrain/elevation in order; tools work from touch.

### Stage 5 — Networking
`net.js`, lobby, seats, permissions, live drag, tool sharing, spectators, resync.
**Accept (3 browser contexts):** host creates room and shares code/link; second client takes seat 2; third spectates; owners can move only their own items; host can move anything; spectator cannot modify but can use tools; dragging is visible live to others; shared tool overlay appears for all and clears; disconnect + reconnect reclaims the same seat and items; forged/malformed messages from a client are ignored by the host; 4 seats full -> next joiner can only spectate.

### Stage 6 — Persistence
`storage.js` autosave/resume, game save/load, host terrain editing in live game, room-code reclaim.
**Accept:** edit state, close and reopen the host tab -> Resume restores everything and (usually) the same room code, players rejoin with their seats; game save file round-trips exactly (including edited terrain and building CF); in-game terrain edits do not alter any map file; autosave quota failure shows a warning; `beforeunload` warning appears for a live host.

### Stage 7 — Polish and deployment
Responsive layout (bottom sheets on phones), keyboard shortcuts, accessibility pass (labels, focus, contrast), error messages, README for non-developers (how to host, how to join, how to save), GitHub Pages deployment steps, optional service worker for editor offline loading (versioned cache, avoids stale assets).
**Accept:** works at 375 px width and on a tablet; full README walk-through succeeds from a fresh clone; site works from the `https://<user>.github.io/<repo>/` subpath; cross-links between game and editor work; no console errors in any flow.

---

## 15. Deployment (GitHub Pages)

Push to a GitHub repo, then Settings -> Pages -> deploy from branch `main` / root. No build step. Verify relative paths under the repo subpath. Document in the README how to try it locally (`python3 -m http.server`) since ES modules do not run from `file://`.

---

## 16. Assumptions to confirm (decisions made where the requirements were silent)

Implement as written; each should be easy to change.

1. **Stacking:** the "No" to stacking is read as *pieces cannot share a hex*. A marker may share a hex with a piece (drawn small, lower-right). If markers should also be blocked, change one rule in the reducer.
2. **Movement mode `none`:** a fifth, default state that shows no TMM square and attackMod 0, so new pieces are not mislabelled before a move. Only the four requested modes show squares.
3. **Attack modifiers:** defaults are walk +1, run +2, jump +3, prone +2, editable. TMM is a free number (default 0) and is not auto-calculated.
4. **Woods wording:** "+1/+2 defense" is shown as a target-number modifier note; exact wording is adjustable in `terrain.js`.
5. **Host takes seat 1** automatically and may release it.
6. **Per-seat limits** of 12 pieces and 12 markers, constants in `config.js`.
7. **Building CF default** is 40 in the editor; current CF and the starting maximum are both tracked in a game.
8. **Editor undo:** excluded per the "no undo" decision. A simple Ctrl+Z stack in the editor is a cheap optional addition if wanted.
9. **Map dimensions** allowed 1–60 per side; default 30x34.
10. **Signalling** uses the free PeerJS cloud server by default; if it proves unreliable, self-host `peerjs-server` and set it in `config.js`.

---

## 17. Instructions for Claude Code

- Read this whole file first. Work **one stage at a time**; after each stage, run the tests/acceptance checks, commit with a clear message, and stop to report what passed and what is deferred before starting the next stage.
- Prefer small, readable modules matching section 3. Do not add frameworks, bundlers or build steps. Do not add features from the non-goals list.
- If a requirement is ambiguous or conflicts with browser limitations, choose the simplest option that satisfies the stage's acceptance checks, document it in `README.md`, and flag it in your report.
- Keep `hex.js`, `mapfile.js`, and the `state.js` reducer free of DOM access so they can be unit tested in Node.
