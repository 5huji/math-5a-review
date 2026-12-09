import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import {
  D, eq, add, sub, sum, abs, gt, shift, setDigit, digitAt, isInteger, places, roundTo, sign, str, checkDecimal,
} from '../src/core/decimal.js';
import { BLANK, CAUSES, TYPES, generate } from '../src/templates/common.js';
import { TEMPLATES_U3, endAligned, digitwise } from '../src/templates/u3.js';

const SEEDS = 300;
const ALL = Object.fromEntries(
  TEMPLATES_U3.map((t) => [t.id, Array.from({ length: SEEDS }, (_, i) => generate(t, createRng(i + 1).fork(t.id)))]),
);

function countCause(list, cause) {
  return list.filter((q) => q.mistakes.some((m) => m.cause === cause)).length;
}

// ---------- 新增错因与典型错误的算法 ----------

describe('第三单元新增的错因', () => {
  test('已登记', () => {
    assert.equal(CAUSES['calc.carry'], '计算 · 进位');
    assert.equal(CAUSES['method.estimate-direction'], '方法 · 估算方向');
    assert.equal(CAUSES['method.relation'], '方法 · 数量关系');
  });
});

describe('典型错误的算法', () => {
  test('endAligned：末位对齐', () => {
    assert.equal(str(endAligned('7.92', '4.6', 'add')), '8.38');
    assert.equal(str(endAligned('12.6', '7.82', 'sub')), '-6.56');
    assert.ok(eq(endAligned('2.5', '1.3', 'add'), '3.8'), '位数相同时和正确答案一样');
    assert.ok(eq(endAligned('2.50', '1.3', 'add'), '3.8'), '先去掉末尾的 0');
  });

  test('digitwise：不进位、不退位', () => {
    assert.equal(str(digitwise('7.92', '4.6', 'add')), '1.52');
    assert.equal(str(digitwise('12.6', '7.82', 'sub')), '15.22');
    assert.ok(eq(digitwise('0.52', '52', 'add'), add('0.52', '52')), '不需要进位时和正确答案一样');
    assert.ok(eq(digitwise('3.5', '1.2', 'sub'), '2.3'), '不需要退位时和正确答案一样');
    assert.equal(str(digitwise('0', '0', 'add')), '0');
  });
});

// ---------- 第三单元模板：通用检查 ----------

describe('第三单元模板：通用检查', () => {
  test('编号唯一，以知识点开头，U3-01 ~ U3-05 都有模板', () => {
    const ids = TEMPLATES_U3.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const t of TEMPLATES_U3) {
      assert.ok(t.id.startsWith(t.kp + '-'), t.id);
      assert.ok(TYPES.includes(t.type), t.id);
      assert.ok(t.seconds >= 10 && t.seconds <= 180, t.id);
    }
    const kps = new Set(TEMPLATES_U3.map((t) => t.kp));
    for (let i = 1; i <= 5; i++) assert.ok(kps.has(`U3-0${i}`), `缺 U3-0${i}`);
  });

  for (const t of TEMPLATES_U3) {
    test(`${t.id}：${SEEDS} 个种子`, () => {
      const keys = new Set();
      let withMistakes = 0;
      for (const q of ALL[t.id]) {
        assert.equal(q.templateId, t.id);
        assert.equal(q.kp, t.kp);
        assert.ok(q.prompt.includes(BLANK), q.prompt);
        assert.ok(q.explain.length > 0, q.key);
        for (const text of [q.prompt, q.explain]) assert.doesNotMatch(text, /undefined|NaN|null|\[object/, text);
        for (const v of Object.values(q.params)) {
          assert.ok(typeof v === 'string' || Number.isInteger(v), `${q.key} 参数类型不对`);
        }
        if (q.mistakes.length > 0) withMistakes++;
        for (const m of q.mistakes) assert.ok(m.cause in CAUSES, `${q.key} ${m.cause}`);

        if (q.answer.kind === 'decimal') {
          const opts = q.answer.places === undefined ? {} : { places: q.answer.places };
          assert.equal(checkDecimal(q.answer.value, q.answer.value, opts).status, 'correct', q.key);
          assert.ok(gt(q.answer.value, 0), `${q.key} 答案应为正数`);
          if (q.answer.places === undefined) assert.equal(q.answer.value, str(q.answer.value), q.key);
          for (const m of q.mistakes) {
            assert.equal(checkDecimal(m.value, q.answer.value, opts).status, 'wrong', `${q.key} 错误答案 ${m.value}`);
          }
        } else {
          assert.equal(q.answer.kind, 'choice', q.key);
          assert.ok(q.answer.options.includes(q.answer.value), q.key);
          for (const m of q.mistakes) {
            assert.ok(q.answer.options.includes(m.value) && m.value !== q.answer.value, `${q.key} ${m.value}`);
          }
        }
        keys.add(q.key);
      }
      assert.ok(keys.size >= 30, `${t.id} 只出了 ${keys.size} 种题`);
      assert.ok(withMistakes > 0, `${t.id} 一道题都没有常见错误答案`);
      assert.deepEqual(generate(t, createRng(1).fork(t.id)), ALL[t.id][0], '同一个种子要出同样的题');
    });
  }
});

// ---------- 第三单元模板：答案另算一遍 ----------

describe('第三单元模板：答案核对', () => {
  test('U3-01-add：答案正确，两类错因都会出现', () => {
    for (const q of ALL['U3-01-add']) assert.ok(eq(q.answer.value, add(q.params.a, q.params.b)), q.key);
    assert.ok(countCause(ALL['U3-01-add'], 'calc.align') > 0, '没出现末位对齐的错误答案');
    assert.ok(countCause(ALL['U3-01-add'], 'calc.carry') > 0, '没出现不进位的错误答案');
  });

  test('U3-01-sub：答案正确，多数题被减数要补 0', () => {
    let pad = 0;
    for (const q of ALL['U3-01-sub']) {
      const { a, b } = q.params;
      assert.ok(gt(a, b), q.key);
      assert.ok(eq(q.answer.value, sub(a, b)), q.key);
      if (places(b) > places(a)) pad++;
    }
    assert.ok(pad >= SEEDS * 0.6, `需要补 0 的题只有 ${pad} 道`);
    assert.ok(countCause(ALL['U3-01-sub'], 'calc.borrow') > 0, '没出现不退位的错误答案');
  });

  test('U3-02-simplify：三种问法都出现，凑出来的是整数', () => {
    const modes = new Set();
    for (const q of ALL['U3-02-simplify']) {
      const { mode } = q.params;
      modes.add(mode);
      if (mode === 'add4') {
        const [p1, p2, q1, q2] = q.params.t.split(',');
        assert.ok(isInteger(add(p1, q1)) && isInteger(add(p2, q2)), q.key);
        assert.ok(!isInteger(p1) && !isInteger(p2), q.key);
        assert.ok(eq(q.answer.value, sum([p1, p2, q1, q2])), q.key);
      } else {
        const { a, b, c } = q.params;
        assert.ok(eq(q.answer.value, sub(sub(a, b), c)), q.key);
        if (mode === 'sub2') assert.ok(isInteger(add(b, c)), q.key);
        else assert.ok(isInteger(sub(a, b)), q.key);
        assert.ok(q.mistakes.some((m) => m.cause === 'method.sign-in-brackets'), q.key);
      }
    }
    assert.deepEqual([...modes].sort(), ['add4', 'bracket', 'sub2']);
  });

  test('U3-03-enough：按总价判断，陷阱题只看整数部分合起来是 M − 1 元', () => {
    let trap = 0;
    const seen = new Set();
    for (const q of ALL['U3-03-enough']) {
      const { M, p } = q.params;
      const prices = p.split(',');
      assert.ok(prices.length >= 2 && prices.length <= 3, q.key);
      const total = sum(prices);
      assert.equal(q.answer.value, gt(total, M) ? '不够' : '够', q.key);
      seen.add(q.answer.value);
      const ints = sum(prices.map((x) => roundTo(x, 0, 'down')));
      assert.ok(eq(ints, M - 1), q.key);
      if (q.answer.value === '不够') {
        trap++;
        assert.deepEqual(q.mistakes.map((m) => [m.value, m.cause]), [['够', 'method.estimate-direction']], q.key);
      }
    }
    assert.deepEqual([...seen].sort(), ['不够', '够'].sort());
    assert.ok(trap >= SEEDS * 0.4 && trap <= SEEDS * 0.75, `陷阱题 ${trap} 道`);
  });

  test('U3-04-diff：多或少了多少，方向和数字都对', () => {
    const ops = new Set();
    const exps = new Set();
    for (const q of ALL['U3-04-diff']) {
      const { op, x, b, exp, w } = q.params;
      ops.add(op);
      exps.add(exp);
      const d = digitAt(b, exp);
      assert.notEqual(d, w, q.key);
      assert.ok(q.prompt.includes(`上的 ${d} 看成了 ${w}`), q.key);
      const bw = setDigit(b, exp, w);
      const right = op === 'add' ? add(x, b) : sub(x, b);
      const got = op === 'add' ? add(x, bw) : sub(x, bw);
      assert.ok(gt(right, 0) && gt(got, 0), q.key);
      const diff = sub(got, right);
      assert.ok(eq(q.answer.value, abs(diff)), q.key);
      assert.ok(eq(q.answer.value, shift(Math.abs(w - d), exp)), q.key);
      assert.ok(q.prompt.includes(sign(diff) > 0 ? '结果多' : '结果少'), q.key);
    }
    assert.deepEqual([...ops].sort(), ['add', 'sub']);
    assert.deepEqual([...exps].sort((x, y) => x - y), [-2, -1]);
  });

  test('U3-04-fix：由错误结果反推出正确结果', () => {
    for (const q of ALL['U3-04-fix']) {
      const { op, b, exp, w, W } = q.params;
      const bw = setDigit(b, exp, w);
      const right = op === 'add' ? add(sub(W, bw), b) : sub(add(W, bw), b);
      assert.ok(eq(q.answer.value, right), q.key);
      const other = op === 'add' ? sub(right, b) : add(right, b);
      assert.ok(gt(other, 0), `${q.key} 另一个数应为正数`);
    }
  });

  test('U3-05-wire：第二段 = 两个和相加 − 全长', () => {
    for (const q of ALL['U3-05-wire']) {
      const { total, a, b } = q.params;
      assert.ok(eq(q.answer.value, sub(add(a, b), total)), q.key);
      assert.ok(gt(a, q.answer.value) && gt(b, q.answer.value), q.key);
      assert.ok(gt(total, a) && gt(total, b), q.key);
    }
  });

  test('U3-05-pole：入泥 + 水中（入泥 + 多出的）+ 露出', () => {
    for (const q of ALL['U3-05-pole']) {
      const { p, q: more, r } = q.params;
      assert.ok(eq(q.answer.value, sum([p, add(p, more), r])), q.key);
    }
  });

  test('U3-05-change：找回的钱 = 带的钱 − 两样东西的价钱', () => {
    for (const q of ALL['U3-05-change']) {
      const { M, a, b } = q.params;
      assert.ok(eq(q.answer.value, sub(sub(M, a), b)), q.key);
      assert.ok(q.mistakes.some((m) => m.cause === 'method.sign-in-brackets'), q.key);
    }
  });
});

test('D 能读回所有参数里的小数', () => {
  for (const list of Object.values(ALL)) {
    for (const q of list) {
      for (const v of Object.values(q.params)) {
        if (typeof v === 'string' && /^\d/.test(v) && !v.includes(',')) assert.doesNotThrow(() => D(v), q.key);
      }
    }
  }
});
