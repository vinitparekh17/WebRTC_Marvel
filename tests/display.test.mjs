import test from 'node:test'; import assert from 'node:assert/strict';
import { planDisplay, planKey, paneRect } from '../src/core/display.js';
const P = (...a) => a.map(([streaming, picture], index) => ({ index, streaming, picture })), key = (d, ...a) => planKey(planDisplay(d, P(...a)));
test('shared mode always splits the PC and never streams', () => { assert.equal(key('shared', [true, true], [false, true]), '0,1|'); assert.equal(key('shared', [false, false]), '0|'); });
test('individual: each player toggles independently', () => {
  assert.equal(key('individual', [false, true], [false, true]), '0,1|0,1'); assert.equal(key('individual', [true, true], [false, true]), 'B,1|0,1');
  assert.equal(key('individual', [false, true], [true, true]), 'B,0|0,1'); assert.equal(key('individual', [true, true], [true, true]), 'B|0,1'); assert.equal(key('individual', [true, true]), 'B|0');
});
test('a player whose phone has no picture keeps a PC pane', () => { assert.equal(key('individual', [true, false], [true, true]), 'B,0|1'); assert.equal(key('individual', [true, false]), '0|'); });
test('panes tile the screen', () => { assert.deepEqual(paneRect(0, 1), [0, 0, 1, 1]); assert.deepEqual(paneRect(1, 2), [0, 0.5, 1, 0.5]); });
