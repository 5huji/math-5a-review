/**
 * 第三单元 小数加减法：题型模板
 * 对应设计文档第 4 节 U3-01 ~ U3-05。模板格式见 common.js。
 */

import {
  D, add, sub, neg, abs, sum, max, shift, withScale, trim, ceilInt, digitAt, setDigit, gt, lt, sign, str,
} from '../core/decimal.js';
import { BLANK, defineTemplate, decAnswer, choiceAnswer, mistakes } from './common.js';

const PLACE = { '-1': '十分位', '-2': '百分位' };

const ITEMS = [
  '一本故事书', '一个文具盒', '一盒彩笔', '一个笔记本', '一把直尺', '一个足球', '一瓶胶水', '一个书包',
];

function hiOf(intMax, s) {
  return s === 0 ? String(intMax) : `${intMax}.${'9'.repeat(s)}`;
}

/** 不超过 intMax.99…、恰好 s 位小数（末位不为 0）的正数；s = 0 时是 1 ~ intMax 的整数。 */
function num(rng, intMax, s) {
  return s === 0 ? D(rng.int(1, intMax)) : rng.dec('0', hiOf(intMax, s), s, { exact: true });
}

// ---------- 典型错误的算法 ----------

/** 末位对齐（忽略小数点）算出的错误结果：7.92 + 4.6 → 792 + 46 = 838 → 8.38。 */
export function endAligned(a, b, op) {
  a = trim(D(a));
  b = trim(D(b));
  const n = op === 'add' ? a.n + b.n : a.n - b.n;
  return shift(D(n), -Math.max(a.s, b.s));
}

/**
 * 逐位计算的错误结果（小数点已对齐）：
 *   加法不进位：每一位只写 (x + y) 的个位；
 *   减法不退位：每一位都用大数减小数。
 */
export function digitwise(a, b, op) {
  a = D(a);
  b = D(b);
  const s = Math.max(a.s, b.s);
  let x = withScale(a, s).n;
  let y = withScale(b, s).n;
  let out = 0n;
  let p = 1n;
  while (x > 0n || y > 0n) {
    const dx = x % 10n;
    const dy = y % 10n;
    const r = op === 'add' ? (dx + dy) % 10n : dx > dy ? dx - dy : dy - dx;
    out += r * p;
    p *= 10n;
    x /= 10n;
    y /= 10n;
  }
  return shift(D(out), -s);
}

// ---------- U3-01 小数加减竖式 ----------

const U3_01_ADD = defineTemplate({
  id: 'U3-01-add', kp: 'U3-01', type: 'calc', seconds: 40,
  gen(rng) {
    const [sa, sb] = rng.shuffle([rng.int(0, 2), rng.int(1, 2)]);
    const a = num(rng, rng.pick([9, 99]), sa);
    const b = num(rng, rng.pick([9, 99]), sb);
    const answer = decAnswer(add(a, b));
    return {
      params: { a: str(a), b: str(b) },
      prompt: `${str(a)} + ${str(b)} = ${BLANK}`,
      answer,
      mistakes: mistakes(answer, [
        [endAligned(a, b, 'add'), 'calc.align'],
        [digitwise(a, b, 'add'), 'calc.carry'],
      ]),
      explain: `列竖式时小数点对齐，也就是相同数位对齐，再按整数加法计算，满十进一：${str(a)} + ${str(b)} = ${answer.value}。`,
    };
  },
});

const U3_01_SUB = defineTemplate({
  id: 'U3-01-sub', kp: 'U3-01', type: 'calc', seconds: 45,
  gen(rng) {
    let sa;
    let sb;
    if (rng.chance(0.75)) {
      // 减数的小数位数更多，被减数要在末尾补 0，如 12.6 − 7.82
      sa = rng.int(0, 1);
      sb = rng.int(sa + 1, 2);
    } else {
      sa = rng.int(1, 2);
      sb = rng.int(1, 2);
    }
    const b = num(rng, rng.pick([9, 19]), sb);
    const a = rng.until((g) => num(g, 30, sa), (x) => gt(x, b));
    const answer = decAnswer(sub(a, b));
    return {
      params: { a: str(a), b: str(b) },
      prompt: `${str(a)} − ${str(b)} = ${BLANK}`,
      answer,
      mistakes: mistakes(answer, [
        [endAligned(a, b, 'sub'), 'calc.align'],
        [digitwise(a, b, 'sub'), 'calc.borrow'],
      ]),
      explain: `小数点对齐；被减数的小数位数不够时，在末尾添 0 再减，哪一位不够减就向前一位借 1：${str(a)} − ${str(b)} = ${answer.value}。`,
    };
  },
});

// ---------- U3-02 运算律与减法的性质 ----------

function ceilNum(x) {
  return Number(str(ceilInt(x)));
}

const U3_02_SIMPLIFY = defineTemplate({
  id: 'U3-02-simplify', kp: 'U3-02', type: 'calc', seconds: 60,
  gen(rng) {
    const mode = rng.pick(['add4', 'sub2', 'bracket']);

    if (mode === 'add4') {
      // 6.7 + 12.25 + 3.3 + 7.75：两组能凑成整数
      const pair = (s) => {
        const p = num(rng, 19, s);
        const k = ceilNum(p) + rng.int(1, 9);
        return [p, sub(k, p), k];
      };
      const [p1, q1, k1] = pair(1);
      const [p2, q2, k2] = pair(2);
      const terms = [p1, p2, q1, q2].map(str);
      const answer = decAnswer(k1 + k2);
      return {
        params: { mode, t: terms.join(',') },
        prompt: `用简便方法计算：${terms.join(' + ')} = ${BLANK}`,
        answer,
        mistakes: mistakes(answer, []),
        explain: `用加法交换律和结合律，把能凑成整数的两个数放在一起：(${str(p1)} + ${str(q1)}) + (${str(p2)} + ${str(q2)}) = ${k1} + ${k2} = ${answer.value}。`,
      };
    }

    if (mode === 'sub2') {
      // 18.75 − 0.43 − 4.57：后两个数的和是整数
      const b = num(rng, 9, 2);
      const k = ceilNum(b) + rng.int(0, 5);
      const c = sub(k, b);
      const a = add(k, num(rng, 30, rng.int(1, 2)));
      const answer = decAnswer(sub(a, k));
      return {
        params: { mode, a: str(a), b: str(b), c: str(c) },
        prompt: `用简便方法计算：${str(a)} − ${str(b)} − ${str(c)} = ${BLANK}`,
        answer,
        mistakes: mistakes(answer, [[add(sub(a, b), c), 'method.sign-in-brackets']]),
        explain: `连续减去两个数，等于减去这两个数的和：${str(a)} − (${str(b)} + ${str(c)}) = ${str(a)} − ${k} = ${answer.value}。`,
      };
    }

    // bracket：13.25 − (6.25 + 3.5)，被减数和括号里第一个数的差是整数
    const c = num(rng, 9, rng.int(1, 2));
    const k = ceilNum(c) + rng.int(1, 9);
    const b = num(rng, 19, 2);
    const a = add(b, k);
    const answer = decAnswer(sub(k, c));
    return {
      params: { mode, a: str(a), b: str(b), c: str(c) },
      prompt: `用简便方法计算：${str(a)} − (${str(b)} + ${str(c)}) = ${BLANK}`,
      answer,
      mistakes: mistakes(answer, [[add(sub(a, b), c), 'method.sign-in-brackets']]),
      explain: `减去两个数的和，等于连续减去这两个数；去掉括号后，括号里的“+”要变成“−”：${str(a)} − ${str(b)} − ${str(c)} = ${k} − ${str(c)} = ${answer.value}。`,
    };
  },
});

// ---------- U3-03 估算钱够不够 ----------

const U3_03_ENOUGH = defineTemplate({
  id: 'U3-03-enough', kp: 'U3-03', type: 'choice', seconds: 50,
  gen(rng) {
    const M = rng.pick([20, 30, 50, 100]);
    const n = rng.int(2, 3);
    // 陷阱题：只看整数部分合起来是 M − 1 元，看起来够，加上小数部分其实超了
    const trap = rng.chance(0.6);
    const cuts = rng.sample(Array.from({ length: M - 2 }, (_, i) => i + 1), n - 1).sort((x, y) => x - y);
    const bounds = [0, ...cuts, M - 1];
    const ints = bounds.slice(1).map((v, i) => v - bounds[i]);
    const s = rng.int(1, 2);
    const fracs = rng.until(
      (g) => Array.from({ length: n }, () => g.dec('0', s === 1 ? '0.9' : '0.99', s, { exact: true })),
      (fs) => (trap ? gt(sum(fs), 1) : lt(sum(fs), 1)),
    );
    const prices = ints.map((v, i) => add(v, fracs[i]));
    const total = sum(prices);
    const enough = !gt(total, M);
    const answer = choiceAnswer(['够', '不够'], enough ? '够' : '不够');
    const names = rng.sample(ITEMS, n);
    const list = names.map((nm, i) => `${nm} ${str(prices[i])} 元`).join('、');
    const expr = prices.map(str).join(' + ');
    return {
      params: { M, p: prices.map(str).join(',') },
      prompt: `妈妈带了 ${M} 元，想买${list}。带的钱够吗？填“够”或“不够”：${BLANK}`,
      answer,
      mistakes: mistakes(answer, trap ? [['够', 'method.estimate-direction']] : []),
      explain: (trap ? `只看整数部分合起来是 ${M - 1} 元，好像够；但小数部分加起来超过了 1 元。` : '')
        + `精确算：${expr} = ${str(total)}（元），比 ${M} 元${enough ? '少，够' : '多，不够'}。看钱够不够，要把价钱往大估。`,
    };
  },
});

// ---------- U3-04 看错数位 ----------

function misread(rng) {
  const op = rng.pick(['add', 'sub']);
  const b = num(rng, 19, 2);
  const exp = rng.pick([-1, -2]);
  const d = digitAt(b, exp);
  const w = rng.until((g) => g.int(0, 9), (v) => v !== d);
  const bw = setDigit(b, exp, w);
  const x = op === 'add'
    ? num(rng, 50, rng.int(1, 2))
    : add(max(b, bw), num(rng, 30, rng.int(1, 2)));
  const delta = sub(bw, b); // 看错后，b 变大（正）或变小（负）了多少
  const dr = op === 'add' ? delta : neg(delta); // 结果因此变了多少
  return { op, b, exp, d, w, bw, x, delta, dr };
}

const OP = { add: { sym: '+', verb: '加', who: '加数', res: '和' }, sub: { sym: '−', verb: '减', who: '减数', res: '差' } };

const U3_04_DIFF = defineTemplate({
  id: 'U3-04-diff', kp: 'U3-04', type: 'fill', seconds: 50,
  gen(rng) {
    const { op, b, exp, d, w, bw, x, delta, dr } = misread(rng);
    const o = OP[op];
    const more = sign(dr) > 0;
    const answer = decAnswer(abs(dr));
    return {
      params: { op, x: str(x), b: str(b), exp, w },
      prompt: `计算 ${str(x)} ${o.sym} ${str(b)} 时，把 ${str(b)} 的${PLACE[exp]}上的 ${d} 看成了 ${w}，得到的结果比正确结果${more ? '多' : '少'}${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [Math.abs(w - d), 'concept.place-value'],
        [shift(abs(dr), 1), 'concept.place-value'],
      ]),
      explain: `${PLACE[exp]}上的 ${d} 看成 ${w}，${str(b)} 就变成了 ${str(bw)}，${o.who}${sign(delta) > 0 ? '大' : '小'}了 ${str(abs(delta))}，所以${o.res}${more ? '多' : '少'}了 ${answer.value}。`,
    };
  },
});

const U3_04_FIX = defineTemplate({
  id: 'U3-04-fix', kp: 'U3-04', type: 'app', seconds: 75,
  gen(rng) {
    const { op, b, exp, d, w, bw, x, delta, dr } = misread(rng);
    const o = OP[op];
    const W = op === 'add' ? add(x, bw) : sub(x, bw);
    const answer = decAnswer(sub(W, dr));
    const up = sign(dr) > 0;
    return {
      params: { op, b: str(b), exp, w, W: str(W) },
      prompt: `小明计算一个数${o.verb} ${str(b)} 时，把 ${str(b)} 的${PLACE[exp]}上的 ${d} 看成了 ${w}，算得 ${str(W)}。正确的结果是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [add(W, dr), 'method.relation'],
        [sub(W, shift(dr, 1)), 'concept.place-value'],
        [sub(W, shift(dr, -1)), 'concept.place-value'],
      ]),
      explain: `看错后${o.verb}的是 ${str(bw)}，比 ${str(b)} ${sign(delta) > 0 ? '大' : '小'} ${str(abs(delta))}，算得的结果因此${up ? '多' : '少'}了 ${str(abs(dr))}。正确结果是 ${str(W)} ${up ? '−' : '+'} ${str(abs(dr))} = ${answer.value}。`,
    };
  },
});

// ---------- U3-05 多步加减应用题 ----------

const U3_05_WIRE = defineTemplate({
  id: 'U3-05-wire', kp: 'U3-05', type: 'app', seconds: 90,
  gen(rng) {
    const [s1, s2, s3] = [0, 0, 0].map(() => rng.dec('0.5', '6', 1, { exact: true }));
    const total = sum([s1, s2, s3]);
    const a = add(s1, s2);
    const b = add(s2, s3);
    const answer = decAnswer(s2);
    return {
      params: { total: str(total), a: str(a), b: str(b) },
      prompt: `一根电线长 ${str(total)} m，剪成 3 段。第一段和第二段合起来长 ${str(a)} m，第二段和第三段合起来长 ${str(b)} m。第二段长${BLANK}m。`,
      answer,
      mistakes: mistakes(answer, [
        [sub(total, a), 'method.relation'],
        [sub(total, b), 'method.relation'],
        [add(a, b), 'method.relation'],
      ]),
      explain: `${str(a)} + ${str(b)} = ${str(add(a, b))}（m），把第二段多算了一次，比全长多出的就是第二段：${str(add(a, b))} − ${str(total)} = ${answer.value}（m）。`,
    };
  },
});

const U3_05_POLE = defineTemplate({
  id: 'U3-05-pole', kp: 'U3-05', type: 'app', seconds: 75,
  gen(rng) {
    const p = rng.dec('0.3', '1.5', 1, { exact: true });
    const q = rng.dec('0.2', '2', 1, { exact: true });
    const r = rng.dec('0.5', '2.5', rng.int(1, 2), { exact: true });
    const water = add(p, q);
    const answer = decAnswer(sum([p, water, r]));
    return {
      params: { p: str(p), q: str(q), r: str(r) },
      prompt: `把一根竹竿垂直插入水池，入泥部分长 ${str(p)} m，水中部分比入泥部分长 ${str(q)} m，露出水面的部分长 ${str(r)} m。这根竹竿长${BLANK}m。`,
      answer,
      mistakes: mistakes(answer, [
        [sum([p, q, r]), 'method.relation'],
        [add(water, r), 'method.relation'],
      ]),
      explain: `先求水中部分：${str(p)} + ${str(q)} = ${str(water)}（m）；竹竿长 = 入泥 + 水中 + 露出：${str(p)} + ${str(water)} + ${str(r)} = ${answer.value}（m）。`,
    };
  },
});

const U3_05_CHANGE = defineTemplate({
  id: 'U3-05-change', kp: 'U3-05', type: 'app', seconds: 60,
  gen(rng) {
    const M = rng.pick([20, 50, 100]);
    const top = Math.floor(M / 2) - 1;
    const a = num(rng, top, rng.int(1, 2));
    const b = num(rng, top, rng.int(1, 2));
    const spent = add(a, b);
    const answer = decAnswer(sub(M, spent));
    const [n1, n2] = rng.sample(ITEMS, 2);
    return {
      params: { M, a: str(a), b: str(b) },
      prompt: `小红带了 ${M} 元，买了${n1} ${str(a)} 元、${n2} ${str(b)} 元，应找回${BLANK}元。`,
      answer,
      mistakes: mistakes(answer, [[add(sub(M, a), b), 'method.sign-in-brackets']]),
      explain: `${M} − ${str(a)} − ${str(b)} = ${answer.value}（元）；也可以先算一共花了 ${str(a)} + ${str(b)} = ${str(spent)}（元），再算 ${M} − ${str(spent)}。`,
    };
  },
});

export const TEMPLATES_U3 = Object.freeze([
  U3_01_ADD,
  U3_01_SUB,
  U3_02_SIMPLIFY,
  U3_03_ENOUGH,
  U3_04_DIFF,
  U3_04_FIX,
  U3_05_WIRE,
  U3_05_POLE,
  U3_05_CHANGE,
]);
