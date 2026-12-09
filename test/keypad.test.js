import test from 'node:test';
import assert from 'node:assert/strict';
import { pressKey, keypadHtml } from '../src/ui/keypad.js';

const type = (keys) => keys.reduce(pressKey, '');

test('数字、小数点、退格、清空', () => {
  assert.equal(type(['1', '.', '0', '5']), '1.05');
  assert.equal(type(['.', '5']), '0.5');
  assert.equal(type(['3', '.', '.', '2']), '3.2');
  assert.equal(type(['1', '2', 'back']), '1');
  assert.equal(type(['back']), '');
  assert.equal(type(['9', '9', 'clear', '4']), '4');
  assert.equal(pressKey('7', 'nope'), '7');
});

test('键盘有 0–9、小数点、退格、清空、下一格', () => {
  const html = keypadHtml();
  for (const k of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', 'back', 'clear', 'enter']) {
    assert.ok(html.includes(`data-key='${k}'`), k);
  }
});
