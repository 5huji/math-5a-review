/**
 * 第一单元 小数的意义和性质：题型模板
 * 对应设计文档第 4 节 U1-01 ~ U1-07。模板格式见 common.js。
 */

import { D, add, sub, shift, withScale, trim, roundTo, raw, str, digitAt, cmp } from '../core/decimal.js';
import { BLANK, defineTemplate, decAnswer, choiceAnswer, mistakes } from './common.js';

const UNIT = ['1', '0.1', '0.01', '0.001'];
const TIMES = ['1', '10', '100', '1000'];
const PART = ['1', '1/10', '1/100', '1/1000'];
const PLACES_CN = ['整数', '一位小数', '两位小数', '三位小数'];
const NEXT_PLACE = ['十分位', '百分位', '千分位'];
const CN = '零一二三四五六七八九';

// ---------- 读法 ----------

/** 0–9999 的整数读法：1050 → 一千零五十，10 → 十。 */
export function readInt(n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) throw new RangeError(`readInt 只支持 0–9999：${n}`);
  if (n === 0) return '零';
  const units = ['', '十', '百', '千'];
  const ds = String(n).split('').map(Number);
  let out = '';
  let zero = false;
  ds.forEach((d, i) => {
    if (d === 0) {
      zero = true;
      return;
    }
    if (zero && out) out += '零';
    zero = false;
    out += CN[d] + units[ds.length - 1 - i];
  });
  return out.startsWith('一十') ? out.slice(1) : out;
}

/** 小数读法：'42.095' → 四十二点零九五。小数部分逐位读。 */
export function readDecimal(text) {
  const [ip, fp = ''] = String(text).split('.');
  const head = readInt(Number(ip));
  return fp ? `${head}点${[...fp].map((d) => CN[Number(d)]).join('')}` : head;
}

function digits(rng, len, lastNonZero = true) {
  return Array.from({ length: len }, (_, i) => (lastNonZero && i === len - 1 ? rng.int(1, 9) : rng.int(0, 9)));
}

// ---------- U1-01 小数的意义与计数单位 ----------

const U1_01_COUNT = defineTemplate({
  id: 'U1-01-count', kp: 'U1-01', type: 'fill', seconds: 30,
  gen(rng) {
    const s = rng.int(1, 3);
    const x = rng.dec('0', ['', '9.9', '9.99', '2.999'][s], s, { exact: true });
    const k = rng.int(s, Math.min(3, s + 1));
    const answer = decAnswer(shift(x, k));
    return {
      params: { x: raw(x), k },
      prompt: `${raw(x)} 里有${BLANK}个 ${UNIT[k]}。`,
      answer,
      mistakes: mistakes(answer, [
        [shift(x, k - 1), 'concept.counting-unit'],
        [digitAt(x, -s), 'concept.counting-unit'],
      ]),
      explain: `以 ${UNIT[k]} 为计数单位来数：${raw(x)} 的小数点向右移动 ${k} 位是 ${answer.value}，所以有 ${answer.value} 个 ${UNIT[k]}。`,
    };
  },
});

const COMPOSE_PAIRS = [[0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

const U1_01_COMPOSE = defineTemplate({
  id: 'U1-01-compose', kp: 'U1-01', type: 'fill', seconds: 30,
  gen(rng) {
    const [i, j] = rng.pick(COMPOSE_PAIRS);
    const a = rng.int(1, 9);
    const b = rng.int(1, 9);
    const pa = shift(D(a), -i);
    const pb = shift(D(b), -j);
    const answer = decAnswer(add(pa, pb));
    return {
      params: { a, i, b, j },
      prompt: `由 ${a} 个 ${UNIT[i]} 和 ${b} 个 ${UNIT[j]} 组成的数是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [j - 1 > i ? add(pa, shift(D(b), -(j - 1))) : null, 'concept.place-value'],
        [`${a}.${b}`, 'concept.place-value'],
      ]),
      explain: `${a} 个 ${UNIT[i]} 是 ${str(pa)}，${b} 个 ${UNIT[j]} 是 ${str(pb)}，合起来是 ${answer.value}。空着的数位上要写 0。`,
    };
  },
});

// ---------- U1-02 读写小数 ----------

const U1_02_WRITE = defineTemplate({
  id: 'U1-02-write', kp: 'U1-02', type: 'fill', seconds: 25,
  gen(rng) {
    const ip = rng.pick([rng.int(0, 9), rng.int(10, 99), rng.int(100, 999)]);
    const p = rng.int(1, 3);
    const ds = digits(rng, p);
    if (p >= 2 && rng.chance(0.5)) ds[0] = 0;
    const text = `${ip}.${ds.join('')}`;
    const answer = decAnswer(text);
    const noZero = ds.filter((d) => d !== 0).join('');
    return {
      params: { text },
      prompt: `“${readDecimal(text)}”写作${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [[`${ip}.${noZero}`, 'concept.zero-in-decimal']]),
      explain: `整数部分按整数的写法写，“点”写成小数点，小数部分逐位写；读到“零”的地方要写 0：${text}。`,
    };
  },
});

// ---------- U1-03 小数的性质 ----------

const U1_03_PAD = defineTemplate({
  id: 'U1-03-pad', kp: 'U1-03', type: 'fill', seconds: 25,
  gen(rng) {
    const s = rng.int(0, 2);
    const x = s === 0 ? D(rng.int(1, 99)) : rng.dec('0', s === 1 ? '9.9' : '9.99', s, { exact: true });
    const target = rng.int(Math.max(2, s + 1), 3);
    const answer = decAnswer(x, target);
    return {
      params: { x: raw(x), target },
      prompt: `不改变大小，把 ${raw(x)} 改写成${PLACES_CN[target]}：${BLANK}`,
      answer,
      mistakes: mistakes(answer, [[shift(x, -(target - s)), 'concept.decimal-property']]),
      explain: `${s === 0 ? '整数先点上小数点，' : ''}在小数末尾添上 0，小数的大小不变：${raw(x)} = ${answer.value}。0 要添在末尾，不能添在数字前面。`,
    };
  },
});

const U1_03_SIMPLIFY = defineTemplate({
  id: 'U1-03-simplify', kp: 'U1-03', type: 'fill', seconds: 25,
  gen(rng) {
    const ip = rng.pick([0, rng.int(1, 9), rng.int(1, 9) * 10, rng.int(1, 9) * 100 + rng.int(1, 9)]);
    const p = rng.int(1, 2);
    const ds = digits(rng, p);
    if (p === 2 && rng.chance(0.5)) ds[0] = 0;
    const text = `${ip}.${ds.join('')}${'0'.repeat(rng.int(1, 2))}`;
    const x = trim(D(text));
    const answer = decAnswer(x, x.s);
    return {
      params: { text },
      prompt: `根据小数的性质，把 ${text} 化简：${BLANK}`,
      answer,
      mistakes: mistakes(answer, [[text.replace(/0/g, ''), 'concept.decimal-property']]),
      explain: `只有小数末尾的 0 可以去掉，中间的 0 和整数部分的 0 不能去掉：${text} = ${answer.value}。`,
    };
  },
});

// ---------- U1-04 比较大小 ----------

const U1_04_COMPARE = defineTemplate({
  id: 'U1-04-compare', kp: 'U1-04', type: 'choice', seconds: 20,
  gen(rng) {
    const ip = rng.int(0, 9);
    const s = rng.int(1, 2);
    let short;
    let long;
    if (rng.chance(0.2)) {
      short = rng.dec(`${ip}`, `${ip}.${'9'.repeat(s)}`, s, { exact: true });
      long = withScale(short, s + rng.int(1, 2));
    } else {
      short = rng.dec(`${ip}.1`, `${ip}.${'9'.repeat(s)}`, s, { exact: true });
      const ls = s + rng.int(1, 2);
      long = rng.dec(`${ip}`, raw(sub(short, shift(D(1), -ls))), ls, { exact: true });
    }
    const longFirst = rng.chance(0.5);
    const [a, b] = longFirst ? [raw(long), raw(short)] : [raw(short), raw(long)];
    const c = cmp(a, b);
    const sym = c < 0 ? '<' : c > 0 ? '>' : '=';
    const answer = choiceAnswer(['>', '<', '='], sym);
    const looksBigger = longFirst ? '>' : '<';
    return {
      params: { a, b },
      prompt: `在 ○ 里填 >、< 或 =：${a} ○ ${b}`,
      answer,
      mistakes: mistakes(answer, [
        [looksBigger, sym === '=' ? 'concept.decimal-property' : 'concept.compare-by-length'],
      ]),
      explain: sym === '='
        ? '小数末尾添上或去掉 0，大小不变，所以两个数相等。'
        : '先比整数部分，再从十分位起一位一位地比；位数多的小数不一定大。',
    };
  },
});

// ---------- U1-05 小数点移动 ----------

const U1_05_SHIFT = defineTemplate({
  id: 'U1-05-shift', kp: 'U1-05', type: 'fill', seconds: 30,
  gen(rng) {
    const s = rng.int(0, 2);
    const x = s === 0 ? D(rng.int(1, 99)) : rng.dec('0', s === 1 ? '99.9' : '9.99', s, { exact: true });
    const k = rng.int(1, 3);
    const up = rng.chance(0.5);
    const d = up ? k : -k;
    const sd = Math.sign(d);
    const answer = decAnswer(shift(x, d));
    return {
      params: { x: raw(x), d },
      prompt: up
        ? `把 ${raw(x)} 扩大到原来的 ${TIMES[k]} 倍是${BLANK}。`
        : `把 ${raw(x)} 缩小到原来的 ${PART[k]} 是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [shift(x, d - sd), 'concept.shift-amount'],
        [shift(x, d + sd), 'concept.shift-amount'],
        [shift(x, -d), 'concept.shift-direction'],
      ]),
      explain: `${up ? '扩大' : '缩小'}到原来的 ${up ? TIMES[k] + ' 倍' : PART[k]}，小数点向${up ? '右' : '左'}移动 ${k} 位，位数不够用 0 补足：${answer.value}。`,
    };
  },
});

const U1_05_RATIO = defineTemplate({
  id: 'U1-05-ratio', kp: 'U1-05', type: 'fill', seconds: 25,
  gen(rng) {
    const s = rng.int(1, 3);
    const y = rng.dec('0', ['', '9.9', '9.99', '0.999'][s], s, { exact: true });
    const k = rng.int(1, 3);
    const x = shift(y, k);
    const answer = decAnswer(TIMES[k]);
    return {
      params: { x: raw(x), y: raw(y) },
      prompt: `${raw(x)} 是 ${raw(y)} 的${BLANK}倍。`,
      answer,
      mistakes: mistakes(answer, [
        [shift(D(1), k - 1), 'concept.shift-amount'],
        [shift(D(1), k + 1), 'concept.shift-amount'],
      ]),
      explain: `${raw(y)} 的小数点向右移动 ${k} 位得到 ${raw(x)}，所以是 ${TIMES[k]} 倍。`,
    };
  },
});

// ---------- U1-06 名数改写 ----------

const UNIT_PAIRS = [
  { big: 'm', small: 'dm', e: 1 },
  { big: 'm', small: 'cm', e: 2 },
  { big: 'm', small: 'mm', e: 3 },
  { big: 'km', small: 'm', e: 3 },
  { big: 'kg', small: 'g', e: 3 },
  { big: 't', small: 'kg', e: 3 },
  { big: '元', small: '角', e: 1 },
  { big: '元', small: '分', e: 2 },
];

const U1_06_CONVERT = defineTemplate({
  id: 'U1-06-convert', kp: 'U1-06', type: 'fill', seconds: 35,
  gen(rng) {
    const u = rng.pick(UNIT_PAIRS);
    const { big, small, e } = u;
    const mode = rng.pick(['toBig', 'toSmall', 'compound']);
    const wrongE = [e - 1, e + 1].filter((w) => w >= 1);
    const rate = `1 ${big} = ${TIMES[e]} ${small}`;
    if (mode === 'toBig') {
      const n = rng.until((g) => g.int(1, 10 ** e * 10 - 1), (v) => v % 10 ** e !== 0);
      const answer = decAnswer(shift(D(n), -e));
      return {
        params: { big, small, mode, n },
        prompt: `${n} ${small} =${BLANK}${big}`,
        answer,
        mistakes: mistakes(answer, [
          ...wrongE.map((w) => [shift(D(n), -w), 'concept.unit-rate']),
          [shift(D(n), e), 'concept.unit-direction'],
        ]),
        explain: `${rate}。小单位改写成大单位，缩小到原来的 ${PART[e]}，小数点向左移动 ${e} 位。`,
      };
    }
    if (mode === 'toSmall') {
      const x = rng.dec('0', '20', rng.int(1, e), { exact: true });
      const answer = decAnswer(shift(x, e));
      return {
        params: { big, small, mode, x: raw(x) },
        prompt: `${raw(x)} ${big} =${BLANK}${small}`,
        answer,
        mistakes: mistakes(answer, [
          ...wrongE.map((w) => [shift(x, w), 'concept.unit-rate']),
          [shift(x, -e), 'concept.unit-direction'],
        ]),
        explain: `${rate}。大单位改写成小单位，扩大到原来的 ${TIMES[e]} 倍，小数点向右移动 ${e} 位。`,
      };
    }
    const a = rng.int(1, 20);
    const b = rng.int(1, 10 ** e - 1);
    const part = shift(D(b), -e);
    const answer = decAnswer(add(a, part));
    return {
      params: { big, small, mode, a, b },
      prompt: `${a} ${big} ${b} ${small} =${BLANK}${big}`,
      answer,
      mistakes: mistakes(answer, [
        // 放在前面：b 的位数不够时，“漏写 0”和“进率用错”会算出同一个数，优先判为漏写 0
        [`${a}.${b}`, 'concept.placeholder-zero'],
        ...wrongE.map((w) => [add(a, shift(D(b), -w)), 'concept.unit-rate']),
      ]),
      explain: `${rate}，先把 ${b} ${small} 改写成 ${str(part)} ${big}，再加上 ${a} ${big}，得 ${answer.value} ${big}。`,
    };
  },
});

// ---------- U1-07 用万、亿作单位与近似数 ----------

const U1_07_WAN = defineTemplate({
  id: 'U1-07-wan', kp: 'U1-07', type: 'fill', seconds: 40,
  gen(rng) {
    const unit = rng.chance(0.7) ? { name: '万', e: 4 } : { name: '亿', e: 8 };
    if (rng.chance(0.6)) {
      const sc = rng.int(1, 2);
      const hi = (unit.e === 4 ? '999.' : '99.') + '9'.repeat(sc);
      const m = rng.dec('1', hi, sc, { exact: true });
      const n = shift(m, unit.e);
      const answer = decAnswer(m);
      return {
        params: { unit: unit.name, n: raw(n), approx: 0 },
        prompt: `${raw(n)} =${BLANK}${unit.name}`,
        answer,
        mistakes: mistakes(answer, [
          [shift(n, -(unit.e - 1)), 'calc.decimal-point'],
          [shift(n, -(unit.e + 1)), 'calc.decimal-point'],
        ]),
        explain: `从个位起向左数 ${unit.e} 位，在${unit.name}位右边点上小数点，去掉小数末尾的 0，再写上“${unit.name}”字。`,
      };
    }
    const len = unit.e + rng.int(1, 3);
    const n = D(`${rng.int(1, 9)}${digits(rng, len - 1, false).join('')}`);
    const m = shift(n, -unit.e);
    const answer = decAnswer(m, 1);
    return {
      params: { unit: unit.name, n: raw(n), approx: 1 },
      prompt: `把 ${raw(n)} 改写成用“${unit.name}”作单位的数，保留一位小数：${raw(n)} ≈${BLANK}${unit.name}`,
      answer,
      mistakes: mistakes(answer, [
        [roundTo(m, 1, 'down'), 'calc.rounding'],
        [roundTo(shift(n, -(unit.e - 1)), 1), 'calc.decimal-point'],
      ]),
      explain: `先改写成 ${str(m)}${unit.name}，再看百分位四舍五入，保留一位小数；末尾的 0 不能去掉。`,
    };
  },
});

const U1_07_ROUND = defineTemplate({
  id: 'U1-07-round', kp: 'U1-07', type: 'fill', seconds: 30,
  gen(rng) {
    const p = rng.int(0, 2);
    let text;
    if (rng.chance(0.4)) {
      // 进位后末尾是 0，如 49.973 → 50.0
      const ip = rng.int(1, 99);
      if (p === 0) {
        text = `${ip}.${rng.int(5, 9)}${rng.int(1, 9)}`;
      } else {
        const mid = digits(rng, p - 1, false).join('');
        text = `${ip}.${mid}9${rng.int(5, 9)}${rng.chance(0.5) ? rng.int(1, 9) : ''}`;
      }
    } else {
      const sc = p + rng.int(1, 2);
      text = raw(rng.dec('0', `99.${'9'.repeat(sc)}`, sc, { exact: true }));
    }
    const x = D(text);
    const answer = decAnswer(roundTo(x, p), p);
    return {
      params: { text, p },
      prompt: `${text} 保留${PLACES_CN[p]}约是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, [
        [roundTo(x, p, 'down'), 'calc.rounding'],
        [roundTo(x, p + 1), 'review.places'],
      ]),
      explain: `看${NEXT_PLACE[p]}上的数四舍五入${p > 0 ? `；保留${PLACES_CN[p]}，末尾的 0 不能去掉` : ''}：${answer.value}。`,
    };
  },
});

const U1_07_RANGE = defineTemplate({
  id: 'U1-07-range', kp: 'U1-07', type: 'fill', seconds: 45,
  gen(rng) {
    const y = rng.chance(0.5)
      ? shift(D(rng.int(1, 99)), -1)
      : rng.dec('0.11', '9.99', 2, { exact: true });
    const y2 = withScale(y, 2);
    const askMax = rng.chance(0.5);
    const answer = decAnswer(askMax ? add(y2, '0.004') : sub(y2, '0.005'), 3);
    return {
      params: { y: raw(y2), askMax: askMax ? 1 : 0 },
      prompt: `一个三位小数保留两位小数后是 ${raw(y2)}，这个三位小数最${askMax ? '大' : '小'}是${BLANK}。`,
      answer,
      mistakes: mistakes(answer, askMax
        ? [[add(y2, '0.009'), 'concept.approx-range'], [add(y2, '0.005'), 'concept.approx-range']]
        : [[sub(y2, '0.009'), 'concept.approx-range'], [sub(y2, '0.004'), 'concept.approx-range'], [y2, 'concept.approx-range']]),
      explain: askMax
        ? `最大的数是“四舍”得来的，千分位最大是 4：${answer.value}。`
        : `最小的数是“五入”得来的，由 ${raw(sub(y2, '0.01'))} 后面的千分位是 5 入上来：${answer.value}。`,
    };
  },
});

export const TEMPLATES_U1 = Object.freeze([
  U1_01_COUNT,
  U1_01_COMPOSE,
  U1_02_WRITE,
  U1_03_PAD,
  U1_03_SIMPLIFY,
  U1_04_COMPARE,
  U1_05_SHIFT,
  U1_05_RATIO,
  U1_06_CONVERT,
  U1_07_WAN,
  U1_07_ROUND,
  U1_07_RANGE,
]);
