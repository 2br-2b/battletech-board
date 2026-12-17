# BattleTech Board

A browser-based classic BattleTech tabletop board and map editor. It is a shared board, not a rules engine: players handle record sheets, movement, attacks, heat, and damage outside the app.

- **Play / host:** https://bt-map.theboxofwires.com
- **GitHub:** https://github.com/2br-2b/battletech-board
- **GitHub Pages:** https://2br-2b.github.io/battletech-board/
- **Map editor:** `/editor.html`

## Quick start

Open the game page and choose Host, Join, or Spectate. The host keeps the tab open on a desktop/laptop and shares the room code or join link. PeerJS signalling requires an internet connection; peers exchange game data directly. This is intended for a trusted group, not as an authentication boundary.

To run locally, serve the repository root over HTTP (ES modules do not work from `file://`):

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## Files and saves

- `*.btmap.json`: terrain only; create/edit in the standalone editor.
- `*.btgame.json`: complete game state. Treat exported saves as sensitive because they contain room/session data.
- The host browser stores an autosave in localStorage. Download game saves as a backup.

## Development

Requirements: a current Node.js runtime (built-in `node:test`), Docker only for container builds.

```sh
npm test
```

GitHub Actions deploys the static site to Pages and publishes a multi-architecture container image to `ghcr.io/2br-2b/battletech-board` on pushes to `main`. The Kubernetes deployment is managed separately through `MyFluxCluster`.

## Scope and limitations

No accounts, combat/rules resolution, dice, chat, fog of war, undo, or server-side persistence. The host tab is authoritative and its closure ends the live room. Network connectivity and spectator capacity depend on browsers, NAT/firewall behavior, and PeerJS signalling availability.

See [`DESIGN.md`](DESIGN.md) for the detailed product specification and staged acceptance criteria.
