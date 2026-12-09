/**
 * 第二单元 图形的位置与运动（一）：题型模板
 * 对应设计文档第 4 节 U2-01 ~ U2-05。第一版不画图，用数对作答或选择题代替（设计文档第 9 节）。
 *
 * 两种约定，题面里都会写明：
 *   教室座位：列从左往右数，行从前往后数；
 *   方格纸：  列从左往右数，行从下往上数，从 1 开始，共 N 列 N 行。
 * 如果和课本的约定不同，改 CLASS_NOTE、GRID_NOTE 和 inGrid 即可。
 */

import { BLANK, defineTemplate, pairAnswer, pairText, choiceAnswer, mistakes } from './common.js';

export const N = 12;
const CLASS_NOTE = '（列从左往右数，行从前往后数）';
const GRID_NOTE = '（方格纸上，列从左往右数，行从下往上数）';
const NAMES = ['小明', '小红', '小刚', '小丽', '小亮', '小芳'];
const LABELS = ['A', 'B', 'C'];

export function inGrid([c, r]) {
  return c >= 1 && c <= N && r >= 1 && r <= N;
}

const show = (p) => pairText(p[0], p[1]);
const ans = (p) => pairAnswer(p[0], p[1]);

/** 平移的说法：向右平移 4 格，再向上平移 2 格。 */
export function moveText(dc, dr, vFirst = false) {
  const h = dc ? `向${dc > 0 ? '右' : '左'}平移 ${Math.abs(dc)} 格` : '';
  const v = dr ? `向${dr > 0 ? '上' : '下'}平移 ${Math.abs(dr)} 格` : '';
  return (vFirst ? [v, h] : [h, v]).filter(Boolean).join('，再');
}

function moveExplain(dc, dr) {
  const parts = [];
  if (dc) parts.push(`向${dc > 0 ? '右' : '左'}平移 ${Math.abs(dc)} 格，列数${dc > 0 ? '加' : '减'} ${Math.abs(dc)}`);
  else parts.push('左右没有移动，列数不变');
  if (dr) parts.push(`向${dr > 0 ? '上' : '下'}平移 ${Math.abs(dr)} 格，行数${dr > 0 ? '加' : '减'} ${Math.abs(dr)}`);
  else parts.push('上下没有移动，行数不变');
  return parts.join('；');
}

/** 相对位置的说法：右边 2 格、上面 1 格。 */
function rel([dx, dy]) {
  const parts = [];
  if (dx) parts.push(`${dx > 0 ? '右' : '左'}边 ${Math.abs(dx)} 格`);
  if (dy) parts.push(`${dy > 0 ? '上' : '下'}面 ${Math.abs(dy)} 格`);
  return parts.join('、');
}

// ---------- U2-01 用数对确定位置 ----------

const U2_01_WRITE = defineTemplate({
  id: 'U2-01-write', kp: 'U2-01', type: 'pair', seconds: 20,
  gen(rng) {
    const name = rng.pick(NAMES);
    const [c, r] = rng.until((g) => [g.int(1, 8), g.int(1, 8)], ([x, y]) => x !== y);
    const answer = pairAnswer(c, r);
    return {
      params: { name, c, r },
      prompt: `教室里${CLASS_NOTE}，${name}坐在第 ${c} 列第 ${r} 行，用数对表示是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [[[r, c], 'concept.coord-swap']]),
      explain: `数对先写列，再写行：第 ${c} 列第 ${r} 行写作 ${pairText(c, r)}。`,
    };
  },
});

const U2_01_SEAT = defineTemplate({
  id: 'U2-01-seat', kp: 'U2-01', type: 'pair', seconds: 30,
  gen(rng) {
    const name = rng.pick(NAMES);
    const back = rng.chance(0.5);
    const k = rng.int(1, 3);
    const c = rng.int(1, 8);
    const r = back ? rng.int(1, 8 - k) : rng.int(k + 1, 8);
    const dr = back ? k : -k;
    const s = Math.sign(dr);
    const dir = back ? '后' : '前';
    const answer = pairAnswer(c, r + dr);
    const who = k === 1 ? `紧挨着坐在${name}正${dir}方的同学` : `${name}正${dir}方第 ${k} 个座位上的同学`;
    return {
      params: { name, c, r, dr },
      prompt: `教室里${CLASS_NOTE}，${name}的位置用数对表示是 ${pairText(c, r)}。${who}，位置用数对表示是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [[c + dr, r], 'concept.coord-swap'],
        [[c, r - dr], 'concept.translate-direction'],
        [[c, r + dr + s], 'concept.count-off-by-one'],
        [k > 1 ? [c, r + dr - s] : null, 'concept.count-off-by-one'],
      ]),
      explain: `在同一列，列数不变；往${dir}数 ${k} 个座位，行数${back ? '加' : '减'} ${k}：${pairText(c, r)} → ${pairText(c, r + dr)}。`,
    };
  },
});

// ---------- U2-02 平移 ----------

const U2_02_TRANSLATE = defineTemplate({
  id: 'U2-02-translate', kp: 'U2-02', type: 'pair', seconds: 45,
  gen(rng) {
    const shape = rng.chance(0.5);
    const { pts, dc, dr } = rng.until(
      (g) => {
        const p0 = [g.int(1, N), g.int(1, N)];
        const list = shape
          ? [p0, [p0[0] + g.int(1, 4), p0[1]], [p0[0] + g.int(0, 4), p0[1] + g.int(1, 4)]]
          : [p0];
        const h = g.chance(0.85) ? g.pick([1, -1]) * g.int(1, 6) : 0;
        const v = h === 0 || g.chance(0.7) ? g.pick([1, -1]) * g.int(1, 6) : 0;
        return { pts: list, dc: h, dr: v };
      },
      (o) => o.pts.every((p) => inGrid(p) && inGrid([p[0] + o.dc, p[1] + o.dr])),
    );
    const vFirst = dc !== 0 && dr !== 0 && rng.chance(0.3);
    const i = shape ? rng.int(0, 2) : 0;
    const [x, y] = pts[i];
    const to = [x + dc, y + dr];
    const answer = ans(to);
    const sc = Math.sign(dc);
    const sr = Math.sign(dr);
    const move = moveText(dc, dr, vFirst);
    const prompt = shape
      ? `${GRID_NOTE}三角形 ABC 三个顶点的位置是 A${show(pts[0])}、B${show(pts[1])}、C${show(pts[2])}。把三角形${move}，平移后点 ${LABELS[i]} 的位置是${BLANK}。`
      : `${GRID_NOTE}点 A 的位置是 ${show([x, y])}。把点 A ${move}，平移后的位置是${BLANK}。`;
    return {
      params: { pts: pts.map((p) => p.join(',')).join(';'), dc, dr, i, v: vFirst ? 1 : 0 },
      prompt,
      answer,
      mistakes: mistakes(answer, [
        [[x + dr, y + dc], 'concept.translate-axis'],
        [[x - dc, y + dr], 'concept.translate-direction'],
        [[x + dc, y - dr], 'concept.translate-direction'],
        [[x + dc - sc, y + dr], 'concept.count-off-by-one'],
        [[x + dc, y + dr - sr], 'concept.count-off-by-one'],
      ]),
      explain: `${shape ? '图形平移时，每个顶点都向同一个方向移动同样的格数。' : ''}${moveExplain(dc, dr)}：${show([x, y])} → ${show(to)}。`,
    };
  },
});

// ---------- U2-03 旋转 ----------

const U2_03_ROTATE = defineTemplate({
  id: 'U2-03-rotate', kp: 'U2-03', type: 'pair', seconds: 60,
  gen(rng) {
    const cw = rng.chance(0.5);
    const { o, v } = rng.until(
      (g) => {
        const len = g.int(1, 4);
        const vec = g.chance(0.6)
          ? g.pick([[len, 0], [-len, 0], [0, len], [0, -len]])
          : [g.pick([1, -1]) * g.int(1, 3), g.pick([1, -1]) * g.int(1, 3)];
        return { o: [g.int(1, N), g.int(1, N)], v: vec };
      },
      // 原点、A 和三种旋转结果都要在方格纸里，错误答案也不会出界
      (t) => [[0, 0], t.v, [t.v[1], -t.v[0]], [-t.v[1], t.v[0]], [-t.v[0], -t.v[1]]]
        .every((d) => inGrid([t.o[0] + d[0], t.o[1] + d[1]])),
    );
    // 行从下往上数：顺时针 90° 把 (dx, dy) 变成 (dy, −dx)，逆时针变成 (−dy, dx)
    const w = cw ? [v[1], -v[0]] : [-v[1], v[0]];
    const other = cw ? [-v[1], v[0]] : [v[1], -v[0]];
    const a = [o[0] + v[0], o[1] + v[1]];
    const to = [o[0] + w[0], o[1] + w[1]];
    const answer = ans(to);
    const dir = cw ? '顺时针' : '逆时针';
    const rule = cw ? '右变下、下变左、左变上、上变右' : '右变上、上变左、左变下、下变右';
    return {
      params: { o: o.join(','), a: a.join(','), cw: cw ? 1 : 0 },
      prompt: `${GRID_NOTE}点 O 的位置是 ${show(o)}，点 A 的位置是 ${show(a)}。把线段 OA 绕点 O ${dir}旋转 90°，点 A 旋转后的位置是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [[o[0] + other[0], o[1] + other[1]], 'concept.rotate-direction'],
        [[o[0] - v[0], o[1] - v[1]], 'concept.rotate-angle'],
      ]),
      explain: `点 A 在点 O 的${rel(v)}。绕点 O ${dir}旋转 90°（${rule}），点 A 到了点 O 的${rel(w)}，所以位置是 ${show(to)}。`,
    };
  },
});

// ---------- U2-04 轴对称 ----------

function mirror([x, y], k, vertical) {
  return vertical ? [2 * k - x, y] : [x, 2 * k - y];
}

const U2_04_MIRROR = defineTemplate({
  id: 'U2-04-mirror', kp: 'U2-04', type: 'pair', seconds: 50,
  gen(rng) {
    const vertical = rng.chance(0.6);
    const { k, p } = rng.until(
      (g) => ({ k: g.int(3, N - 2), p: [g.int(1, N), g.int(1, N)] }),
      (t) => {
        const d = (vertical ? t.p[0] : t.p[1]) - t.k;
        return d !== 0 && Math.abs(d) <= 5 && inGrid(mirror(t.p, t.k, vertical));
      },
    );
    const d = (vertical ? p[0] : p[1]) - k;
    const to = mirror(p, k, vertical);
    const answer = ans(to);
    const near = vertical ? [to[0] + Math.sign(d), to[1]] : [to[0], to[1] + Math.sign(d)];
    const far = vertical ? [to[0] - Math.sign(d), to[1]] : [to[0], to[1] - Math.sign(d)];
    const axis = vertical
      ? `一条竖直的对称轴经过 ${pairText(k, 1)} 和 ${pairText(k, N)} 两点`
      : `一条水平的对称轴经过 ${pairText(1, k)} 和 ${pairText(N, k)} 两点`;
    const dist = Math.abs(d);
    return {
      params: { k, p: p.join(','), vt: vertical ? 1 : 0 },
      prompt: `${GRID_NOTE}${axis}。点 A 的位置是 ${show(p)}，补全轴对称图形后，点 A 的对应点位置是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [near, 'concept.symmetry-distance'],
        [far, 'concept.symmetry-distance'],
        [[to[1], to[0]], 'concept.coord-swap'],
      ]),
      explain: `点 A 到对称轴有 ${dist} 格，对应点在对称轴的另一侧，到对称轴也是 ${dist} 格。${vertical ? '行数不变，列数' : '列数不变，行数'}是 ${k} ${d > 0 ? '−' : '+'} ${dist} = ${k - d}，所以位置是 ${show(to)}。`,
    };
  },
});

// ---------- U2-05 描述图形变换 ----------

const U2_05_DESCRIBE = defineTemplate({
  id: 'U2-05-describe', kp: 'U2-05', type: 'choice', seconds: 40,
  gen(rng) {
    const { p, dc, dr } = rng.until(
      (g) => ({
        p: [g.int(1, N), g.int(1, N)],
        dc: g.pick([1, -1]) * g.int(2, 6),
        dr: g.pick([1, -1]) * g.int(1, 6),
      }),
      (t) => Math.abs(t.dc) !== Math.abs(t.dr) && inGrid([t.p[0] + t.dc, t.p[1] + t.dr]),
    );
    const to = [p[0] + dc, p[1] + dr];
    const H = dc > 0 ? '右' : '左';
    const H2 = dc > 0 ? '左' : '右';
    const V = dr > 0 ? '上' : '下';
    const a = Math.abs(dc);
    const b = Math.abs(dr);
    const opt = (h, x, y) => `向${h}平移 ${x} 格，再向${V}平移 ${y} 格`;
    const right = opt(H, a, b);
    const swapped = opt(H, b, a);
    const wrongDir = opt(H2, a, b);
    const offByOne = opt(H, a + 1, b);
    const answer = choiceAnswer(rng.shuffle([right, swapped, wrongDir, offByOne]), right);
    return {
      params: { p: p.join(','), to: to.join(',') },
      prompt: `${GRID_NOTE}图形上的点 A 从 ${show(p)} 平移到了 ${show(to)}。这个图形是怎样平移的？${BLANK}`,
      answer,
      mistakes: mistakes(answer, [
        [swapped, 'concept.translate-axis'],
        [wrongDir, 'concept.translate-direction'],
        [offByOne, 'concept.count-off-by-one'],
      ]),
      explain: `比较列数：${p[0]} → ${to[0]}，${dc > 0 ? '多' : '少'}了 ${a}，是向${H}平移 ${a} 格；比较行数：${p[1]} → ${to[1]}，${dr > 0 ? '多' : '少'}了 ${b}，是向${V}平移 ${b} 格。`,
    };
  },
});

export const TEMPLATES_U2 = Object.freeze([
  U2_01_WRITE,
  U2_01_SEAT,
  U2_02_TRANSLATE,
  U2_03_ROTATE,
  U2_04_MIRROR,
  U2_05_DESCRIBE,
]);
