import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { gt, isInteger, checkDecimal, str } from '../src/core/decimal.js';
import { BLANK, CAUSES, TYPES, generate } from '../src/templates/common.js';
import { TEMPLATES_U4, canFormTriangle } from '../src/templates/u4.js';

const SEEDS = 300;
const ALL = Object.fromEntries(
  TEMPLATES_U4.map((t) => [t.id, Array.from({ length: SEEDS }, (_, i) => generate(t, createRng(i + 1).fork(t.id)))]),
);
// U4-03-polygon 只有四到七边形 4 种，其他模板至少 30 种
const MIN_KEYS = { 'U4-03-polygon': 4 };
const nums = (s) => s.split(',').map(Number);
const parseOption = (o) => (o.match(/\d+/g) ?? []).map(Number);
const total = (arr) => arr.reduce((s, x) => s + x, 0);

describe('canFormTriangle', () => {
  test('两条较短的边之和大于最长边才能围成', () => {
    assert.equal(canFormTriangle(3, 4, 5), true);
    assert.equal(canFormTriangle(5, 3, 4), true);
    assert.equal(canFormTriangle(2, 3, 5), false, '等于也不行');
    assert.equal(canFormTriangle(1, 2, 6), false);
    assert.equal(canFormTriangle(0, 3, 3), false);
  });
});

describe('第四单元模板：通用检查', () => {
  test('编号唯一，以知识点开头，U4-01 ~ U4-03 都有模板', () => {
    const ids = TEMPLATES_U4.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, 10);
    for (const t of TEMPLATES_U4) {
      assert.ok(t.id.startsWith(t.kp + '-'), t.id);
      assert.ok(TYPES.includes(t.type), t.id);
      assert.ok(t.seconds >= 10 && t.seconds <= 180, t.id);
    }
    const kps = new Set(TEMPLATES_U4.map((t) => t.kp));
    for (let i = 1; i <= 3; i++) assert.ok(kps.has(`U4-0${i}`), `缺 U4-0${i}`);
  });

  for (const t of TEMPLATES_U4) {
    test(`${t.id}：${SEEDS} 个种子`, () => {
      const keys = new Set();
      let withMistakes = 0;
      for (const q of ALL[t.id]) {
        assert.equal(q.templateId, t.id);
        assert.equal(q.kp, t.kp);
        assert.ok(q.prompt.includes(BLANK), q.prompt);
        assert.ok(q.explain.length > 0, q.key);
        for (const text of [q.prompt, q.explain]) {
          assert.doesNotMatch(text, /undefined|NaN|null|\[object/, text);
          // 硬约束：本册没有三角形分类
          assert.doesNotMatch(text, /等腰|等边|(锐角|直角|钝角)三角形/, text);
        }
        for (const v of Object.values(q.params)) {
          assert.ok(typeof v === 'string' || Number.isInteger(v), `${q.key} 参数类型不对`);
        }
        if (q.mistakes.length > 0) withMistakes++;
        for (const m of q.mistakes) assert.ok(m.cause in CAUSES, `${q.key} ${m.cause}`);

        if (q.answer.kind === 'decimal') {
          assert.equal(checkDecimal(q.answer.value, q.answer.value).status, 'correct', q.key);
          assert.ok(gt(q.answer.value, 0) && isInteger(q.answer.value), `${q.key} 答案应为正整数`);
          assert.equal(q.answer.value, str(q.answer.value), q.key);
          for (const m of q.mistakes) {
            assert.equal(checkDecimal(m.value, q.answer.value).status, 'wrong', `${q.key} 错误答案 ${m.value}`);
          }
        } else {
          assert.equal(q.answer.kind, 'choice', q.key);
          assert.equal(new Set(q.answer.options).size, q.answer.options.length, `${q.key} 选项重复`);
          assert.ok(q.answer.options.includes(q.answer.value), q.key);
          for (const m of q.mistakes) {
            assert.ok(q.answer.options.includes(m.value) && m.value !== q.answer.value, `${q.key} ${m.value}`);
          }
        }
        keys.add(q.key);
      }
      const min = MIN_KEYS[t.id] ?? 30;
      assert.ok(keys.size >= min, `${t.id} 只出了 ${keys.size} 种题`);
      assert.ok(withMistakes > 0, `${t.id} 一道题都没有常见错误答案`);
      assert.deepEqual(generate(t, createRng(1).fork(t.id)), ALL[t.id][0], '同一个种子要出同样的题');
    });
  }
});

describe('第四单元模板：答案核对', () => {
  test('U4-01-choose：只有正确选项能围成', () => {
    for (const q of ALL['U4-01-choose']) {
      assert.equal(q.answer.options.length, 4, q.key);
      for (const o of q.answer.options) {
        assert.equal(canFormTriangle(...parseOption(o)), o === q.answer.value, `${q.key} ${o}`);
      }
    }
  });

  test('U4-01-range：最长 = 两边之和 − 1，最短 = 两边之差 + 1', () => {
    const modes = new Set();
    for (const q of ALL['U4-01-range']) {
      const { a, b, mx } = q.params;
      modes.add(mx);
      const v = Number(q.answer.value);
      assert.equal(v, mx ? a + b - 1 : Math.abs(a - b) + 1, q.key);
      assert.ok(canFormTriangle(a, b, v), q.key);
      assert.equal(canFormTriangle(a, b, mx ? v + 1 : v - 1), false, q.key);
    }
    assert.deepEqual([...modes].sort(), [0, 1]);
  });

  test('U4-01-judge：对错和 canFormTriangle 一致，两种答案都出现', () => {
    const seen = new Set();
    for (const q of ALL['U4-01-judge']) {
      const right = canFormTriangle(...nums(q.params.s)) ? '对' : '错';
      assert.equal(q.answer.value, right, q.key);
      seen.add(right);
    }
    assert.equal(seen.size, 2);
  });

  test('U4-02-third：三个角加起来 180°', () => {
    for (const q of ALL['U4-02-third']) {
      const { a, b } = q.params;
      assert.equal(a + b + Number(q.answer.value), 180, q.key);
    }
  });

  test('U4-02-right：90° + 已知角 + 答案 = 180°', () => {
    for (const q of ALL['U4-02-right']) {
      assert.equal(90 + q.params.a + Number(q.answer.value), 180, q.key);
    }
  });

  test('U4-03-which：只有正确选项的和是 180°', () => {
    for (const q of ALL['U4-03-which']) {
      for (const o of q.answer.options) {
        const angles = parseOption(o);
        assert.equal(angles.length, 3, q.key);
        assert.equal(total(angles) === 180, o === q.answer.value, `${q.key} ${o}`);
      }
    }
  });

  test('U4-03-judge：按第三个角判断，三种说法、两种答案都出现', () => {
    const claims = new Set();
    const seen = new Set();
    for (const q of ALL['U4-03-judge']) {
      const { a, b, cl } = q.params;
      const c = 180 - a - b;
      const truth = cl === 'acute' ? c < 90 : cl === 'obtuse' ? c > 90 : c === 90;
      assert.equal(q.answer.value, truth ? '对' : '错', q.key);
      claims.add(cl);
      seen.add(q.answer.value);
    }
    assert.equal(claims.size, 3);
    assert.equal(seen.size, 2);
  });

  test('U4-03-quad：四个角加起来 360°', () => {
    for (const q of ALL['U4-03-quad']) {
      const { a, b, c } = q.params;
      assert.equal(a + b + c + Number(q.answer.value), 360, q.key);
    }
  });

  test('U4-03-polygon：180° × (n − 2)，四到七边形都出现', () => {
    const ns = new Set();
    for (const q of ALL['U4-03-polygon']) {
      const { n } = q.params;
      ns.add(n);
      assert.equal(Number(q.answer.value), 180 * (n - 2), q.key);
    }
    assert.deepEqual([...ns].sort(), [4, 5, 6, 7]);
  });

  test('U4-03-big：答案是第三个角，而且比另外两个都大', () => {
    for (const q of ALL['U4-03-big']) {
      const { a, b } = q.params;
      const v = Number(q.answer.value);
      assert.equal(a + b + v, 180, q.key);
      assert.ok(v > a && v > b, q.key);
    }
  });
});
