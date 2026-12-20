import test from 'node:test';
import assert from 'node:assert/strict';
import { createToolController } from '../js/toolcontroller.js';
import { createMap, setHex } from '../js/mapeditor.js';

function fakeElement(tag) {
  return {
    tag,
    textContent: '',
    children: [],
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
  };
}

function setup() {
  globalThis.document = { createElement: fakeElement };
  const map = createMap('Test', 10, 10);
  const calls = { shared: [], cleared: 0, overlays: [] };
  const board = { setEntities: entities => calls.overlays.push(entities.overlay) };
  const results = fakeElement('div');
  const tools = createToolController({
    board,
    results,
    getMap: () => map,
    getColor: () => '#fff',
    onShare: overlay => calls.shared.push(overlay),
    onClear: () => { calls.cleared += 1; },
  });
  return { tools, calls, results, map };
}

const hex = (col, row) => ({ col, row });
const lastOverlays = calls => calls.overlays.at(-1);

test('picking two hexes with measure draws one overlay with the hex distance', () => {
  const { tools, calls } = setup();
  tools.select('measure');
  tools.pick(hex(0, 0));
  assert.deepEqual(lastOverlays(calls), []);
  tools.pick(hex(3, 0));
  const [overlay] = lastOverlays(calls);
  assert.equal(overlay.kind, 'measure');
  assert.equal(overlay.distance, 3);
});

test('a third pick starts a new measurement at that hex', () => {
  const { tools, calls } = setup();
  tools.select('measure');
  tools.pick(hex(0, 0));
  tools.pick(hex(3, 0));
  tools.pick(hex(5, 5));
  assert.deepEqual(lastOverlays(calls), []);
  assert.equal(tools.grabbedEnd(hex(5, 5)), null);
});

test('nothing happens when no tool is selected', () => {
  const { tools, calls } = setup();
  tools.pick(hex(1, 1));
  assert.equal(calls.overlays.length, 0);
  assert.equal(tools.isActive(), false);
});

test('a completed shared tool is sent to others, an incomplete one is not', () => {
  const { tools, calls } = setup();
  tools.select('los');
  tools.setShared(true);
  tools.pick(hex(1, 1));
  assert.equal(calls.shared.length, 0);
  tools.pick(hex(4, 1));
  assert.deepEqual(calls.shared, [{ kind: 'los', a: hex(1, 1), b: hex(4, 1) }]);
});

test('restarting or stopping a shared tool clears it for others', () => {
  const { tools, calls } = setup();
  tools.select('measure');
  tools.setShared(true);
  tools.pick(hex(0, 0));
  tools.pick(hex(2, 0));
  const before = calls.cleared;
  tools.pick(hex(5, 5));
  assert.equal(calls.cleared, before + 1);
  tools.stop();
  assert.equal(calls.cleared, before + 2);
});

test('unsharing clears what others see', () => {
  const { tools, calls } = setup();
  tools.setShared(true);
  tools.setShared(false);
  assert.equal(calls.cleared, 1);
});

test('endpoints can be grabbed and moved, and a shared tool resends', () => {
  const { tools, calls } = setup();
  tools.select('measure');
  tools.setShared(true);
  tools.pick(hex(0, 0));
  tools.pick(hex(2, 0));
  assert.equal(tools.grabbedEnd(hex(0, 0)), 'a');
  assert.equal(tools.grabbedEnd(hex(2, 0)), 'b');
  assert.equal(tools.grabbedEnd(hex(7, 7)), null);
  tools.moveEnd('b', hex(4, 0));
  assert.deepEqual(calls.shared.at(-1).b, hex(4, 0));
  assert.equal(lastOverlays(calls)[0].distance, 4);
});

test('remote overlays are validated against the map and keyed by seat', () => {
  const { tools, calls } = setup();
  tools.setRemote({ kind: 'measure', a: hex(0, 0), b: hex(99, 99), seat: 2 }, '#f00');
  tools.setRemote({ kind: 'drawing', a: hex(0, 0), b: hex(1, 1), seat: 2 }, '#f00');
  tools.setRemote({ kind: 'measure', a: hex(0, 0), b: 'x', seat: 2 }, '#f00');
  assert.equal(calls.overlays.length, 0);
  tools.setRemote({ kind: 'measure', a: hex(0, 0), b: hex(2, 0), seat: 2 }, '#f00');
  tools.setRemote({ kind: 'los', a: hex(0, 0), b: hex(2, 0) }, '#0f0');
  assert.equal(lastOverlays(calls).length, 2);
  assert.equal(lastOverlays(calls)[0].color, '#f00');
  tools.clearRemote(2);
  assert.equal(lastOverlays(calls).length, 1);
  tools.clearRemote(null);
  assert.equal(lastOverlays(calls).length, 0);
});

test('LOS results list each crossed hex with its terrain and mark edge hexes', () => {
  const { tools, results, map } = setup();
  setHex(map, 1, 0, { t: 'heavyWoods', e: 2 });
  tools.select('los');
  tools.pick(hex(0, 0));
  tools.pick(hex(2, 0));
  const list = results.children.find(child => child.tag === 'ol');
  assert.ok(list.children.some(item => item.textContent.includes('Heavy Woods, elevation 2')));
  assert.ok(results.children[0].textContent.includes('The app does not decide blocking.'));
});

test('clearAll drops remote overlays and the local tool', () => {
  const { tools, calls } = setup();
  tools.setRemote({ kind: 'measure', a: hex(0, 0), b: hex(2, 0), seat: 3 }, '#00f');
  tools.select('measure');
  tools.clearAll();
  assert.equal(tools.isActive(), false);
  assert.deepEqual(lastOverlays(calls), []);
});
