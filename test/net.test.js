import test from 'node:test';
import assert from 'node:assert/strict';
import { addSeat, createGame } from '../js/state.js';
import { createMap } from '../js/mapeditor.js';
import { createHostNetwork } from '../js/net.js';

class FakePeer {
  static latest;

  constructor() {
    this.handlers = new Map();
    FakePeer.latest = this;
  }

  on(type, callback) {
    const callbacks = this.handlers.get(type) ?? [];
    callbacks.push(callback);
    this.handlers.set(type, callbacks);
  }

  emit(type, value) {
    for (const callback of this.handlers.get(type) ?? []) callback(value);
  }

  destroy() {}
}

class FakeConnection {
  constructor() {
    this.handlers = new Map();
    this.open = true;
    this.sent = [];
  }

  on(type, callback) {
    const callbacks = this.handlers.get(type) ?? [];
    callbacks.push(callback);
    this.handlers.set(type, callbacks);
  }

  emit(type, value) {
    for (const callback of this.handlers.get(type) ?? []) callback(value);
  }

  send(message) {
    this.sent.push(message);
  }

  close() {
    this.open = false;
    this.emit('close');
  }
}

test('welcome snapshots do not disclose reconnect tokens for any seat', () => {
  globalThis.window = { Peer: FakePeer };
  let game = createGame(createMap('Test', 5, 5), 'K7M2Q');
  game = addSeat(game, 1, 'Host', 'host-secret');
  game = addSeat(game, 2, 'Player', 'player-secret');

  const network = createHostNetwork(game);
  try {
    const connection = new FakeConnection();
    FakePeer.latest.emit('connection', connection);
    connection.emit('data', { type: 'hello', name: 'Guest' });

    const welcome = connection.sent.find(message => message.type === 'welcome');
    assert.deepEqual(welcome.state.seats.map(seat => seat.token), ['', '']);
    assert.equal(network.getState().seats[0].token, 'host-secret');
    assert.equal(network.getState().seats[1].token, 'player-secret');
  } finally {
    network.close();
  }
});

test('seat release returns the accurate available-seat list', () => {
  globalThis.window = { Peer: FakePeer };
  let game = createGame(createMap('Test', 5, 5), 'K7M2Q');
  game = addSeat(game, 1, 'Host', 'host-secret');
  game = addSeat(game, 2, 'Player', 'player-secret');
  const network = createHostNetwork(game);
  try {
    const connection = new FakeConnection();
    FakePeer.latest.emit('connection', connection);
    connection.emit('data', { type: 'hello', name: 'Player', token: 'player-secret' });
    network.releaseSeat(2);
    const released = connection.sent.find(message => message.type === 'seatReleased');
    assert.deepEqual(released.choices, [2, 3, 4]);
  } finally {
    network.close();
  }
});
