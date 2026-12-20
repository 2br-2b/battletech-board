import { isValidDiceCount, rollValues } from './dice.js';
import { PEER_OPTIONS, ROOM_ALPHABET, SEAT_COLORS } from './config.js';
import { parseGameText, reduceGame, serializeGame } from './state.js';
import { isInsideMap } from './hex.js';
import { isValidSharedTool } from './tools.js';

const MAX_MESSAGE_BYTES = 256 * 1024;
const MAX_MESSAGES_PER_SECOND = 60;
const ROLL_COOLDOWN_MS = 700;
const ROOM_RECLAIM_MS = 15000;
const ROOM_RECLAIM_RETRY_MS = 1500;
// The host pings every 5 s, so silence this long means the host is gone even if the channel never reported a close.
const HOST_SILENCE_MS = 16000;
const CONNECT_TIMEOUT_MS = 10000;

function token() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

export function createRoomCode() {
  const limit = Math.floor(256 / ROOM_ALPHABET.length) * ROOM_ALPHABET.length;
  let result = '';
  while (result.length < 5) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    for (const value of bytes) {
      if (value < limit) result += ROOM_ALPHABET[value % ROOM_ALPHABET.length];
      if (result.length === 5) break;
    }
  }
  return result;
}

function bytesOf(value) {
  try { return new TextEncoder().encode(JSON.stringify(value)).byteLength; }
  catch { return Infinity; }
}

function publicState(state) {
  const value = JSON.parse(serializeGame(state, { keepTokens: true }));
  for (const seat of value.seats) seat.token = '';
  return value;
}

function snapshot(state, role, seat, joinToken, choices = []) {
  return { type: 'welcome', state: publicState(state), role, seat, token: joinToken, choices };
}

function setConnected(state, seat, connected, playerName) {
  return {
    ...state,
    seq: state.seq + 1,
    seats: state.seats.map(item => item.seat === seat
      ? { ...item, connected, ...(playerName === undefined ? {} : { playerName }) }
      : item),
  };
}

function setSeat(state, seat, playerName, joinToken) {
  const existing = state.seats.find(item => item.seat === seat);
  const newSeat = { seat, color: SEAT_COLORS[seat - 1], playerName, token: joinToken, connected: true };
  if (existing) newSeat.color = existing.color;
  return {
    ...state,
    seq: state.seq + 1,
    seats: [...state.seats.filter(item => item.seat !== seat), newSeat].sort((a, b) => a.seat - b.seat),
  };
}

function freeSeats(state) {
  return [1, 2, 3, 4].filter(seat => !state.seats.some(item => item.seat === seat && item.token));
}

function status(callback, value, detail = '') {
  callback?.(value, detail);
}

export function createHostNetwork(initialState, callbacks = {}) {
  let peer = null;
  const startedAt = Date.now();
  const connections = new Map();
  let state = initialState;
  let closed = false;
  let onState = callbacks.onState;
  // The host plays from a seat like anyone else, but may release it and keep host powers.
  let hostSeat = callbacks.hostSeat === undefined ? 1 : callbacks.hostSeat;

  function publishState() {
    onState?.(state);
  }

  function send(connection, message) {
    if (connection.open) connection.send(message);
  }

  function broadcast(message, except = null) {
    for (const connection of connections.keys()) if (connection !== except) send(connection, message);
  }

  function broadcastSnapshot() {
    const stateValue = publicState(state);
    for (const [connection, details] of connections) {
      send(connection, { type: 'snapshot', state: stateValue, role: details.role, seat: details.seat });
    }
    publishState();
  }

  function disconnectSeat(seat) {
    if (!seat || [...connections.values()].some(details => details.seat === seat)) return;
    if (!state.seats.some(item => item.seat === seat && item.connected)) return;
    state = setConnected(state, seat, false);
    broadcastSnapshot();
  }

  function handleHello(connection, details, message) {
    details.playerName = String(message.name ?? 'Player').slice(0, 24);
    const claimed = state.seats.find(item => item.token && item.token === message.token);
    if (claimed) {
      details.seat = claimed.seat;
      details.role = 'seat';
      for (const [other, otherDetails] of connections) {
        if (other !== connection && otherDetails.seat === claimed.seat) {
          connections.delete(other);
          other.close();
        }
      }
      state = setConnected(state, claimed.seat, true, details.playerName);
      send(connection, snapshot(state, 'seat', details.seat, claimed.token));
      broadcastSnapshot();
      return;
    }
    details.role = 'pending';
    send(connection, snapshot(state, 'pending', null, null, freeSeats(state)));
  }

  function handleAction(connection, details, action) {
    if (!details.seat && action.type !== 'playerName') throw new Error('Choose a player seat before making changes.');
    const request = { ...action };
    if (['pieceAdd', 'markerAdd', 'playerName'].includes(request.type)) request.seat = details.seat;
    const actor = { seat: details.seat };
    state = reduceGame(state, request, actor);
    const message = { type: 'action', seq: state.seq, action: request, actor };
    broadcast(message);
    publishState();
  }

  let rollCounter = 0;
  // The host picks the numbers so nobody can forge a roll; one cooldown per connection stops spamming.
  function handleRoll(details, count, seat) {
    if (!isValidDiceCount(count)) return;
    const now = Date.now();
    if (details && now - (details.lastRollAt ?? 0) < ROLL_COOLDOWN_MS) return;
    if (details) details.lastRollAt = now;
    const row = seat ? state.seats.find(item => item.seat === seat) : null;
    const roll = { id: `${now}-${rollCounter += 1}`, seat: seat ?? null, name: row?.playerName || (seat ? `Seat ${seat}` : 'Spectator'), values: rollValues(count) };
    broadcast({ type: 'roll', roll });
    callbacks.onRoll?.(roll);
  }

  function handleDrag(connection, details, message) {
    const item = [...state.pieces, ...state.markers].find(value => value.id === message.id);
    if (!item || item.seat !== details.seat || !isInsideMap({ col: message.c, row: message.r }, state.map.width, state.map.height)) return;
    const drag = { id: item.id, c: message.c, r: message.r, seat: details.seat };
    if (Number.isFinite(message.x) && Number.isFinite(message.y) && Math.abs(message.x) < 1e5 && Math.abs(message.y) < 1e5) Object.assign(drag, { x: message.x, y: message.y });
    callbacks.onDrag?.(drag, connection);
    broadcast({ type: 'drag', drag }, connection);
  }

  function handleShare(connection, details, message) {
    if (!isValidSharedTool(message, state.map)) return;
    const shared = { kind: message.kind, a: message.a, b: message.b, seat: details.seat };
    callbacks.onToolShare?.(shared, connection);
    broadcast({ type: 'toolShare', overlay: shared }, connection);
  }

  function handleMessage(connection, details, message) {
    if (details.kicked || !message || typeof message !== 'object' || bytesOf(message) > MAX_MESSAGE_BYTES && message.type !== 'hello') return;
    const now = Date.now();
    details.messageTimes = details.messageTimes.filter(time => now - time < 1000);
    details.messageTimes.push(now);
    if (details.messageTimes.length > MAX_MESSAGES_PER_SECOND) return;
    try {
      switch (message.type) {
        case 'hello': handleHello(connection, details, message); break;
        case 'seatClaim': {
          const seat = message.seat;
          if (!Number.isInteger(seat) || seat < 1 || seat > 4 || !freeSeats(state).includes(seat)) throw new Error('That seat is no longer available.');
          const joinToken = token();
          state = setSeat(state, seat, details.playerName || 'Player', joinToken);
          details.seat = seat;
          details.role = 'seat';
          send(connection, snapshot(state, 'seat', seat, joinToken));
          broadcastSnapshot();
          break;
        }
        case 'spectate':
          details.seat = null;
          details.role = 'spectator';
          send(connection, snapshot(state, 'spectator', null, null));
          break;
        case 'request': handleAction(connection, details, message.action); break;
        case 'drag': handleDrag(connection, details, message); break;
        case 'rollRequest': handleRoll(details, message.dice, details.seat); break;
        case 'toolShare': handleShare(connection, details, message.overlay ?? {}); break;
        case 'toolClear':
          callbacks.onToolClear?.(details.seat, connection);
          broadcast({ type: 'toolClear', seat: details.seat }, connection);
          break;
        case 'resync': send(connection, { type: 'snapshot', state: publicState(state), role: details.role, seat: details.seat }); break;
        case 'pong': break;
        default: break;
      }
    } catch (error) {
      send(connection, { type: 'error', message: error.message });
    }
  }

  // After a closed tab the signalling server may hold the old id for a while, so retry before giving up the room code.
  function openPeer() {
    peer = new window.Peer(`btbrd-${initialState.roomCode}`, PEER_OPTIONS);
    peer.on('open', () => status(callbacks.onStatus, 'connected', `Host room ${state.roomCode}`));
    peer.on('error', error => {
      if (error.type === 'unavailable-id') {
        peer.destroy();
        if (closed) return;
        if (Date.now() - startedAt < ROOM_RECLAIM_MS) {
          status(callbacks.onStatus, 'connecting', `Room ${state.roomCode} is still held by the signalling server. Retrying…`);
          setTimeout(() => { if (!closed) openPeer(); }, ROOM_RECLAIM_RETRY_MS);
        } else status(callbacks.onStatus, 'room-unavailable', `Room code ${state.roomCode} is still in use.`);
        return;
      }
      status(callbacks.onStatus, 'error', `Peer connection error: ${error.type ?? 'unknown error'}.`);
    });
    peer.on('connection', connection => {
      const details = { seat: null, role: 'pending', playerName: 'Player', messageTimes: [] };
      connections.set(connection, details);
      connection.on('data', message => handleMessage(connection, details, message));
      connection.on('close', () => {
        connections.delete(connection);
        disconnectSeat(details.seat);
      });
      connection.on('error', error => callbacks.onError?.(error));
    });
    peer.on('disconnected', () => {
      if (!closed && !peer.destroyed) {
        status(callbacks.onStatus, 'reconnecting', 'Reconnecting to signalling…');
        peer.reconnect();
      }
    });
  }
  openPeer();
  const heartbeat = setInterval(() => broadcast({ type: 'ping', at: Date.now() }), 5000);

  return {
    getState: () => state,
    getHostSeat: () => hostSeat,
    roll(count) { handleRoll(null, count, hostSeat); },
    setOnState(callback) { onState = callback; },
    apply(action) {
      state = reduceGame(state, action, { host: true, seat: hostSeat });
      broadcast({ type: 'action', seq: state.seq, action, actor: { host: true } });
      publishState();
      return state;
    },
    setTool(overlay) { broadcast({ type: 'toolShare', overlay: { ...overlay, seat: hostSeat } }); },
    clearTool() { broadcast({ type: 'toolClear', seat: hostSeat }); },
    sendDrag(drag) {
      if (drag) broadcast({ type: 'drag', drag: { ...drag, seat: hostSeat } });
    },
    releaseSeat(seat) {
      const row = state.seats.find(item => item.seat === seat);
      if (!row) return;
      if (seat === hostSeat) hostSeat = null;
      state = { ...state, seq: state.seq + 1, seats: state.seats.map(item => item.seat === seat ? { ...item, token: '', connected: false, playerName: '' } : item) };
      const choices = freeSeats(state);
      for (const [connection, details] of connections) {
        if (details.seat === seat) {
          details.seat = null;
          details.role = 'pending';
          send(connection, { type: 'seatReleased', choices });
        }
      }
      broadcastSnapshot();
    },
    claimSeat(seat, playerName) {
      if (hostSeat !== null) throw new Error('Release your current seat first.');
      if (!Number.isInteger(seat) || seat < 1 || seat > 4 || !freeSeats(state).includes(seat)) throw new Error('That seat is not available.');
      state = setSeat(state, seat, playerName, token());
      hostSeat = seat;
      broadcastSnapshot();
      return seat;
    },
    kick(seat) {
      for (const [connection, details] of connections) {
        if (details.seat === seat) {
          // The client closes itself on receiving this; closing here could drop the message before it is delivered.
          send(connection, { type: 'kick' });
          details.kicked = true;
          connections.delete(connection);
        }
      }
      disconnectSeat(seat);
    },
    close() {
      closed = true;
      clearInterval(heartbeat);
      for (const connection of connections.keys()) connection.close();
      connections.clear();
      peer.destroy();
      status(callbacks.onStatus, 'closed', 'Room closed.');
    },
  };
}

export function createClientNetwork(roomCode, name, callbacks = {}) {
  let peer = null;
  let connection = null;
  let role = 'connecting';
  let seat = null;
  let state = null;
  let retryDelay = 500;
  let retryTimer = null;
  let closed = false;
  let pendingHelloToken = '';
  let lastHeardAt = Date.now();
  let connectTimer = null;

  function updateStatus(kind, text) { status(callbacks.onStatus, kind, text); }

  function send(message) {
    if (connection?.open) connection.send(message);
  }

  function applySnapshot(message) {
    const parsed = parseGameText(JSON.stringify(message.state));
    if (parsed.errors.length) {
      updateStatus('error', `Received an invalid game snapshot: ${parsed.errors.join(' ')}`);
      return;
    }
    state = parsed.game;
    if (message.type === 'welcome') {
      role = message.role;
      seat = message.seat;
      if (message.token) {
        pendingHelloToken = message.token;
        localStorage.setItem(`btbrd.token.${roomCode}`, message.token);
      }
      callbacks.onWelcome?.({ role, seat, choices: message.choices ?? [], state });
    }
    callbacks.onState?.(state);
  }

  function scheduleReconnect() {
    if (closed || retryTimer) return;
    updateStatus('reconnecting', 'Host connection lost. Reconnecting…');
    retryTimer = setTimeout(() => {
      retryTimer = null;
      retryDelay = Math.min(retryDelay * 2, 10000);
      connectToHost();
    }, retryDelay);
  }

  function connectToHost() {
    if (closed || !peer?.open) return;
    if (connection?.open) connection.close();
    updateStatus('connecting', 'Connecting to host…');
    const attempt = peer.connect(`btbrd-${roomCode}`, { reliable: true });
    connection = attempt;
    lastHeardAt = Date.now();
    clearTimeout(connectTimer);
    connectTimer = setTimeout(() => {
      if (attempt.open || closed) return;
      attempt.close();
      scheduleReconnect();
    }, CONNECT_TIMEOUT_MS);
    connection.on('open', () => {
      clearTimeout(connectTimer);
      retryDelay = 500;
      send({ type: 'hello', name: String(name || 'Player').slice(0, 24), token: pendingHelloToken || localStorage.getItem(`btbrd.token.${roomCode}`) || null });
    });
    connection.on('data', message => {
      if (!message || typeof message !== 'object') return;
      lastHeardAt = Date.now();
      if (message.type === 'welcome' || message.type === 'snapshot') {
        applySnapshot(message);
        updateStatus(role === 'pending' ? 'choose-seat' : 'connected', role === 'pending' ? 'Choose a seat or spectate.' : `Connected as ${role === 'seat' ? `Seat ${seat}` : 'Spectator'}.`);
      } else if (message.type === 'action') {
        if (!state || message.seq !== state.seq + 1) {
          send({ type: 'resync' });
          return;
        }
        try {
          state = reduceGame(state, message.action, message.actor);
          callbacks.onState?.(state);
        } catch {
          send({ type: 'resync' });
        }
      } else if (message.type === 'drag') callbacks.onDrag?.(message.drag);
      else if (message.type === 'roll') callbacks.onRoll?.(message.roll);
      else if (message.type === 'toolShare') callbacks.onToolShare?.(message.overlay);
      else if (message.type === 'toolClear') callbacks.onToolClear?.(message.seat);
      else if (message.type === 'seatReleased') {
        role = 'pending';
        seat = null;
        localStorage.removeItem(`btbrd.token.${roomCode}`);
        updateStatus('choose-seat', 'Your seat was released. Choose another seat or spectate.');
        callbacks.onSeatReleased?.(message.choices ?? []);
      } else if (message.type === 'kick') {
        updateStatus('host-lost', 'The host removed you from the room.');
        callbacks.onError?.('The host removed you from the room.');
        close();
      } else if (message.type === 'ping') send({ type: 'pong', at: message.at });
      else if (message.type === 'error') callbacks.onError?.(message.message);
    });
    // A superseded attempt closing late must not restart the live one.
    connection.on('close', () => { if (connection === attempt) scheduleReconnect(); });
    connection.on('error', () => { if (connection === attempt) scheduleReconnect(); });
  }

  function peerReady() {
    if (closed) return;
    if (!peer.open) return;
    connectToHost();
  }

  peer = new window.Peer(undefined, PEER_OPTIONS);
  peer.on('open', peerReady);
  peer.on('disconnected', () => {
    if (closed) return;
    updateStatus('reconnecting', 'Reconnecting to signalling…');
    peer.reconnect();
  });
  peer.on('error', error => {
    if (closed) return;
    updateStatus('error', error.type === 'peer-unavailable' ? 'Room not found or host is offline.' : `Peer connection error: ${error.type ?? 'unknown error'}.`);
    scheduleReconnect();
  });

  const silenceWatch = setInterval(() => {
    if (closed || !connection?.open || Date.now() - lastHeardAt < HOST_SILENCE_MS) return;
    connection.close();
    scheduleReconnect();
  }, 3000);

  function close() {
    closed = true;
    clearInterval(silenceWatch);
    clearTimeout(connectTimer);
    clearTimeout(retryTimer);
    retryTimer = null;
    connection?.close();
    peer?.destroy();
  }

  return {
    getState: () => state,
    getRole: () => role,
    getSeat: () => seat,
    chooseSeat(value) { send({ type: 'seatClaim', seat: value }); },
    spectate() { send({ type: 'spectate' }); },
    sendAction(action) {
      if (role !== 'seat') throw new Error('Choose a seat before making changes.');
      send({ type: 'request', action });
    },
    requestRoll(dice) { send({ type: 'rollRequest', dice }); },
    shareTool(overlay) { send({ type: 'toolShare', overlay }); },
    clearTool() { send({ type: 'toolClear' }); },
    sendDrag(drag) { send({ type: 'drag', ...drag }); },
    close,
  };
}
