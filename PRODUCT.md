# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A small friend group playing classic BattleTech in real tabletop-style sessions: one host on a desktop or laptop, up to 4 player seats (host takes seat 1), and a few spectators on desktop, tablet, or phone. The job during play is to see the shared map, move and mark pieces, and measure distance or line of sight, while rules, dice, record sheets, heat and damage stay outside the app. A second job, done alone, is building and saving maps in the standalone editor.

## Product Purpose

A browser-based virtual gameboard for classic BattleTech (flat-top hex map, mechs as tokens). It is a board, not a rules engine: "Google Drawings for BattleTech". Success is a table of friends sharing one live board with no setup friction and no account.

## Positioning

No server we operate: the host's browser is authoritative and players connect peer-to-peer (PeerJS/WebRTC). It's static files, self-hostable, with no accounts and no tracking, and it deliberately does none of the rules work.

## Operating Context

- Host opens the game page, picks a starting board (blank 30x34, sample, editor map file, or saved game) and shares a join link or 5-character room code.
- Host tab must stay open and visible. The host autosaves to localStorage and can resume after an accidental close.
- Players pick a seat, reconnect automatically in the same browser, and the host can Release or Kick seats.
- Map files (`*.btmap.json`) hold terrain only. Game saves (`*.btgame.json`) hold everything, including private seat tokens.
- Deployed as static files to GitHub Pages and as a container image (nginx) at https://bt-map.theboxofwires.com. The editor works offline after one visit via a service worker.

## Capabilities and Constraints

- Vanilla JS ES modules, HTML5 Canvas 2D for the board, plain DOM and CSS for chrome. No build step, no runtime dependencies, no framework. PeerJS is vendored. All paths relative.
- All user text is inserted via `textContent` or canvas `fillText`, never `innerHTML`.
- Limits: 4 seats, 12 pieces and 12 markers per seat, maps 1-60 in each dimension (default 30x34, mapsheet borders every 15 columns and 17 rows). One terrain type per hex plus elevation 0-5.
- Non-goals: stats databases, movement or to-hit calculation, heat or damage tracking, undo, dice, chat, fog of war, custom token images, mid-game map swaps, accounts, any server we run.
- The app never decides blocking for line of sight. It shows the crossed hexes, and players rule on them.
- Trust model: seat tokens are for rejoining, not security. The group is assumed friendly.
- Terminology: piece (a mech token), marker, seat, host, spectator, TMM, mapsheet, hex label `CCRR`.
- Source of truth for behavior: DESIGN.md is the full product specification (not a visual design document), and README.md covers use.

## Brand Commitments

Project name "BattleTech Board". The Okabe-Ito colour-blind-safe seat colours are fixed per seat: seat 1 `#0072B2`, seat 2 `#D55E00`, seat 3 `#009E73`, seat 4 `#CC79A7`. Seat number is also shown on the token label or popup.

## Evidence on Hand

Working app (`index.html`, `editor.html`, `css/style.css`, `js/`), a sample map (`samples/sample-map.btmap.json`), a unit test suite (`npm run test`), and a project brief (`BattleTech Board Project Brief.docx`). There are no user research, testimonials, or analytics. Don't invent any.

## Product Principles

1. A board, not a game engine: don't add rules or automation the table handles itself.
2. Zero friction to join: a link or short code is the whole onboarding.
3. Private by default: no third-party requests, no accounts, no telemetry, and saves stay with the user.
4. Works on whatever the table brings: desktop host, with tablets and phones as full participants.
5. The board is the product: chrome stays out of the way of the map.

## Accessibility & Inclusion

- Seat colours are colour-blind safe, and terrain types must stay distinguishable in greyscale.
- Minimum 44 px hit target for buttons, with enlarged invisible hit radii for pieces on touch.
- Pointer Events cover mouse, touch, and pen. Keyboard shortcuts exist, and DESIGN.md calls for an accessibility pass covering labels, focus, and contrast.
