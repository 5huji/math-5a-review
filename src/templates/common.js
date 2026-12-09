/**
 * 题型模板的公共部分
 *
 * 每个模板用 defineTemplate 定义：
 *   { id, kp, type, seconds, gen(rng) }
 *   id       模板编号，如 'U1-05-shift'
 *   kp       知识点编号，如 'U1-05'（见设计文档第 4 节）
 *   type     题型：calc 计算 / fill 填空 / choice 选择 / judge 判断 / app 应用 / pair 数对
 *   seconds  预估用时（秒），组卷时按它裁剪
 *   gen(rng) 用传入的随机数发生器出一道题
 *
 * gen 返回 { params, prompt, answer, mistakes, explain }：
 *   params   出题参数，只放字符串和整数（存进记录；组卷时用来判断相邻两次是否相同）
 *   prompt   题面，填空处用 BLANK
 *   answer   decAnswer(...) 或 choiceAnswer(...)
 *   mistakes 常见错误答案 → 错因，用 mistakes(answer, [[值, 错因], ...]) 生成
 *   explain  一两句讲解，订正时显示
 *
 * generate(template, rng) 调用 gen，补上模板信息和 key。
 * “相邻两次参数不能相同”由组卷程序比较 key 来保证，模板本身不管。
 */

import { D, eq, str, raw, roundTo, sign, normalizeInput } from '../core/decimal.js';

export const BLANK = '（ ）';

export const TYPES = Object.freeze(['calc', 'fill', 'choice', 'judge', 'app', 'pair']);

/** 错因清单：编号 → 显示名。编号前缀是四大类：calc 计算、concept 概念、method 方法、review 审题。 */
export const CAUSES = Object.freeze({
  'calc.decimal-point': '计算 · 小数点位置',
  'calc.rounding': '计算 · 四舍五入',
  'calc.align': '计算 · 数位没对齐',
  'calc.borrow': '计算 · 退位或补 0',
  'calc.carry': '计算 · 进位',
  'concept.counting-unit': '概念 · 计数单位',
  'concept.place-value': '概念 · 数位',
  'concept.zero-in-decimal': '概念 · 小数中间的 0',
  'concept.decimal-property': '概念 · 小数的性质',
  'concept.compare-by-length': '概念 · 按位数多少比大小',
  'concept.shift-direction': '概念 · 小数点移动方向',
  'concept.shift-amount': '概念 · 小数点移动位数',
  'concept.unit-rate': '概念 · 单位进率',
  'concept.unit-direction': '概念 · 换算方向',
  'concept.placeholder-zero': '概念 · 漏写占位的 0',
  'concept.approx-range': '概念 · 近似数的范围',
  'concept.coord-swap': '概念 · 数对的列和行颠倒',
  'concept.count-off-by-one': '概念 · 格数多数或少数一个',
  'concept.translate-direction': '概念 · 移动方向',
  'concept.translate-axis': '概念 · 平移时列和行用反',
  'concept.rotate-direction': '概念 · 旋转方向',
  'concept.rotate-angle': '概念 · 旋转角度',
  'concept.symmetry-distance': '概念 · 对应点到对称轴的距离',
  'concept.triangle-sides': '概念 · 三角形三边关系',
  'concept.angle-sum': '概念 · 三角形内角和',
  'concept.isosceles-base': '概念 · 等腰三角形底角相等',
  'method.sign-in-brackets': '方法 · 去括号没变号',
  'method.estimate-direction': '方法 · 估算方向',
  'method.relation': '方法 · 数量关系',
  'review.places': '审题 · 保留位数',
  'review.unit': '审题 · 漏看单位',
});

export function causeLabel(code) {
  return CAUSES[code] ?? '待定';
}

/**
 * 小数答案。places 不填：只比较数值；填了：要求恰好写 places 位小数（末尾的 0 要写）。
 * value 统一存成字符串，填了 places 时按 places 位写出：decAnswer('8', 2).value === '8.00'。
 */
export function decAnswer(value, places) {
  if (places === undefined) return Object.freeze({ kind: 'decimal', value: str(value) });
  if (!Number.isInteger(places) || places < 0) throw new RangeError(`非法的小数位数：${places}`);
  return Object.freeze({ kind: 'decimal', value: raw(roundTo(value, places)), places });
}

/** 选择题答案：value 必须是 options 之一。 */
export function choiceAnswer(options, value) {
  if (!Array.isArray(options) || options.length < 2) throw new RangeError('选项至少要有 2 个');
  if (!options.includes(value)) throw new RangeError(`答案不在选项里：${value}`);
  return Object.freeze({ kind: 'choice', options: Object.freeze([...options]), value });
}

/** 数对答案（列，行），value 存成 '3,5'。 */
export function pairAnswer(col, row) {
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0) {
    throw new RangeError(`数对必须是非负整数：(${col}, ${row})`);
  }
  return Object.freeze({ kind: 'pair', value: `${col},${row}`, col, row });
}

/** 数对的显示写法：(3, 5)。 */
export function pairText(col, row) {
  return `(${col}, ${row})`;
}

const PAIR_RE = /^[(（]?(\d+)[,，、](\d+)[)）]?$/;

/**
 * 解析数对作答。接受 { col, row }（两个输入框，值可以是数字或字符串）、[col, row]、
 * '(3,5)'、'（3，5）'、'3，5' 等。返回 { col, row }；负数、小数、无法识别返回 null。
 * 数对答案对象本身也有 col、row，可以直接传进来。
 */
export function parsePair(input) {
  if (input == null) return null;
  let c;
  let r;
  if (Array.isArray(input)) {
    [c, r] = input;
  } else if (typeof input === 'object') {
    ({ col: c, row: r } = input);
  } else {
    const m = PAIR_RE.exec(normalizeInput(input));
    if (!m) return null;
    [, c, r] = m;
  }
  const toInt = (v) => {
    const s = normalizeInput(v ?? '');
    return /^\d+$/.test(s) ? Number(s) : null;
  };
  const col = toInt(c);
  const row = toInt(r);
  return col === null || row === null ? null : Object.freeze({ col, row });
}

/** 判数对题：返回 { status: 'correct' | 'wrong' | 'invalid', parsed }。 */
export function checkPair(input, expected) {
  const e = parsePair(expected);
  if (!e) throw new RangeError(`正确答案不是数对：${JSON.stringify(expected)}`);
  const parsed = parsePair(input);
  if (!parsed) return { status: 'invalid', parsed: null };
  return { status: parsed.col === e.col && parsed.row === e.row ? 'correct' : 'wrong', parsed };
}

/**
 * 整理常见错误答案。pairs：[[值, 错因编号], ...]。
 * 会自动去掉：值为 null 的、无法解析的、负数、和正确答案相等的、和前面重复的（保留第一个）。
 * 错因编号不在 CAUSES 里时报错，防止写错字。
 */
export function mistakes(answer, pairs) {
  const out = [];
  for (const [value, cause] of pairs) {
    if (!(cause in CAUSES)) throw new RangeError(`未登记的错因：${cause}`);
    if (value == null) continue;
    if (answer.kind === 'decimal') {
      let v;
      try {
        v = D(value);
      } catch {
        continue;
      }
      if (sign(v) < 0 || eq(v, answer.value)) continue;
      if (out.some((m) => eq(m.value, v))) continue;
      out.push(Object.freeze({ value: str(v), cause }));
    } else if (answer.kind === 'pair') {
      const p = parsePair(value);
      if (!p) continue;
      const v = `${p.col},${p.row}`;
      if (v === answer.value || out.some((m) => m.value === v)) continue;
      out.push(Object.freeze({ value: v, cause }));
    } else {
      const v = String(value);
      if (v === answer.value || !answer.options.includes(v)) continue;
      if (out.some((m) => m.value === v)) continue;
      out.push(Object.freeze({ value: v, cause }));
    }
  }
  return Object.freeze(out);
}

export function defineTemplate(t) {
  for (const f of ['id', 'kp']) {
    if (typeof t[f] !== 'string' || t[f] === '') throw new TypeError(`模板缺少 ${f}`);
  }
  if (!TYPES.includes(t.type)) throw new RangeError(`模板 ${t.id} 的题型不对：${t.type}`);
  if (!Number.isInteger(t.seconds) || t.seconds <= 0) throw new RangeError(`模板 ${t.id} 的预估用时不对`);
  if (typeof t.gen !== 'function') throw new TypeError(`模板 ${t.id} 缺少 gen`);
  return Object.freeze({ ...t });
}

/** 用模板出一道题。 */
export function generate(template, rng) {
  const out = template.gen(rng);
  if (!out || typeof out.prompt !== 'string' || !out.answer) {
    throw new Error(`模板 ${template.id} 返回的题目不完整`);
  }
  const params = out.params ?? {};
  return Object.freeze({
    templateId: template.id,
    kp: template.kp,
    type: template.type,
    seconds: template.seconds,
    params,
    key: `${template.id}|${JSON.stringify(params)}`,
    prompt: out.prompt,
    answer: out.answer,
    mistakes: out.mistakes ?? Object.freeze([]),
    explain: out.explain ?? '',
  });
}
