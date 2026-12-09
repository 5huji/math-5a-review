/**
 * 第四单元 三角形的边与角：题型模板
 * 对应设计文档第 4 节 U4-01 ~ U4-03。全部是整数，不涉及小数除法（设计文档第 3 节）。
 * 本册没有三角形分类，题面和讲解里只说“锐角”“直角”“钝角”，不说“锐角三角形”等分类名称。
 */

import { BLANK, defineTemplate, decAnswer, choiceAnswer, mistakes } from './common.js';

const int = (n) => decAnswer(String(n));
const asc = (arr) => [...arr].sort((x, y) => x - y);
const sidesText = (arr) => arr.map((x) => `${x} cm`).join('、');
const anglesText = (arr) => arr.map((x) => `${x}°`).join('、');
const JUDGE = ['对', '错'];

/** 三条线段能不能围成三角形：两条较短的边之和大于最长边。 */
export function canFormTriangle(a, b, c) {
  const [x, y, z] = asc([a, b, c]);
  return x > 0 && x + y > z;
}

function sidesExplain(set) {
  const [x, y, z] = asc(set);
  const s = x + y;
  if (s > z) return `${x} + ${y} = ${s}，${s} > ${z}，能围成。`;
  if (s === z) return `${x} + ${y} = ${s}，正好等于 ${z}，不能围成。`;
  return `${x} + ${y} = ${s}，${s} < ${z}，不能围成。`;
}

// ---------- U4-01 三边关系 ----------

const U4_01_CHOOSE = defineTemplate({
  id: 'U4-01-choose', kp: 'U4-01', type: 'choice', seconds: 40,
  gen(rng) {
    const t = rng.until(
      (g) => {
        const a = g.int(2, 9);
        const b = g.int(2, 9);
        const ok = [a, b, g.int(Math.abs(a - b) + 1, a + b - 1)];
        const p = g.int(2, 8);
        const q = g.int(2, 8);
        const equal = [p, q, p + q];
        const m = g.int(2, 6);
        const n = g.int(2, 6);
        const short = [m, n, m + n + g.int(1, 4)];
        const u = g.int(1, 5);
        const v = g.int(1, 5);
        const short2 = [u, v, u + v + g.int(2, 6)];
        return { ok: asc(ok), equal: asc(equal), short: asc(short), short2: asc(short2) };
      },
      (o) => new Set([o.ok, o.equal, o.short, o.short2].map((s) => s.join(','))).size === 4,
    );
    const right = sidesText(t.ok);
    const eqText = sidesText(t.equal);
    const shText = sidesText(t.short);
    const sh2Text = sidesText(t.short2);
    const answer = choiceAnswer(rng.shuffle([right, eqText, shText, sh2Text]), right);
    return {
      params: { ok: t.ok.join(','), eq: t.equal.join(','), s1: t.short.join(','), s2: t.short2.join(',') },
      prompt: `下面哪一组线段能围成三角形？${BLANK}`,
      answer,
      mistakes: mistakes(answer, [
        [eqText, 'concept.triangle-sides'],
        [shText, 'concept.triangle-sides'],
        [sh2Text, 'concept.triangle-sides'],
      ]),
      explain: `看两条较短的边之和是不是大于最长的边。${sidesExplain(t.ok)}${sidesExplain(t.equal)}两边之和等于第三边时也围不成。`,
    };
  },
});

const U4_01_RANGE = defineTemplate({
  id: 'U4-01-range', kp: 'U4-01', type: 'fill', seconds: 45,
  gen(rng) {
    const [a, b] = rng.until((g) => [g.int(3, 20), g.int(3, 20)], ([x, y]) => Math.abs(x - y) >= 2);
    const askMax = rng.chance(0.5);
    const diff = Math.abs(a - b);
    const value = askMax ? a + b - 1 : diff + 1;
    const answer = int(value);
    return {
      params: { a, b, mx: askMax ? 1 : 0 },
      prompt: `一个三角形的两条边分别是 ${a} cm 和 ${b} cm，第三条边的长度是整厘米数。第三条边最${askMax ? '长' : '短'}是${BLANK} cm。`,
      answer,
      mistakes: mistakes(answer, askMax
        ? [[a + b, 'concept.triangle-sides'], [diff + 1, 'method.relation']]
        : [[diff, 'concept.triangle-sides'], [a + b - 1, 'method.relation']]),
      explain: askMax
        ? `第三条边要小于两边之和 ${a} + ${b} = ${a + b}，不能等于 ${a + b}，所以最长是 ${value} cm。`
        : `第三条边要大于两边之差 ${Math.max(a, b)} − ${Math.min(a, b)} = ${diff}，不能等于 ${diff}，所以最短是 ${value} cm。`,
    };
  },
});

const U4_01_JUDGE = defineTemplate({
  id: 'U4-01-judge', kp: 'U4-01', type: 'judge', seconds: 20,
  gen(rng) {
    const kind = rng.pick(['ok', 'equal', 'equal', 'short']);
    const x = rng.int(2, 9);
    const y = rng.int(2, 9);
    const z = kind === 'ok' ? rng.int(Math.abs(x - y) + 1, x + y - 1)
      : kind === 'equal' ? x + y : x + y + rng.int(1, 3);
    const set = rng.shuffle([x, y, z]);
    const can = canFormTriangle(x, y, z);
    const right = can ? '对' : '错';
    const answer = choiceAnswer(JUDGE, right);
    return {
      params: { s: set.join(',') },
      prompt: `判断：用 ${sidesText(set)} 的三根小棒，能围成一个三角形。${BLANK}`,
      answer,
      mistakes: mistakes(answer, [[can ? '错' : '对', 'concept.triangle-sides']]),
      explain: `把两根较短的小棒加起来，和最长的比：${sidesExplain(set)}`,
    };
  },
});

// ---------- U4-02 用内角和求未知角 ----------

const U4_02_THIRD = defineTemplate({
  id: 'U4-02-third', kp: 'U4-02', type: 'calc', seconds: 30,
  gen(rng) {
    const [a, b] = rng.until((g) => [g.int(15, 130), g.int(15, 130)], ([x, y]) => 180 - x - y >= 15 && x !== y);
    const c = 180 - a - b;
    const answer = int(c);
    return {
      params: { a, b },
      prompt: `一个三角形的两个内角分别是 ${a}° 和 ${b}°，第三个内角是${BLANK}°。`,
      answer,
      mistakes: mistakes(answer, [
        [360 - a - b, 'concept.angle-sum'],
        [180 - a, 'method.relation'],
        [180 - b, 'method.relation'],
        [a + b, 'method.relation'],
      ]),
      explain: `三角形的内角和是 180°：180° − ${a}° − ${b}° = ${c}°。`,
    };
  },
});

const U4_02_RIGHT = defineTemplate({
  id: 'U4-02-right', kp: 'U4-02', type: 'fill', seconds: 25,
  gen(rng) {
    const a = rng.until((g) => g.int(15, 75), (x) => x !== 45);
    const answer = int(90 - a);
    return {
      params: { a },
      prompt: `一个三角形有一个角是直角，另一个角是 ${a}°，第三个角是${BLANK}°。`,
      answer,
      mistakes: mistakes(answer, [
        [180 - a, 'concept.angle-sum'],
        [90 + a, 'method.relation'],
      ]),
      explain: `直角是 90°，不要漏算：180° − 90° − ${a}° = ${90 - a}°。`,
    };
  },
});

const U4_02_ISOSCELES = defineTemplate({
  id: 'U4-02-isosceles', kp: 'U4-02', type: 'fill', seconds: 35,
  gen(rng) {
    const askBase = rng.chance(0.5);
    if (askBase) {
      const v = 2 * rng.until((g) => g.int(10, 70), (x) => x !== 30);
      const base = (180 - v) / 2;
      const answer = int(base);
      return {
        params: { v, ab: 1 },
        prompt: `一个等腰三角形的顶角是 ${v}°，它的一个底角是${BLANK}°。`,
        answer,
        mistakes: mistakes(answer, [
          [180 - v, 'concept.isosceles-base'],
          [v, 'concept.isosceles-base'],
        ]),
        explain: `等腰三角形的两个底角相等：(180° − ${v}°) ÷ 2 = ${base}°。`,
      };
    }
    const b = rng.until((g) => g.int(25, 85), (x) => x !== 60 && x !== 45);
    const v = 180 - 2 * b;
    const answer = int(v);
    return {
      params: { b, ab: 0 },
      prompt: `一个等腰三角形的一个底角是 ${b}°，它的顶角是${BLANK}°。`,
      answer,
      mistakes: mistakes(answer, [
        [180 - b, 'concept.isosceles-base'],
        [b, 'concept.isosceles-base'],
      ]),
      explain: `两个底角都是 ${b}°：180° − ${b}° × 2 = ${v}°。`,
    };
  },
});

// ---------- U4-03 内角和的判断与拓展 ----------

function triple(g, sum) {
  return g.until(
    (h) => {
      const x = h.int(10, 140);
      const y = h.int(10, 140);
      return [x, y, sum - x - y];
    },
    (t) => t[2] >= 10 && new Set(t).size === 3,
  );
}

const U4_03_WHICH = defineTemplate({
  id: 'U4-03-which', kp: 'U4-03', type: 'choice', seconds: 35,
  gen(rng) {
    const sums = rng.shuffle([160, 170, 190, 200]).slice(0, 3);
    const t = rng.until(
      (g) => ({ ok: triple(g, 180), bad: sums.map((s) => triple(g, s)) }),
      (o) => new Set([o.ok, ...o.bad].map((s) => s.join(','))).size === 4,
    );
    const right = anglesText(t.ok);
    const wrong = t.bad.map(anglesText);
    const answer = choiceAnswer(rng.shuffle([right, ...wrong]), right);
    return {
      params: { ok: t.ok.join(','), bad: t.bad.map((s) => s.join(',')).join(';') },
      prompt: `下面哪一组度数可以是一个三角形的三个内角？${BLANK}`,
      answer,
      mistakes: mistakes(answer, wrong.map((w) => [w, 'concept.angle-sum'])),
      explain: `把三个角加起来，和必须正好是 180°：${t.ok.join('° + ')}° = 180°。其他几组的和都不是 180°。`,
    };
  },
});

const U4_03_ACUTE_JUDGE = defineTemplate({
  id: 'U4-03-judge', kp: 'U4-03', type: 'judge', seconds: 25,
  gen(rng) {
    const a = rng.int(20, 80);
    const b = rng.until((g) => g.int(20, 80), (x) => x !== a);
    const c = 180 - a - b;
    const claim = rng.pick(['acute', 'obtuse', 'right']);
    const truth = claim === 'acute' ? c < 90 : claim === 'obtuse' ? c > 90 : c === 90;
    const word = claim === 'acute' ? '锐角' : claim === 'obtuse' ? '钝角' : '直角';
    const right = truth ? '对' : '错';
    const answer = choiceAnswer(JUDGE, right);
    const kind = c < 90 ? '锐角' : c > 90 ? '钝角' : '直角';
    return {
      params: { a, b, cl: claim },
      prompt: `判断：一个三角形的两个内角是 ${a}° 和 ${b}°，第三个内角是${word}。${BLANK}`,
      answer,
      mistakes: mistakes(answer, [[truth ? '错' : '对', 'concept.angle-sum']]),
      explain: `先算第三个角：180° − ${a}° − ${b}° = ${c}°，是${kind}。`,
    };
  },
});

const U4_03_QUAD = defineTemplate({
  id: 'U4-03-quad', kp: 'U4-03', type: 'fill', seconds: 45,
  gen(rng) {
    const [a, b, c] = rng.until(
      (g) => [g.int(40, 150), g.int(40, 150), g.int(40, 150)],
      (t) => {
        const d = 360 - t[0] - t[1] - t[2];
        return d >= 40 && d <= 160;
      },
    );
    const d = 360 - a - b - c;
    const answer = int(d);
    return {
      params: { a, b, c },
      prompt: `一个四边形的三个内角分别是 ${a}°、${b}°、${c}°，第四个内角是${BLANK}°。`,
      answer,
      mistakes: mistakes(answer, [
        [180 - a - b - c, 'concept.angle-sum'],
        [540 - a - b - c, 'concept.angle-sum'],
      ]),
      explain: `四边形可以分成 2 个三角形，内角和是 180° × 2 = 360°：360° − ${a}° − ${b}° − ${c}° = ${d}°。`,
    };
  },
});

const U4_03_POLYGON = defineTemplate({
  id: 'U4-03-polygon', kp: 'U4-03', type: 'fill', seconds: 30,
  gen(rng) {
    const n = rng.int(4, 7);
    const names = { 4: '四', 5: '五', 6: '六', 7: '七' };
    const value = (n - 2) * 180;
    const answer = int(value);
    return {
      params: { n },
      prompt: `从${names[n]}边形的一个顶点出发，画出所有的对角线，把它分成几个三角形。这个${names[n]}边形的内角和是${BLANK}°。`,
      answer,
      mistakes: mistakes(answer, [
        [n * 180, 'concept.angle-sum'],
        [(n - 1) * 180, 'concept.angle-sum'],
        [360, 'concept.angle-sum'],
      ]),
      explain: `${names[n]}边形能分成 ${n} − 2 = ${n - 2} 个三角形，内角和是 180° × ${n - 2} = ${value}°。`,
    };
  },
});

const U4_03_BIG = defineTemplate({
  id: 'U4-03-big', kp: 'U4-03', type: 'fill', seconds: 30,
  gen(rng) {
    const [a, b] = rng.until((g) => [g.int(15, 60), g.int(15, 60)], ([x, y]) => x !== y && x + y < 90);
    const c = 180 - a - b;
    const answer = int(c);
    return {
      params: { a, b },
      prompt: `一个三角形里有两个角是 ${a}° 和 ${b}°，最大的那个角是${BLANK}°。`,
      answer,
      mistakes: mistakes(answer, [
        [Math.max(a, b), 'review.places'],
        [360 - a - b, 'concept.angle-sum'],
        [a + b, 'method.relation'],
      ].filter(([, cause]) => cause !== 'review.places')),
      explain: `第三个角是 180° − ${a}° − ${b}° = ${c}°，比 ${a}° 和 ${b}° 都大，所以最大的角是 ${c}°。`,
    };
  },
});

export const TEMPLATES_U4 = Object.freeze([
  U4_01_CHOOSE,
  U4_01_RANGE,
  U4_01_JUDGE,
  U4_02_THIRD,
  U4_02_RIGHT,
  U4_02_ISOSCELES,
  U4_03_WHICH,
  U4_03_ACUTE_JUDGE,
  U4_03_QUAD,
  U4_03_POLYGON,
  U4_03_BIG,
]);
