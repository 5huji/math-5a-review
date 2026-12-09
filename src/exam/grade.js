/**
 * 判分与错因
 *
 * 设计文档第 6、7 节：
 *   - 判分结果：correct 对 / format 数值对但位数写法不对 / wrong 错 / invalid 无法识别（请孩子重输，不算错）
 *   - 错因顺序：
 *       1. format → 审题 · 保留位数
 *       2. 和模板的常见错误答案相同 → 用模板给的错因
 *       3. 通用规则：小数差 10、100、1000……倍 → 小数点位置；数对列行颠倒 → 列和行颠倒
 *       4. 都不符合 → 待定（cause 为 null，以后交给 AI 推测或家长标注）
 *   - 进错题本：做错的题，以及孩子标了“我不确定”的题（即使做对了）。
 *
 * 用法：
 *   const r = gradeQuestion(question, '8.00', { unsure: false, ms: 32000 });
 *   const report = gradePaper(paper, { 1: { input: '12.52' }, 2: { input: { col: 3, row: 5 } } });
 */

import { eq, normalizeInput, powerOfTenRatio, checkDecimal } from '../core/decimal.js';
import { CAUSES, checkPair, causeLabel } from '../templates/common.js';
import { kpInfo } from '../templates/index.js';

export const STATUS = Object.freeze(['correct', 'format', 'wrong', 'invalid']);
export const PENDING = 'pending';

const FULLWIDTH_SYM = { '＞': '>', '＜': '<', '＝': '=' };

/** 选择题的输入归一：全角转半角、去空白，用来和选项比较。 */
export function normalizeChoice(input) {
  if (input == null) return '';
  return normalizeInput(input).replace(/[＞＜＝]/g, (c) => FULLWIDTH_SYM[c]);
}

/** 判选择题：输入必须能对上某个选项，否则算无法识别。 */
export function checkChoice(input, answer) {
  const key = normalizeChoice(input);
  const picked = key === '' ? undefined : answer.options.find((o) => normalizeChoice(o) === key);
  if (picked === undefined) return { status: 'invalid', parsed: null };
  return { status: picked === answer.value ? 'correct' : 'wrong', parsed: picked };
}

/**
 * 判一道题。返回 { status, parsed, text }：
 *   parsed 解析后的作答（小数为 parseAnswer 的结果，数对为 { col, row }，选择题为选项原文）
 *   text   存档用的作答文字：小数保留写出的位数（8.00），数对写成 '3,5'
 */
export function checkAnswer(question, input) {
  const a = question.answer;
  switch (a.kind) {
    case 'decimal': {
      const r = checkDecimal(input, a.value, a.places === undefined ? {} : { places: a.places });
      return { status: r.status, parsed: r.parsed, text: r.parsed ? r.parsed.text : null };
    }
    case 'pair': {
      const r = checkPair(input, a);
      return { status: r.status, parsed: r.parsed, text: r.parsed ? `${r.parsed.col},${r.parsed.row}` : null };
    }
    case 'choice': {
      const r = checkChoice(input, a);
      return { status: r.status, parsed: r.parsed, text: r.parsed };
    }
    default:
      throw new RangeError(`未知的答案类型：${a.kind}`);
  }
}

function sameAsMistake(kind, mistakeValue, parsed) {
  if (kind === 'decimal') return eq(mistakeValue, parsed.value);
  if (kind === 'pair') return mistakeValue === `${parsed.col},${parsed.row}`;
  return mistakeValue === parsed;
}

/**
 * 找错因。对的题和无法识别的返回 null；否则返回 { cause, source }：
 *   source = 'rule' 通用规则 / 'template' 模板的常见错误答案 / 'pending' 待定（cause 为 null）
 */
export function diagnose(question, check) {
  if (check.status === 'correct' || check.status === 'invalid') return null;
  if (check.status === 'format') return { cause: 'review.places', source: 'rule' };
  const a = question.answer;
  const hit = (question.mistakes ?? []).find((m) => sameAsMistake(a.kind, m.value, check.parsed));
  if (hit) return { cause: hit.cause, source: 'template' };
  if (a.kind === 'decimal' && powerOfTenRatio(check.parsed.value, a.value) !== null) {
    return { cause: 'calc.decimal-point', source: 'rule' };
  }
  if (a.kind === 'pair' && a.col !== a.row && check.parsed.col === a.row && check.parsed.row === a.col) {
    return { cause: 'concept.coord-swap', source: 'rule' };
  }
  return { cause: null, source: PENDING };
}

function toMs(ms) {
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null;
}

/**
 * 判一道题并生成作答记录。
 * 无法识别时返回 { status: 'invalid', retry: true }，界面请孩子重新输入，不生成记录。
 * opts.unsure：孩子标了“我不确定”；opts.ms：作答用时（毫秒）。
 */
export function gradeQuestion(question, input, { unsure = false, ms } = {}) {
  const check = checkAnswer(question, input);
  if (check.status === 'invalid') {
    return Object.freeze({ status: 'invalid', retry: true, key: question.key });
  }
  const d = diagnose(question, check);
  const correct = check.status === 'correct';
  const isUnsure = Boolean(unsure);
  return Object.freeze({
    no: question.no ?? null,
    key: question.key,
    templateId: question.templateId,
    kp: question.kp,
    type: question.type,
    input: check.text,
    expected: question.answer.value,
    status: check.status,
    correct,
    unsure: isUnsure,
    cause: d ? d.cause : null,
    causeSource: d ? d.source : null,
    toWrongbook: !correct || isUnsure,
    ms: toMs(ms),
  });
}

/** 错因的显示名；待定显示“待定”。 */
export function resultCauseLabel(result) {
  if (!result || result.correct) return '';
  return result.cause ? causeLabel(result.cause) : '待定';
}

function responseOf(responses, q, i) {
  if (responses == null) return undefined;
  if (Array.isArray(responses)) return responses[i];
  if (responses instanceof Map) return responses.get(q.no);
  return responses[q.no];
}

/** 作答可以是 { input, unsure, ms }，也可以直接是字符串。 */
function unpack(r) {
  if (r == null) return null;
  if (typeof r === 'string' || typeof r === 'number') return { input: r };
  if (typeof r === 'object' && 'input' in r) return r;
  throw new TypeError('作答格式不对：应为 { input, unsure, ms } 或字符串');
}

/**
 * 判整张卷。responses：按题号 no 取值的对象或 Map，或与 questions 顺序对应的数组。
 * 没作答、或作答无法识别的题记为“没做”，不算错、不进错题本，该知识点留到下一次诊断。
 */
export function gradePaper(paper, responses) {
  const results = [];
  const skipped = [];
  paper.questions.forEach((q, i) => {
    const r = unpack(responseOf(responses, q, i));
    if (!r) {
      skipped.push(Object.freeze({ no: q.no, kp: q.kp, reason: 'blank' }));
      return;
    }
    const g = gradeQuestion(q, r.input, { unsure: r.unsure, ms: r.ms });
    if (g.status === 'invalid') {
      skipped.push(Object.freeze({ no: q.no, kp: q.kp, reason: 'invalid' }));
      return;
    }
    results.push(g);
  });

  const byKp = {};
  for (const q of paper.questions) {
    const info = kpInfo(q.kp);
    byKp[q.kp] ??= { kp: q.kp, name: info?.name ?? q.kp, weight: info?.weight ?? null, total: 0, answered: 0, correct: 0, unsure: 0 };
    byKp[q.kp].total++;
  }
  const byCause = {};
  for (const r of results) {
    const k = byKp[r.kp];
    k.answered++;
    if (r.correct) k.correct++;
    if (r.unsure) k.unsure++;
    if (!r.correct) {
      const c = r.cause ?? PENDING;
      byCause[c] = (byCause[c] ?? 0) + 1;
    }
  }
  for (const k of Object.values(byKp)) {
    // 本卷的诊断结论：ok 全对且没有“不确定”；weak 有错或不确定；untested 一题都没做
    k.verdict = k.answered === 0 ? 'untested' : k.correct === k.answered && k.unsure === 0 ? 'ok' : 'weak';
    Object.freeze(k);
  }

  const correct = results.filter((r) => r.correct).length;
  return Object.freeze({
    paperSeed: paper.seed,
    total: paper.questions.length,
    answered: results.length,
    correct,
    wrong: results.length - correct,
    results: Object.freeze(results),
    skipped: Object.freeze(skipped),
    byKp: Object.freeze(byKp),
    byCause: Object.freeze(byCause),
    wrongbook: Object.freeze(results.filter((r) => r.toWrongbook)),
    weakKps: Object.freeze(Object.values(byKp).filter((k) => k.verdict === 'weak').map((k) => k.kp)),
  });
}

/** 自检：错因编号都在清单里（给测试用）。 */
export function isKnownCause(code) {
  return code === null || code in CAUSES;
}
