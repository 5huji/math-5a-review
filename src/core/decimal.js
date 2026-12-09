/**
 * 精确十进制小数运算
 *
 * 题目里的数一律用本模块计算，不用 JS 浮点数。
 * 浮点数会算出 0.1 + 0.2 = 0.30000000000000004、2.35 × 4 = 9.399999999999999，
 * 拿来出题和判分都会出错。
 *
 * 表示：{ n: BigInt, s: 整数 ≥ 0 }，值 = n ÷ 10^s。例：12.50 → { n: 1250n, s: 2 }。
 * s 记录“写了几位小数”：8 和 8.00 数值相等但 s 不同，判“保留两位小数”时要用。
 * 对象不可变，所有运算都返回新对象。
 *
 * 用法：
 *   import { D, add, mul, str, fixed } from './decimal.js';
 *   str(add('7.92', '4.6'))       // '12.52'
 *   fixed(mul('5.53', '2.8'), 1)  // '15.5'
 * 参数可以是 Dec、字符串、整数或 bigint。小数请尽量用字符串传入，
 * 不要先用浮点数算好再传进来（D(0.1 + 0.2) 拿到的已经是错的数）。
 */

export const MAX_SCALE = 12;

const P10 = [];
function pow10(k) {
  if (!Number.isInteger(k) || k < 0) throw new RangeError(`pow10：k 必须是非负整数，收到 ${k}`);
  if (P10[k] === undefined) P10[k] = 10n ** BigInt(k);
  return P10[k];
}

function absBig(n) {
  return n < 0n ? -n : n;
}

const proto = {
  toString() {
    return format(this);
  },
  // 存进 IndexedDB 或导出 JSON 时保留原有位数，D() 能原样读回
  toJSON() {
    return format(this);
  },
};

function make(n, s) {
  if (!Number.isInteger(s) || s < 0) throw new RangeError(`非法的小数位数：${s}`);
  const d = Object.create(proto);
  d.n = n;
  d.s = s;
  return Object.freeze(d);
}

export function isDec(x) {
  return x != null && typeof x === 'object' && Object.getPrototypeOf(x) === proto;
}

export const ZERO = make(0n, 0);
export const ONE = make(1n, 0);

// ---------- 构造 ----------

const STRICT_RE = /^([+-]?)(\d*)(?:\.(\d*))?$/;

function parseStrict(text) {
  const m = STRICT_RE.exec(text);
  if (!m) return null;
  const sign = m[1];
  const ip = m[2];
  const fp = m[3] ?? '';
  if (ip === '' && fp === '') return null;
  const n = BigInt((ip || '0') + fp);
  return make(sign === '-' ? -n : n, fp.length);
}

/** 把字符串、整数、bigint 转成 Dec；已经是 Dec 的原样返回。 */
export function D(x) {
  if (isDec(x)) return x;
  if (typeof x === 'bigint') return make(x, 0);
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) throw new RangeError(`不是有限数：${x}`);
    if (Number.isInteger(x)) {
      if (!Number.isSafeInteger(x)) throw new RangeError(`整数太大，请用字符串传入：${x}`);
      return make(BigInt(x), 0);
    }
    const text = String(x);
    if (/e/i.test(text)) throw new RangeError(`数太小或太大，请用字符串传入：${x}`);
    return parseStrict(text);
  }
  if (typeof x === 'string') {
    const d = parseStrict(x.trim());
    if (!d) throw new TypeError(`不是合法的小数：${JSON.stringify(x)}`);
    return d;
  }
  throw new TypeError(`无法转成小数：${String(x)}`);
}

// ---------- 四则运算 ----------

function align(a, b) {
  a = D(a);
  b = D(b);
  const s = Math.max(a.s, b.s);
  return [a.n * pow10(s - a.s), b.n * pow10(s - b.s), s];
}

export function add(a, b) {
  const [x, y, s] = align(a, b);
  return make(x + y, s);
}

export function sub(a, b) {
  const [x, y, s] = align(a, b);
  return make(x - y, s);
}

/** 积的小数位数 = 两个乘数的小数位数之和，和课本的算法一致。 */
export function mul(a, b) {
  a = D(a);
  b = D(b);
  return make(a.n * b.n, a.s + b.s);
}

export function sum(list) {
  return list.reduce((acc, x) => add(acc, x), ZERO);
}

export function product(list) {
  return list.reduce((acc, x) => mul(acc, x), ONE);
}

export function neg(a) {
  a = D(a);
  return make(-a.n, a.s);
}

export function abs(a) {
  a = D(a);
  return a.n < 0n ? make(-a.n, a.s) : a;
}

/**
 * 精确除法：商是有限小数（不超过 maxScale 位）时返回商，否则返回 null。
 * 本册没有小数除法，这个函数只给出题程序用，例如：
 *   - 检查逆向题能不能除得尽（见 isDivisible）
 *   - 三角形、梯形面积里的 ÷ 2
 */
export function divExact(a, b, maxScale = MAX_SCALE) {
  a = D(a);
  b = D(b);
  if (b.n === 0n) throw new RangeError('除数不能为 0');
  let num = a.n * pow10(b.s);
  let den = b.n * pow10(a.s);
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  for (let s = 0; s <= maxScale; s++) {
    const t = num * pow10(s);
    if (t % den === 0n) return trim(make(t / den, s));
  }
  return null;
}

/** a ÷ b 的商是不是整数。逆向题只能出商为整数的除法。 */
export function isDivisible(a, b) {
  const q = divExact(a, b);
  return q !== null && isInteger(q);
}

// ---------- 比较 ----------

export function cmp(a, b) {
  const [x, y] = align(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** 按数值比较：eq('8', '8.00') 为 true。 */
export function eq(a, b) {
  return cmp(a, b) === 0;
}

export function lt(a, b) {
  return cmp(a, b) < 0;
}

export function le(a, b) {
  return cmp(a, b) <= 0;
}

export function gt(a, b) {
  return cmp(a, b) > 0;
}

export function ge(a, b) {
  return cmp(a, b) >= 0;
}

export function min(a, b) {
  return cmp(a, b) <= 0 ? D(a) : D(b);
}

export function max(a, b) {
  return cmp(a, b) >= 0 ? D(a) : D(b);
}

export function sign(a) {
  a = D(a);
  return a.n < 0n ? -1 : a.n > 0n ? 1 : 0;
}

export function isZero(a) {
  return D(a).n === 0n;
}

// ---------- 位数 ----------

/** 去掉小数末尾的 0（小数的性质），大小不变。 */
export function trim(a) {
  a = D(a);
  let n = a.n;
  let s = a.s;
  while (s > 0 && n % 10n === 0n) {
    n /= 10n;
    s--;
  }
  return s === a.s ? a : make(n, s);
}

/** 最少需要几位小数：places('20.020') === 2。 */
export function places(a) {
  return trim(a).s;
}

export function isInteger(a) {
  return places(a) === 0;
}

/**
 * 不改变大小，补 0 写成 s 位小数：withScale('0.7', 3) → 0.700。
 * s 比有效位数少时报错，需要取近似请用 roundTo。
 */
export function withScale(a, s) {
  a = D(a);
  if (!Number.isInteger(s) || s < 0) throw new RangeError(`非法的小数位数：${s}`);
  if (s < a.s) {
    a = trim(a);
    if (s < a.s) throw new RangeError(`${format(a)} 不能在不改变大小的情况下写成 ${s} 位小数`);
  }
  return make(a.n * pow10(s - a.s), s);
}

/**
 * 小数点移动：shift(a, 2) 是扩大到原来的 100 倍，shift(a, -3) 是缩小到原来的 1/1000。
 * 位数不够时自动补 0：shift('0.05', 2) → 5，shift('3.2', -3) → 0.0032。
 */
export function shift(a, k) {
  a = D(a);
  if (!Number.isInteger(k)) throw new RangeError(`移动位数必须是整数：${k}`);
  let r;
  if (k >= 0) {
    r = k <= a.s ? make(a.n, a.s - k) : make(a.n * pow10(k - a.s), 0);
  } else {
    r = make(a.n, a.s - k);
  }
  return trim(r);
}

// ---------- 取近似数 ----------

/**
 * 保留 p 位小数。mode：
 *   'half-up' 四舍五入（默认）
 *   'up'      进一法（如不足 1 km 按 1 km 算）
 *   'down'    去尾法
 * 结果固定为 p 位小数，末尾的 0 保留：roundTo('7.996', 2) → 8.00。
 * 负数按绝对值取舍。
 */
export function roundTo(a, p, mode = 'half-up') {
  a = D(a);
  if (!Number.isInteger(p) || p < 0) throw new RangeError(`保留位数必须是非负整数：${p}`);
  if (mode !== 'half-up' && mode !== 'up' && mode !== 'down') {
    throw new RangeError(`未知的取舍方式：${mode}`);
  }
  if (a.s <= p) return withScale(a, p);
  const f = pow10(a.s - p);
  const m = absBig(a.n);
  let q = m / f;
  const r = m % f;
  if (mode === 'half-up') {
    if (r * 2n >= f) q += 1n;
  } else if (mode === 'up') {
    if (r > 0n) q += 1n;
  } else if (mode !== 'down') {
    throw new RangeError(`未知的取舍方式：${mode}`);
  }
  return make(a.n < 0n ? -q : q, p);
}

/** 用进一法取整：ceilInt('3.2') → 4。用于出租车里程等。 */
export function ceilInt(a) {
  return roundTo(a, 0, 'up');
}

// ---------- 数位 ----------

/**
 * 某个数位上的数字。exp 是数位的指数：0 个位，1 十位，-1 十分位，-2 百分位。
 * digitAt('42.195', -2) → 9
 */
export function digitAt(a, exp) {
  a = D(a);
  if (!Number.isInteger(exp)) throw new RangeError(`数位必须是整数：${exp}`);
  const idx = a.s + exp;
  if (idx < 0) return 0;
  return Number((absBig(a.n) / pow10(idx)) % 10n);
}

/**
 * 把某个数位上的数字换成 digit，用于“看错数位”题。
 * setDigit('3.49', -2, 6) → 3.46
 */
export function setDigit(a, exp, digit) {
  a = D(a);
  if (a.n < 0n) throw new RangeError('setDigit 只支持非负数');
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
    throw new RangeError(`数字必须是 0–9 的整数：${digit}`);
  }
  const delta = shift(D(digit - digitAt(a, exp)), exp);
  return add(a, delta);
}

/**
 * wrong 是不是 right 的 10^k 倍（k ≠ 0），是就返回 k，否则返回 null。
 * 用来自动判“小数点位置错”：powerOfTenRatio('0.364', '0.0364') → 1。
 */
export function powerOfTenRatio(wrong, right, maxK = 6) {
  wrong = D(wrong);
  right = D(right);
  if (isZero(wrong) || isZero(right)) return null;
  for (let k = 1; k <= maxK; k++) {
    if (eq(wrong, shift(right, k))) return k;
    if (eq(wrong, shift(right, -k))) return -k;
  }
  return null;
}

// ---------- 输出 ----------

function format(a) {
  const negative = a.n < 0n;
  let digits = absBig(a.n).toString();
  if (a.s === 0) return (negative ? '-' : '') + digits;
  digits = digits.padStart(a.s + 1, '0');
  const ip = digits.slice(0, digits.length - a.s);
  const fp = digits.slice(digits.length - a.s);
  return (negative ? '-' : '') + ip + '.' + fp;
}

/** 最简写法，去掉末尾的 0：str(mul('2.5', 4)) → '10'。 */
export function str(a) {
  return format(trim(D(a)));
}

/** 按原有位数输出，不去 0：raw(roundTo('8', 2)) → '8.00'。 */
export function raw(a) {
  return format(D(a));
}

/** 取近似后固定 p 位：fixed('7.996', 2) → '8.00'。 */
export function fixed(a, p, mode = 'half-up') {
  return format(roundTo(a, p, mode));
}

/** 只用于显示或画图，不要拿结果再做运算。 */
export function toNumber(a) {
  return Number(format(D(a)));
}

// ---------- 作答解析与判分 ----------

const FULLWIDTH_RE = /[０-９＋－．]/g;

/**
 * 统一孩子的输入或识别结果：全角转半角，“。”和“·”当小数点，各种横线当负号，去掉空白。
 * 逗号不处理：含逗号的输入判为无法识别，让孩子确认。
 */
export function normalizeInput(input) {
  return String(input)
    .replace(FULLWIDTH_RE, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[。·•]/g, '.')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '');
}

/**
 * 解析作答。成功返回 { value, places, text }，places 是写出来的小数位数（含末尾的 0）；
 * 无法识别返回 null。
 */
export function parseAnswer(input) {
  if (input == null) return null;
  const text = normalizeInput(input);
  const value = parseStrict(text);
  return value ? { value, places: value.s, text } : null;
}

/**
 * 判一道小数题的答案。
 * opts.places：题目要求保留的小数位数；不填则只比较数值（0.70 和 0.7 都算对）。
 * 返回 { status, parsed }，status 取值：
 *   'correct' 对
 *   'format'  数值对，但位数不符合要求，如保留两位小数写成 8 → 错因“审题·保留位数”
 *   'wrong'   数值不对
 *   'invalid' 无法识别，请孩子重新输入，不算错
 */
export function checkDecimal(input, expected, { places } = {}) {
  const parsed = parseAnswer(input);
  if (!parsed) return { status: 'invalid', parsed: null };
  if (places === undefined) {
    return { status: eq(parsed.value, expected) ? 'correct' : 'wrong', parsed };
  }
  const target = roundTo(expected, places);
  if (!eq(parsed.value, target)) return { status: 'wrong', parsed };
  return { status: parsed.places === places ? 'correct' : 'format', parsed };
}
