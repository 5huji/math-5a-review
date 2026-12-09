import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import {
  BLANK, CAUSES, TYPES, generate, pairAnswer, pairText, parsePair, checkPair, mistakes,
} from '../src/templates/common.js';
import { TEMPLATES_U2, N, inGrid, moveText } from '../src/templates/u2.js';

const SEEDS = 300;
const ALL = Object.fromEntries(
  TEMPLATES_U2.map((t) => [t.id, Array.from({ length: SEEDS }, (_, i) => generate(t, createRng(i + 1).fork(t.id)))]),
);

const P = (s) => s.split(',').map(Number);
const ansPt = (q) => [q.answer.col, q.answer.row];
const num = (x, y) => x - y;

// ---------- 数对答案 ----------

describe('数对答案', () => {
  test('pairAnswer 与 pairText', () => {
    const a = pairAnswer(3, 5);
    assert.equal(a.kind, 'pair');
    assert.equal(a.value, '3,5');
    assert.equal(a.col, 3);
    assert.equal(a.row, 5);
    assert.ok(Object.isFrozen(a));
    assert.equal(pairAnswer(0, 0).value, '0,0');
    assert.equal(pairText(3, 5), '(3, 5)');
    for (const [c, r] of [[-1, 2], [2, -1], [1.5, 2], [2, '3'], [NaN, 1]]) {
      assert.throws(() => pairAnswer(c, r), RangeError, `${c},${r}`);
    }
  });

  test('parsePair：接受的写法', () => {
    const ok = [
      '(3,5)', '（3，5）', '3,5', '3，5', '3、5', ' 3 , 5 ', '( 3, 5 )', '(３,５)',
      [3, 5], ['3', '5'], { col: 3, row: 5 }, { col: '3', row: ' 5 ' }, pairAnswer(3, 5),
    ];
    for (const x of ok) assert.deepEqual(parsePair(x), { col: 3, row: 5 }, JSON.stringify(x));
    assert.deepEqual(parsePair('12,10'), { col: 12, row: 10 });
  });

  test('parsePair：无法识别的返回 null', () => {
    const bad = [
      '3.5', '-1,2', '3,', ',5', '3', '3,5,7', 'a,b', '3.0,5', '', null, undefined,
      [3], [-1, 2], [1.5, 2], { col: '', row: 5 }, { col: 3 }, {},
    ];
    for (const x of bad) assert.equal(parsePair(x), null, JSON.stringify(x));
  });

  test('checkPair：对、错、无法识别', () => {
    const a = pairAnswer(3, 5);
    assert.equal(checkPair('(3, 5)', a).status, 'correct');
    assert.equal(checkPair({ col: '3', row: '5' }, a).status, 'correct');
    assert.equal(checkPair('3,5', '3,5').status, 'correct');
    assert.equal(checkPair('(5, 3)', a).status, 'wrong');
    assert.deepEqual(checkPair('(5, 3)', a).parsed, { col: 5, row: 3 });
    assert.equal(checkPair('3.5', a).status, 'invalid');
    assert.equal(checkPair('', a).parsed, null);
    assert.throws(() => checkPair('3,5', 'abc'), RangeError);
  });

  test('mistakes：数对去掉相等、重复、负数和无法识别的', () => {
    const out = mistakes(pairAnswer(3, 5), [
      [[3, 5], 'concept.coord-swap'],
      [[5, 3], 'concept.coord-swap'],
      ['(5, 3)', 'concept.translate-axis'],
      [[-1, 2], 'concept.translate-direction'],
      ['abc', 'concept.translate-direction'],
      [null, 'concept.translate-direction'],
      [{ col: 2, row: 2 }, 'concept.count-off-by-one'],
      [[0, 5], 'concept.count-off-by-one'],
    ]);
    assert.deepEqual(out.map((m) => [m.value, m.cause]), [
      ['5,3', 'concept.coord-swap'],
      ['2,2', 'concept.count-off-by-one'],
      ['0,5', 'concept.count-off-by-one'],
    ]);
  });
});

describe('第二单元新增的错因', () => {
  test('已登记', () => {
    for (const code of [
      'concept.count-off-by-one', 'concept.translate-direction', 'concept.translate-axis',
      'concept.rotate-direction', 'concept.rotate-angle', 'concept.symmetry-distance',
    ]) {
      assert.ok(code in CAUSES, code);
      assert.ok(CAUSES[code].startsWith('概念 · '), code);
    }
  });
});

describe('辅助函数', () => {
  test('moveText', () => {
    assert.equal(moveText(4, 2), '向右平移 4 格，再向上平移 2 格');
    assert.equal(moveText(-3, -1), '向左平移 3 格，再向下平移 1 格');
    assert.equal(moveText(4, 2, true), '向上平移 2 格，再向右平移 4 格');
    assert.equal(moveText(0, -3), '向下平移 3 格');
    assert.equal(moveText(-2, 0), '向左平移 2 格');
  });

  test('inGrid', () => {
    assert.ok(inGrid([1, 1]));
    assert.ok(inGrid([N, N]));
    assert.equal(inGrid([0, 1]), false);
    assert.equal(inGrid([1, 0]), false);
    assert.equal(inGrid([N + 1, 1]), false);
    assert.equal(inGrid([1, N + 1]), false);
  });
});

// ---------- 第二单元模板：通用检查 ----------

describe('第二单元模板：通用检查', () => {
  test('编号唯一，以知识点开头，U2-01 ~ U2-05 都有模板', () => {
    const ids = TEMPLATES_U2.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const t of TEMPLATES_U2) {
      assert.ok(t.id.startsWith(t.kp + '-'), t.id);
      assert.ok(TYPES.includes(t.type), t.id);
      assert.ok(t.seconds >= 10 && t.seconds <= 180, t.id);
    }
    const kps = new Set(TEMPLATES_U2.map((t) => t.kp));
    for (let i = 1; i <= 5; i++) assert.ok(kps.has(`U2-0${i}`), `缺 U2-0${i}`);
  });

  for (const t of TEMPLATES_U2) {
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

        if (q.answer.kind === 'pair') {
          assert.equal(t.type, 'pair', q.key);
          const { col, row } = q.answer;
          assert.equal(q.answer.value, `${col},${row}`, q.key);
          assert.equal(checkPair(q.answer.value, q.answer).status, 'correct', q.key);
          assert.equal(checkPair(pairText(col, row), q.answer).status, 'correct', q.key);
          assert.equal(checkPair({ col: String(col), row: String(row) }, q.answer).status, 'correct', q.key);
          assert.ok(q.explain.includes(pairText(col, row)), `${q.key} 讲解里没写出答案`);
          for (const m of q.mistakes) {
            assert.equal(checkPair(m.value, q.answer).status, 'wrong', `${q.key} 错误答案 ${m.value}`);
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

// ---------- 第二单元模板：答案另算一遍 ----------

describe('第二单元模板：答案核对', () => {
  test('U2-01-write：先列后行，总有“列和行颠倒”的错误答案', () => {
    for (const q of ALL['U2-01-write']) {
      const { c, r } = q.params;
      assert.notEqual(c, r, q.key);
      assert.deepEqual(ansPt(q), [c, r], q.key);
      assert.ok(q.prompt.includes(`第 ${c} 列第 ${r} 行`), q.key);
      assert.ok(q.mistakes.some((m) => m.value === `${r},${c}` && m.cause === 'concept.coord-swap'), q.key);
    }
  });

  test('U2-01-seat：列不变，往后行数加、往前行数减，前后都会出', () => {
    const dirs = new Set();
    for (const q of ALL['U2-01-seat']) {
      const { c, r, dr } = q.params;
      assert.ok(dr !== 0 && Math.abs(dr) <= 3, q.key);
      assert.deepEqual(ansPt(q), [c, r + dr], q.key);
      for (const v of [c, r, r + dr]) assert.ok(v >= 1 && v <= 8, q.key);
      assert.ok(q.prompt.includes(pairText(c, r)), q.key);
      assert.ok(q.prompt.includes(dr > 0 ? '正后方' : '正前方'), q.key);
      // 反方向数会走出座位表（行数小于 1）时，这个错误答案会被去掉，不要求
      if (r - dr >= 1) assert.ok(q.mistakes.some((m) => m.cause === 'concept.translate-direction'), q.key);
      dirs.add(Math.sign(dr));
    }
    assert.deepEqual([...dirs].sort(num), [-1, 1]);
  });

  test('U2-02-translate：所有点平移前后都在方格纸里，题面的说法和数对变化一致', () => {
    let shapes = 0;
    let vFirst = 0;
    const hs = new Set();
    const vs = new Set();
    for (const q of ALL['U2-02-translate']) {
      const { pts, dc, dr, i, v } = q.params;
      const list = pts.split(';').map(P);
      assert.ok(dc !== 0 || dr !== 0, q.key);
      assert.ok(list.length === 1 || list.length === 3, q.key);
      assert.ok(i >= 0 && i < list.length, q.key);
      for (const p of list) {
        assert.ok(inGrid(p), `${q.key} 平移前出界`);
        assert.ok(inGrid([p[0] + dc, p[1] + dr]), `${q.key} 平移后出界`);
      }
      const [x, y] = list[i];
      assert.deepEqual(ansPt(q), [x + dc, y + dr], q.key);
      assert.ok(q.prompt.includes(moveText(dc, dr, v === 1)), q.key);
      if (list.length === 3) shapes++;
      if (v === 1) vFirst++;
      hs.add(Math.sign(dc));
      vs.add(Math.sign(dr));
    }
    assert.ok(shapes > 0 && shapes < SEEDS, `三角形题 ${shapes} 道`);
    assert.ok(vFirst > 0, '没出现先上下、后左右的说法');
    assert.deepEqual([...hs].sort(num), [-1, 0, 1]);
    assert.deepEqual([...vs].sort(num), [-1, 0, 1]);
  });

  test('U2-03-rotate：长度不变、转了 90°、方向对，顺逆时针都会出', () => {
    const dirs = new Set();
    for (const q of ALL['U2-03-rotate']) {
      const o = P(q.params.o);
      const a = P(q.params.a);
      const to = ansPt(q);
      const v = [a[0] - o[0], a[1] - o[1]];
      const w = [to[0] - o[0], to[1] - o[1]];
      assert.ok(v[0] !== 0 || v[1] !== 0, q.key);
      assert.ok(inGrid(o) && inGrid(a) && inGrid(to), q.key);
      // 用 === 判断：0 × (−2) 得 −0，严格相等会把 −0 和 0 当成不同的值
      assert.ok(v[0] * w[0] + v[1] * w[1] === 0, `${q.key} 没有转 90°`);
      assert.equal(w[0] ** 2 + w[1] ** 2, v[0] ** 2 + v[1] ** 2, `${q.key} 长度变了`);
      // 行从下往上数：逆时针旋转时叉积为正，顺时针为负
      const cross = v[0] * w[1] - v[1] * w[0];
      assert.equal(Math.sign(cross), q.params.cw === 1 ? -1 : 1, `${q.key} 方向不对`);
      assert.ok(q.prompt.includes(q.params.cw === 1 ? '顺时针' : '逆时针'), q.key);
      for (const cause of ['concept.rotate-direction', 'concept.rotate-angle']) {
        assert.ok(q.mistakes.some((m) => m.cause === cause), `${q.key} 缺 ${cause}`);
      }
      dirs.add(q.params.cw);
    }
    assert.deepEqual([...dirs].sort(num), [0, 1]);
  });

  test('U2-04-mirror：对应点到对称轴距离相等，竖直和水平对称轴都会出', () => {
    const orient = new Set();
    for (const q of ALL['U2-04-mirror']) {
      const { k, vt } = q.params;
      const p = P(q.params.p);
      const to = ansPt(q);
      assert.ok(inGrid(p) && inGrid(to), q.key);
      if (vt === 1) {
        assert.equal(to[1], p[1], q.key);
        assert.equal(p[0] + to[0], 2 * k, q.key);
        assert.notEqual(p[0], k, q.key);
      } else {
        assert.equal(to[0], p[0], q.key);
        assert.equal(p[1] + to[1], 2 * k, q.key);
        assert.notEqual(p[1], k, q.key);
      }
      assert.ok(q.prompt.includes(vt === 1 ? '竖直' : '水平'), q.key);
      assert.ok(q.mistakes.some((m) => m.cause === 'concept.symmetry-distance'), q.key);
      orient.add(vt);
    }
    assert.deepEqual([...orient].sort(num), [0, 1]);
  });

  test('U2-05-describe：正确选项和数对变化一致，干扰项各对应一种错因，答案位置会变', () => {
    const positions = new Set();
    for (const q of ALL['U2-05-describe']) {
      const p = P(q.params.p);
      const to = P(q.params.to);
      const dc = to[0] - p[0];
      const dr = to[1] - p[1];
      assert.ok(inGrid(p) && inGrid(to), q.key);
      assert.ok(dc !== 0 && dr !== 0 && Math.abs(dc) !== Math.abs(dr), q.key);
      assert.equal(q.answer.value, moveText(dc, dr), q.key);
      assert.equal(q.answer.options.length, 4, q.key);
      assert.equal(new Set(q.answer.options).size, 4, `${q.key} 选项重复`);
      assert.deepEqual(
        q.mistakes.map((m) => m.cause).sort(),
        ['concept.count-off-by-one', 'concept.translate-axis', 'concept.translate-direction'],
        q.key,
      );
      positions.add(q.answer.options.indexOf(q.answer.value));
    }
    assert.ok(positions.size >= 3, `正确答案只出现在 ${positions.size} 个位置`);
  });
});
