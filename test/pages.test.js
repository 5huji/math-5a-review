import test from 'node:test';
import assert from 'node:assert/strict';
import { paginate } from '../src/ui/pages.js';

const q = (no, type = 'calc') => ({ no, type });
const nos = (pages) => pages.map((p) => p.map((x) => x.no));

test('短题一页最多 6 道，应用题单独一页，顺序不变', () => {
  const qs = [1, 2, 3, 4, 5, 6, 7].map((n) => q(n)).concat([q(8, 'app'), q(9), q(10, 'app')]);
  assert.deepEqual(nos(paginate(qs)), [[1, 2, 3, 4, 5, 6], [7], [8], [9], [10]]);
});

test('空卷没有页', () => {
  assert.deepEqual(paginate([]), []);
});
