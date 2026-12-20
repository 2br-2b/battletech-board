# Changelog

Dates are 2026. Newest first.

## Unreleased

- Fixed: the board re-fits when the window is resized, until you zoom or pan (#26).
- Fixed: on phones the Players panel sits under the board instead of covering it, and the top bar fits on one row (#27, #28).
- Added: the host can release its own seat, keep host powers, and take a free seat later. Saves record the host's seat (#11).
- Fixed: dragging someone else's piece shows a toast; clients see the roster as offline while reconnecting (#16).
- Added: other players' drag ghosts follow the pointer; `DESIGN.md` now says messages use `type` (#12, #14).
- Added: keyboard route on the board (arrow keys move a cursor, Enter selects or places, M moves the selected item), cursor read-out and seat list announced to screen readers, popup focus moves in and returns to the board (#17).
- Changed: on windows 1500px and wider the page cap rises to 2200px and the side panels widen, so a tall board no longer sits in empty bands (#29).
- Added: optional autosave to a file you pick (Chromium browsers; File System Access API), alongside the existing localStorage autosave (#25).
- Added: shared 3D dice roller (d6 and 2d6). The host generates the numbers, every player sees the same animated result, and the roller's name and seat colour are logged. Respects reduced motion (#24).
- Changed: downloaded and file-autosaved game saves no longer contain seat tokens or player names; seats load free and players reclaim them. The browser's own autosave still keeps tokens (#18).
- Changed: `main-game.js` split below 500 lines (`toolbar.js`, `boardkeys.js`, `dragghost.js`, `fileautosave.js`, `shellcontrols.js`; lobby and resume flow in `lobby.js`). No behaviour change (#15).
- Added: unit tests for storage, paint tool and tool controller (#22).
- Fixed: downloaded game saves now record the host's seat, like autosaves.
- Fixed: corkboard theme text contrast.
- Changed: GitHub Actions bumped to current major versions (#20).

## 19 Dec

- Added: themes, host-set climates, and a one-screen game and editor layout.
- Added: installable PWA with a web manifest, icons, and an offline shell; the editor opens offline through a service worker.
- Added: collapsible side panel, with a bottom sheet on phones.
- Changed: page width capped on very wide windows; the board fits larger screens.
- Fixed: clients see taken seats even though their snapshots blank the tokens.
- Fixed: clients reconnect automatically after host silence; the kick message is delivered and kept; a full room is explained.
- Changed: the repository moved from 2br-2b to BennyWoolbert; links and docs follow it.

## 18 Dec

- Added: game state reducer, pieces and markers, and a sample map.
- Added: host autosave, resume, and room code reclaim.
- Added: measure and line-of-sight tools with sharing.
- Added: live drag ghosts for other participants.
- Added: the host can edit terrain during a game.
- Added: host seat release and kick; popup and seat UI split into `ui.js`.
- Added: keyboard shortcuts and focus styles; docs for hosting, saving and deployment.

## 16 Dec

- Added: scaffold, hex map rendering and the terrain editor.
- Added: host and room join lifecycle over PeerJS.
- Fixed: the measure tool's hex distance import; reconnect tokens stay private to each client.
