/**
 * 可复现的随机数
 *
 * 出题不用 Math.random()，一律用本模块：同一个种子出的卷子完全一样，
 * 方便家长复查，也方便写测试。
 *
 * 用法：
 *   import { createRng, newSeed } from './rng.js';
 *   const paper = createRng(newSeed());     // 每张卷一个种子，存进记录
 *   const q1 = paper.fork('U1-05#1');        // 每道题一个子种子
 *   q1.int(1, 9);                            // 1–9 的整数
 *   q1.dec('0.01', '9.99', 2, { exact: true }); // 两位小数，末位不为 0
 *
 * fork 只看原始种子和标签，和已经取过多少个数无关。
 * 改了一道题的出题代码，其他题的数字不会跟着变。
 */

import { D, withScale, shift, digitAt, lt } from './decimal.js';

/** 把任意文字变成 32 位种子（FNV-1a）。 */
export function hashSeed(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 生成一个新的随机种子（浏览器和 Node 都有 crypto）。 */
export function newSeed() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

function toSeed(seed) {
  if (typeof seed === 'string') return hashSeed(seed);
  if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) return seed >>> 0;
  throw new RangeError(`种子必须是 0–4294967295 的整数或字符串：${seed}`);
}

const MAX_TRIES = 1000;

/**
 * 创建随机数发生器（mulberry32）。
 * seed：0–4294967295 的整数，或任意字符串。
 */
export function createRng(seed) {
  const base = toSeed(seed);
  let a = base | 0;

  /** [0, 1) 之间的随机数 */
  function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** lo 到 hi 之间的整数，两端都包括。 */
  function int(lo, hi) {
    if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) {
      throw new RangeError(`int：上下限必须是整数：${lo}, ${hi}`);
    }
    if (lo > hi) throw new RangeError(`int：下限大于上限：${lo} > ${hi}`);
    return lo + Math.floor(next() * (hi - lo + 1));
  }

  function pick(list) {
    if (!Array.isArray(list) || list.length === 0) throw new RangeError('pick：列表不能为空');
    return list[int(0, list.length - 1)];
  }

  /** 打乱顺序，返回新数组，不改原数组。 */
  function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** 不重复地取 k 个。 */
  function sample(list, k) {
    if (!Number.isInteger(k) || k < 0 || k > list.length) {
      throw new RangeError(`sample：k 必须在 0–${list.length} 之间：${k}`);
    }
    return shuffle(list).slice(0, k);
  }

  /** 以概率 p 返回 true。 */
  function chance(p) {
    if (!(p >= 0 && p <= 1)) throw new RangeError(`chance：概率必须在 0–1 之间：${p}`);
    return next() < p;
  }

  /**
   * lo 到 hi 之间、最多 scale 位小数的随机小数（Dec），两端都包括。
   * lo、hi 必须能写成 scale 位小数，且 0 ≤ lo ≤ hi（本册不出负数）。
   * opts.exact = true：小数恰好 scale 位，末位不为 0（如 2.35，不会出 2.30）。
   * opts.reject(x)：返回 true 时重抽，用来排除不想要的数（如整数、和上次相同）。
   * 结果已去掉末尾的 0。
   */
  function dec(lo, hi, scale, { exact = false, reject } = {}) {
    if (!Number.isInteger(scale) || scale < 0) throw new RangeError(`dec：小数位数非法：${scale}`);
    const loU = withScale(D(lo), scale).n;
    const hiU = withScale(D(hi), scale).n;
    if (loU < 0n) throw new RangeError(`dec：下限不能是负数：${lo}`);
    if (loU > hiU) throw new RangeError(`dec：下限大于上限：${lo} > ${hi}`);
    if (hiU > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`dec：范围太大：${hi}`);
    const l = Number(loU);
    const h = Number(hiU);
    for (let i = 0; i < MAX_TRIES; i++) {
      const x = shift(D(int(l, h)), -scale);
      if (exact && scale > 0 && digitAt(x, -scale) === 0) continue;
      if (reject && reject(x)) continue;
      return x;
    }
    throw new Error(`dec：${MAX_TRIES} 次都没抽到符合条件的数（${lo}–${hi}，${scale} 位）`);
  }

  /**
   * 反复抽取，直到 accept 返回 true。gen 接收本发生器。
   * 用于带约束的出题，比如“三条边能围成三角形”“商是整数”。
   */
  function until(gen, accept, tries = MAX_TRIES) {
    for (let i = 0; i < tries; i++) {
      const x = gen(rng);
      if (accept(x)) return x;
    }
    throw new Error(`until：${tries} 次都没抽到符合条件的结果`);
  }

  /** 派生子发生器，只取决于原始种子和标签。 */
  function fork(label) {
    return createRng(hashSeed(`${base}:${label}`));
  }

  const rng = Object.freeze({
    seed: base,
    next,
    int,
    pick,
    shuffle,
    sample,
    chance,
    dec,
    until,
    fork,
  });
  return rng;
}

/** 在 [lo, hi] 里抽一个和 prev 不同的小数，用于“相邻两次参数不能相同”。 */
export function decNot(rng, prev, lo, hi, scale, opts = {}) {
  const { reject } = opts;
  return rng.dec(lo, hi, scale, {
    ...opts,
    reject: (x) => (prev != null && !lt(x, prev) && !lt(prev, x)) || (reject ? reject(x) : false),
  });
}
