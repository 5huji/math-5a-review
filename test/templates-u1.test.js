import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { D, eq, add, sub, mul, abs, le, cmp, shift, roundTo, places, raw, str, checkDecimal } from '../src/core/decimal.js';
import {
  BLANK, CAUSES, TYPES, causeLabel, decAnswer, choiceAnswer, mistakes, defineTemplate, generate,
} from '../src/templates/common.js';
import { TEMPLATES_U1, readInt, readDecimal } from '../src/templates/u1.js';

const SEEDS = 300;
const byId = Object.fromEntries(TEMPLATES_U1.map((t) => [t.id, t]));
const ALL = Object.fromEntries(
  TEMPLATES_U1.map((t) => [t.id, Array.from({ length: SEEDS }, (_, i) => generate(t, createRng(i + 1).fork(t.id)))]),
);

// ---------- 公共部分 ----------

describe('错因清单', () => {
  test('每个错因都归在四大类之一，显示名带对应的类名', () => {
    const cat = { calc: '计算', concept: '概念', method: '方法', review: '审题' };
    for (const [code, label] of Object.entries(CAUSES)) {
      const prefix = code.split('.')[0];
      assert.ok(prefix in cat, code);
      assert.ok(label.startsWith(cat[prefix] + ' · '), `${code} ${label}`);
    }
  });

  test('causeLabel：未登记的显示“待定”', () => {
    assert.equal(causeLabel('calc.decimal-point'), '计算 · 小数点位置');
    assert.equal(causeLabel('no.such'), '待定');
  });
});

describe('答案与错误答案', () => {
  test('decAnswer：要求位数时按位数写出', () => {
    assert.equal(decAnswer('8', 2).value, '8.00');
    assert.equal(decAnswer('7.996', 2).value, '8.00');
    assert.equal(decAnswer('0.70').value, '0.7');
    assert.equal(decAnswer('0.70').places, undefined);
    assert.throws(() => decAnswer('1', -1), RangeError);
    assert.throws(() => decAnswer('1', 1.5), RangeError);
  });

  test('choiceAnswer：答案必须在选项里', () => {
    assert.equal(choiceAnswer(['>', '<', '='], '<').value, '<');
    assert.throws(() => choiceAnswer(['>', '<'], '='), RangeError);
    assert.throws(() => choiceAnswer(['>'], '>'), RangeError);
  });

  test('mistakes：去掉相等、重复、空值、负数和写不成数的', () => {
    const out = mistakes(decAnswer('0.7'), [
      ['0.70', 'calc.rounding'],
      [null, 'calc.rounding'],
      ['abc', 'calc.rounding'],
      ['-1', 'calc.rounding'],
      ['0.07', 'concept.shift-amount'],
      ['0.070', 'calc.rounding'],
      ['7', 'concept.shift-amount'],
    ]);
    assert.deepEqual(out.map((m) => [m.value, m.cause]), [['0.07', 'concept.shift-amount'], ['7', 'concept.shift-amount']]);
    assert.ok(Object.isFrozen(out));
  });

  test('mistakes：选择题只保留选项里、且不是正确答案的', () => {
    const out = mistakes(choiceAnswer(['>', '<', '='], '<'), [
      ['<', 'concept.compare-by-length'],
      ['>', 'concept.compare-by-length'],
      ['x', 'concept.compare-by-length'],
      ['>', 'concept.decimal-property'],
    ]);
    assert.deepEqual(out.map((m) => [m.value, m.cause]), [['>', 'concept.compare-by-length']]);
  });

  test('mistakes：用了清单外的错因报错', () => {
    assert.throws(() => mistakes(decAnswer('1'), [['2', 'calc.typo']]), RangeError);
  });
});

describe('defineTemplate 与 generate', () => {
  const ok = { id: 'T-1', kp: 'T', type: 'fill', seconds: 10, gen: () => ({ prompt: 'x', answer: decAnswer('1') }) };

  test('字段不对时报错', () => {
    assert.throws(() => defineTemplate({ ...ok, id: '' }), TypeError);
    assert.throws(() => defineTemplate({ ...ok, kp: undefined }), TypeError);
    assert.throws(() => defineTemplate({ ...ok, type: 'essay' }), RangeError);
    assert.throws(() => defineTemplate({ ...ok, seconds: 0 }), RangeError);
    assert.throws(() => defineTemplate({ ...ok, seconds: 1.5 }), RangeError);
    assert.throws(() => defineTemplate({ ...ok, gen: null }), TypeError);
  });

  test('generate 补上模板信息、默认值和 key', () => {
    const q = generate(defineTemplate(ok), createRng(1));
    assert.equal(q.templateId, 'T-1');
    assert.equal(q.kp, 'T');
    assert.equal(q.key, 'T-1|{}');
    assert.deepEqual(q.mistakes, []);
    assert.equal(q.explain, '');
    assert.ok(Object.isFrozen(q));
  });

  test('题目不完整时报错', () => {
    const bad = defineTemplate({ ...ok, gen: () => ({ prompt: 'x' }) });
    assert.throws(() => generate(bad, createRng(1)), /不完整/);
  });
});

describe('读法', () => {
  test('readInt', () => {
    const cases = {
      0: '零', 7: '七', 10: '十', 15: '十五', 20: '二十', 42: '四十二', 100: '一百', 105: '一百零五',
      110: '一百一十', 999: '九百九十九', 1005: '一千零五', 1050: '一千零五十', 1500: '一千五百', 9999: '九千九百九十九',
    };
    for (const [n, s] of Object.entries(cases)) assert.equal(readInt(Number(n)), s, n);
    assert.throws(() => readInt(10000), RangeError);
    assert.throws(() => readInt(-1), RangeError);
    assert.throws(() => readInt(1.5), RangeError);
  });

  test('readDecimal：小数部分逐位读', () => {
    assert.equal(readDecimal('21.9'), '二十一点九');
    assert.equal(readDecimal('42.095'), '四十二点零九五');
    assert.equal(readDecimal('0.07'), '零点零七');
    assert.equal(readDecimal('300.5'), '三百点五');
    assert.equal(readDecimal('12'), '十二');
  });
});

// ---------- 第一单元模板：通用检查 ----------

describe('第一单元模板：通用检查', () => {
  test('编号唯一，以知识点开头，U1-01 ~ U1-07 都有模板', () => {
    const ids = TEMPLATES_U1.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const t of TEMPLATES_U1) {
      assert.ok(t.id.startsWith(t.kp + '-'), t.id);
      assert.ok(TYPES.includes(t.type), t.id);
      assert.ok(t.seconds >= 10 && t.seconds <= 180, t.id);
    }
    const kps = new Set(TEMPLATES_U1.map((t) => t.kp));
    for (let i = 1; i <= 7; i++) assert.ok(kps.has(`U1-0${i}`), `缺 U1-0${i}`);
  });

  for (const t of TEMPLATES_U1) {
    test(`${t.id}：${SEEDS} 个种子`, () => {
      const keys = new Set();
      let withMistakes = 0;
      for (const q of ALL[t.id]) {
        assert.equal(q.templateId, t.id);
        assert.equal(q.kp, t.kp);
        assert.ok(q.prompt.includes(BLANK) || q.prompt.includes('○'), q.prompt);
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
          assert.ok(D(q.answer.value).n >= 0n, q.key);
          if (q.answer.places !== undefined) assert.equal(D(q.answer.value).s, q.answer.places, q.key);
          else assert.equal(q.answer.value, str(q.answer.value), q.key);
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

// ---------- 第一单元模板：答案另算一遍 ----------

describe('第一单元模板：答案核对', () => {
  test('U1-01-count：答案个计数单位合起来就是原数', () => {
    for (const q of ALL['U1-01-count']) {
      assert.ok(eq(shift(q.answer.value, -q.params.k), q.params.x), q.key);
    }
  });

  test('U1-01-compose', () => {
    for (const q of ALL['U1-01-compose']) {
      const { a, i, b, j } = q.params;
      assert.ok(eq(q.answer.value, add(shift(a, -i), shift(b, -j))), q.key);
    }
  });

  test('U1-02-write：答案就是原数，题面是它的读法', () => {
    for (const q of ALL['U1-02-write']) {
      assert.equal(q.answer.value, q.params.text, q.key);
      assert.ok(q.prompt.includes(readDecimal(q.params.text)), q.key);
    }
  });

  test('U1-03-pad：大小不变，位数等于要求', () => {
    for (const q of ALL['U1-03-pad']) {
      assert.ok(eq(q.answer.value, q.params.x), q.key);
      assert.equal(q.answer.places, q.params.target, q.key);
      assert.ok(q.params.target > places(q.params.x), q.key);
    }
  });

  test('U1-03-simplify：大小不变，末尾没有 0', () => {
    for (const q of ALL['U1-03-simplify']) {
      assert.ok(eq(q.answer.value, q.params.text), q.key);
      assert.equal(places(q.answer.value), D(q.answer.value).s, q.key);
      assert.notEqual(q.answer.value, q.params.text, q.key);
    }
  });

  test('U1-04-compare：符号正确，>、<、= 都会出现', () => {
    const seen = new Set();
    for (const q of ALL['U1-04-compare']) {
      const c = cmp(q.params.a, q.params.b);
      assert.equal(q.answer.value, c < 0 ? '<' : c > 0 ? '>' : '=', q.key);
      seen.add(q.answer.value);
    }
    assert.deepEqual([...seen].sort(), ['<', '=', '>']);
  });

  test('U1-05-shift', () => {
    for (const q of ALL['U1-05-shift']) {
      const { x, d } = q.params;
      assert.ok(d !== 0 && Math.abs(d) <= 3, q.key);
      assert.ok(eq(q.answer.value, shift(x, d)), q.key);
    }
  });

  test('U1-05-ratio：y × 答案 = x', () => {
    for (const q of ALL['U1-05-ratio']) {
      assert.ok(['10', '100', '1000'].includes(q.answer.value), q.key);
      assert.ok(eq(mul(q.params.y, q.answer.value), q.params.x), q.key);
    }
  });

  test('U1-06-convert：三种问法都出现，换算正确，会出需要补 0 的复名数', () => {
    const E = { 'm/dm': 1, 'm/cm': 2, 'm/mm': 3, 'km/m': 3, 'kg/g': 3, 't/kg': 3, '元/角': 1, '元/分': 2 };
    const modes = new Set();
    let needZero = 0;
    for (const q of ALL['U1-06-convert']) {
      const { big, small, mode } = q.params;
      const e = E[`${big}/${small}`];
      assert.ok(e, q.key);
      modes.add(mode);
      if (mode === 'toBig') assert.ok(eq(shift(q.answer.value, e), q.params.n), q.key);
      else if (mode === 'toSmall') assert.ok(eq(shift(q.answer.value, -e), q.params.x), q.key);
      else {
        const { a, b } = q.params;
        assert.ok(eq(q.answer.value, add(a, shift(b, -e))), q.key);
        if (String(b).length < e) {
          needZero++;
          assert.ok(q.mistakes.some((m) => m.cause === 'concept.placeholder-zero'), q.key);
        }
      }
    }
    assert.deepEqual([...modes].sort(), ['compound', 'toBig', 'toSmall']);
    assert.ok(needZero > 0, '没出现 4 吨 60 千克这类需要补 0 的题');
  });

  test('U1-07-wan：改写与保留一位小数', () => {
    let approx = 0;
    for (const q of ALL['U1-07-wan']) {
      const e = q.params.unit === '万' ? 4 : 8;
      if (q.params.approx === 0) {
        assert.equal(q.answer.places, undefined, q.key);
        assert.ok(eq(shift(q.answer.value, e), q.params.n), q.key);
      } else {
        approx++;
        assert.equal(q.answer.places, 1, q.key);
        assert.equal(q.answer.value, raw(roundTo(shift(q.params.n, -e), 1)), q.key);
      }
    }
    assert.ok(approx > 0 && approx < SEEDS);
  });

  test('U1-07-round：误差不超过半个单位，会出 49.973 ≈ 50.0 这类末尾是 0 的题', () => {
    let trailingZero = 0;
    for (const q of ALL['U1-07-round']) {
      const { text, p } = q.params;
      assert.equal(q.answer.places, p, q.key);
      assert.ok(le(abs(sub(q.answer.value, text)), shift(5, -(p + 1))), q.key);
      if (p > 0 && q.answer.value.endsWith('0')) trailingZero++;
    }
    assert.ok(trailingZero >= 10, `末尾是 0 的题只有 ${trailingZero} 道`);
  });

  test('U1-07-range：答案再大或再小 0.001 就不是原来的近似数', () => {
    const asks = new Set();
    for (const q of ALL['U1-07-range']) {
      const { y, askMax } = q.params;
      asks.add(askMax);
      assert.equal(q.answer.places, 3, q.key);
      assert.equal(raw(roundTo(q.answer.value, 2)), y, q.key);
      const beyond = askMax ? add(q.answer.value, '0.001') : sub(q.answer.value, '0.001');
      assert.notEqual(raw(roundTo(beyond, 2)), y, q.key);
    }
    assert.deepEqual([...asks].sort(), [0, 1]);
  });
});
