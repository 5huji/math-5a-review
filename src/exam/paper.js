/**
 * 组诊断卷
 *
 * 规则见设计文档第 4、5、8 节：
 *   - 题位：权重高的知识点 2 题，中、低各 1 题；同一知识点的两题尽量用不同模板。
 *   - 按预估用时裁剪：低 → 中 → 高的第 2 题；高的第 1 题不裁。
 *     整个知识点都被裁掉的，列进 missingKps，排到下一次。
 *   - 选择题、判断题合计不超过 20%：先换成同一知识点的其他题型，换不了才裁。
 *   - 第二单元的图形题均匀插在计算题中间，相邻两题尽量不是同一个知识点。
 *   - avoidKeys（上一张卷的题）不再出，保证“相邻两次参数不能相同”。
 *
 * 同一个种子、同样的选项，组出的卷子完全一样。
 * 各知识点、裁题和排序各用各的子种子，改动一部分不会打乱其他部分。
 *
 * 用法：
 *   const paper = buildDiagnosticPaper({ units: [1, 2, 3] });
 *   const next = buildDiagnosticPaper({ units: [4, 5, 6], avoidKeys: paperKeys(paper) });
 */

import { createRng, newSeed } from '../core/rng.js';
import { generate } from '../templates/common.js';
import { KNOWLEDGE_POINTS, TEMPLATES_BY_KP } from '../templates/index.js';

export const PAPER_VERSION = 1;
export const SLOTS = Object.freeze({ high: 2, mid: 1, low: 1 });
/** 只算做题时间；订正、换数重做另外留时间（设计文档第 5 节）。 */
export const DEFAULT_BUDGET_SEC = 25 * 60;
export const CHOICE_CAP = 0.2;

const CHOICE_TYPES = new Set(['choice', 'judge']);
const FIGURE_UNITS = new Set([2]);
const MAX_RETRY = 20;
const KEEP_TIER = 3;
const MAX_PASSES = 10;

export function isChoiceType(type) {
  return CHOICE_TYPES.has(type);
}

/** 裁题优先级：数字越小越先裁。高权重知识点的第 1 题是 KEEP_TIER，不裁。 */
export function tierOf(weight, slot) {
  if (weight === 'low') return 0;
  if (weight === 'mid') return 1;
  return slot === 0 ? KEEP_TIER : 2;
}

function normalizeUnits(units) {
  if (!Array.isArray(units) || units.length === 0) throw new RangeError('units 至少要有一个单元');
  const out = [...new Set(units)].sort((a, b) => a - b);
  for (const u of out) {
    if (!Number.isInteger(u) || u < 1 || u > 8) throw new RangeError(`单元编号不对：${u}`);
  }
  return out;
}

/** 出一道题；和 blocked 里的题重复就换个子种子重出，最多 MAX_RETRY 次。 */
function genFresh(template, root, label, blocked) {
  let q;
  for (let a = 0; a <= MAX_RETRY; a++) {
    q = generate(template, root.fork(a === 0 ? label : `${label}~${a}`));
    if (!blocked.has(q.key)) break;
  }
  blocked.add(q.key);
  return q;
}

/** 重新排列，让相邻两项的 keyOf 尽量不同（贪心：取第一个和上一项不同的）。 */
export function spreadBy(list, keyOf) {
  const pool = [...list];
  const out = [];
  while (pool.length > 0) {
    const last = out.length > 0 ? keyOf(out[out.length - 1]) : undefined;
    let i = pool.findIndex((x) => keyOf(x) !== last);
    if (i < 0) i = 0;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

/** 把 extra 均匀插进 main 中间；main 不空时，第一题不是 extra 里的。 */
export function interleave(main, extra) {
  if (main.length === 0) return [...extra];
  const pos = extra.map((_, j) => Math.max(1, Math.round(((j + 1) * main.length) / (extra.length + 1))));
  const out = [];
  let j = 0;
  main.forEach((x, i) => {
    while (j < extra.length && pos[j] === i) out.push(extra[j++]);
    out.push(x);
  });
  while (j < extra.length) out.push(extra[j++]);
  return out;
}

export function buildDiagnosticPaper({
  units = [1, 2, 3],
  seed = newSeed(),
  budgetSec = DEFAULT_BUDGET_SEC,
  avoidKeys = [],
  now = new Date(),
} = {}) {
  const us = normalizeUnits(units);
  if (!Number.isInteger(budgetSec) || budgetSec <= 0) throw new RangeError(`时间上限必须是正整数（秒）：${budgetSec}`);
  const root = createRng(seed);
  const blocked = new Set(avoidKeys);
  const deferred = [];
  const items = [];
  const scope = KNOWLEDGE_POINTS.filter((k) => us.includes(k.unit));

  // 1. 按权重分题位，每个题位出一道题
  for (const kp of scope) {
    const templates = TEMPLATES_BY_KP[kp.id] ?? [];
    if (templates.length === 0) {
      deferred.push({ kp: kp.id, slot: 0, reason: 'no-template' });
      continue;
    }
    const pr = root.fork(`plan:${kp.id}`);
    const order = pr.shuffle(templates);
    for (let slot = 0; slot < SLOTS[kp.weight]; slot++) {
      const label = `${kp.id}#${slot}`;
      const template = order[slot % order.length];
      items.push({
        kp,
        slot,
        label,
        tier: tierOf(kp.weight, slot),
        tiebreak: pr.next(),
        q: genFresh(template, root, label, blocked),
      });
    }
  }

  const total = () => items.reduce((s, it) => s + it.q.seconds, 0);
  const byPriority = (a, b) => a.tier - b.tier || a.tiebreak - b.tiebreak;

  function drop(it, reason) {
    items.splice(items.indexOf(it), 1);
    deferred.push({ kp: it.kp.id, slot: it.slot, reason });
  }

  // 2. 按预估用时裁剪
  function trim() {
    let changed = false;
    while (total() > budgetSec) {
      const cands = items.filter((it) => it.tier < KEEP_TIER).sort(byPriority);
      if (cands.length === 0) break;
      drop(cands[0], 'time');
      changed = true;
    }
    return changed;
  }

  // 3. 选择题、判断题合计不超过 20%
  function capChoices() {
    let changed = false;
    for (;;) {
      const choices = items.filter((it) => isChoiceType(it.q.type)).sort(byPriority);
      if (choices.length <= Math.floor(items.length * CHOICE_CAP)) break;
      const it = choices[0];
      const alt = (TEMPLATES_BY_KP[it.kp.id] ?? []).find((t) => !isChoiceType(t.type));
      if (alt) {
        it.label = `${it.label}/alt`;
        it.q = genFresh(alt, root, it.label, blocked);
      } else {
        drop(it, 'choice-cap');
      }
      changed = true;
    }
    return changed;
  }

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const a = trim();
    const b = capChoices();
    if (!a && !b) break;
  }

  // 4. 排序：图形题插在计算题中间，相邻两题尽量不是同一个知识点
  const ar = root.fork('arrange');
  const isFigure = (it) => FIGURE_UNITS.has(it.kp.unit);
  const kpOf = (it) => it.kp.id;
  const ordered = interleave(
    spreadBy(ar.shuffle(items.filter((it) => !isFigure(it))), kpOf),
    spreadBy(ar.shuffle(items.filter(isFigure)), kpOf),
  );

  const questions = Object.freeze(
    ordered.map((it, i) => Object.freeze({ no: i + 1, label: it.label, weight: it.kp.weight, ...it.q })),
  );
  const present = new Set(questions.map((q) => q.kp));
  const estimatedSec = questions.reduce((s, q) => s + q.seconds, 0);

  return Object.freeze({
    version: PAPER_VERSION,
    kind: 'diagnostic',
    seed: root.seed,
    units: Object.freeze(us),
    budgetSec,
    createdAt: new Date(now).toISOString(),
    estimatedSec,
    overBudget: estimatedSec > budgetSec,
    questions,
    deferred: Object.freeze(deferred.map((d) => Object.freeze(d))),
    missingKps: Object.freeze(scope.map((k) => k.id).filter((id) => !present.has(id))),
  });
}

/** 这张卷所有题的 key，传给下一张卷的 avoidKeys。 */
export function paperKeys(paper) {
  return paper.questions.map((q) => q.key);
}

/** 卷子概况，给家长预览用。 */
export function summarizePaper(paper) {
  const byUnit = {};
  const byType = {};
  for (const q of paper.questions) {
    const u = `U${q.kp[1]}`;
    byUnit[u] = (byUnit[u] ?? 0) + 1;
    byType[q.type] = (byType[q.type] ?? 0) + 1;
  }
  return {
    count: paper.questions.length,
    minutes: Math.round(paper.estimatedSec / 6) / 10,
    budgetMinutes: paper.budgetSec / 60,
    overBudget: paper.overBudget,
    byUnit,
    byType,
    missingKps: [...paper.missingKps],
  };
}
