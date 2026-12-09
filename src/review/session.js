/**
 * 一次练习里除诊断卷以外的出题（设计文档第 5、6 节）：
 *   错题复练 buildReview → 主任务（诊断卷，paper.js）→ 当场订正 redoOf → 收尾回测 buildRetest。
 * 只出题，不判分、不读写存储。判分后用 withContext 把 entryId、redo 带给错题本。
 */

import { generate } from '../templates/common.js';
import { TEMPLATES_BY_ID } from '../templates/index.js';
import { dueEntries } from './wrongbook.js';

export const REVIEW_BUDGET_SEC = 15 * 60;
export const RETEST_BUDGET_SEC = 5 * 60;
const TRIES = 50;

/**
 * 用模板出一道题，key 不和 avoidKeys 重复（保证换了数字）。
 * 模板不存在或试 TRIES 次都重复，返回 null：重复的题复练做对也不算通过，不如不出。
 */
export function freshQuestion(templateId, rng, avoidKeys = []) {
  const t = TEMPLATES_BY_ID[templateId];
  if (!t) return null;
  const avoid = new Set(avoidKeys);
  for (let i = 0; i < TRIES; i++) {
    const q = generate(t, rng);
    if (!avoid.has(q.key)) return q;
  }
  return null;
}

/** 按预估用时装题，装不下的跳过，顺序不变。 */
function fill(list, budgetSec) {
  const out = [];
  let used = 0;
  for (const q of list) {
    if (used + q.seconds > budgetSec) continue;
    out.push(q);
    used += q.seconds;
  }
  return out;
}

const number = (qs) => qs.map((q, i) => Object.freeze({ ...q, no: i + 1 }));

/** 错题复练：每条该复练的错题换数字出一道，带上 entryId。错题本空时返回 []。 */
export function buildReview(entries, { sessionId, rng, budgetSec = REVIEW_BUDGET_SEC }) {
  const qs = [];
  for (const e of dueEntries(entries, { sessionId })) {
    const q = freshQuestion(e.templateId, rng.fork(`review:${e.id}`), e.keys);
    if (q) qs.push({ ...q, entryId: e.id });
  }
  return number(fill(qs, budgetSec));
}

/** 当场订正后重做：同一模板换数字。题号沿用原题，界面上显示成“第 n 题 · 重做”。 */
export function redoOf(question, rng) {
  const q = freshQuestion(question.templateId, rng.fork(`redo:${question.key}`), [question.key]);
  return q && Object.freeze({ ...q, no: question.no, redo: true, entryId: question.entryId ?? null });
}

/** 收尾回测：这次错过的模板各出一道新题（同一模板只出一次）。 */
export function buildRetest(wrongResults, rng, budgetSec = RETEST_BUDGET_SEC) {
  const seen = new Map();
  for (const r of wrongResults) {
    if (!seen.has(r.templateId)) seen.set(r.templateId, []);
    seen.get(r.templateId).push(r.key);
  }
  const qs = [];
  for (const [id, keys] of seen) {
    const q = freshQuestion(id, rng.fork(`retest:${id}`), keys);
    if (q) qs.push(q);
  }
  return number(fill(qs, budgetSec));
}

/** 判分结果补上错题本要的字段：复练哪条（entryId）、是不是重做（redo）。 */
export function withContext(result, question) {
  return { ...result, entryId: question.entryId ?? undefined, redo: Boolean(question.redo) };
}
