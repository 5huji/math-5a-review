import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { TEMPLATES } from '../src/templates/index.js';
import { freshQuestion, buildReview, redoOf, buildRetest, withContext } from '../src/review/session.js';

const T = TEMPLATES.find((t) => t.type !== 'choice' && t.type !== 'judge');

const entry = (id, extra = {}) => ({
  id, kp: T.kp, templateId: T.id, status: 'active', lastWrongSession: 's-old',
  passes: [], keys: [], updatedAt: '2026-12-01T00:00:00Z', ...extra,
});

test('freshQuestion 换数字，不存在的模板返回 null', () => {
  const first = freshQuestion(T.id, createRng(1));
  const again = freshQuestion(T.id, createRng(1), [first.key]);
  assert.ok(again);
  assert.notEqual(again.key, first.key);
  assert.equal(freshQuestion('no-such', createRng(1)), null);
});

test('复练：只出该复练的条目，带 entryId，避开旧 key，从 1 编号', () => {
  const old = freshQuestion(T.id, createRng(2));
  const entries = [
    entry('w-1', { keys: [old.key] }),
    entry('w-2', { status: 'parent' }),
    entry('w-3', { lastWrongSession: 's-now' }),
  ];
  const qs = buildReview(entries, { sessionId: 's-now', rng: createRng(3) });
  assert.equal(qs.length, 1);
  assert.equal(qs[0].entryId, 'w-1');
  assert.equal(qs[0].no, 1);
  assert.notEqual(qs[0].key, old.key);
  assert.deepEqual(buildReview([], { sessionId: 's-now', rng: createRng(3) }), []);
});

test('复练按时间装题', () => {
  const entries = [entry('w-1'), entry('w-2'), entry('w-3')];
  const qs = buildReview(entries, { sessionId: 's', rng: createRng(4), budgetSec: T.seconds * 2 });
  assert.equal(qs.length, 2);
});

test('重做：同模板、换数字、沿用题号、带 redo', () => {
  const q = { ...freshQuestion(T.id, createRng(5)), no: 7 };
  const r = redoOf(q, createRng(6));
  assert.equal(r.templateId, q.templateId);
  assert.notEqual(r.key, q.key);
  assert.equal(r.no, 7);
  assert.equal(r.redo, true);
  assert.equal(withContext({ correct: true }, r).redo, true);
});

test('回测：同一模板只出一道，避开这次错过的 key', () => {
  const a = freshQuestion(T.id, createRng(7));
  const b = freshQuestion(T.id, createRng(8));
  const qs = buildRetest([{ templateId: T.id, key: a.key }, { templateId: T.id, key: b.key }], createRng(9));
  assert.equal(qs.length, 1);
  assert.ok(![a.key, b.key].includes(qs[0].key));
});
