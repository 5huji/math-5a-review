/**
 * 错题本与知识点掌握度（设计文档第 6、10 节）
 *
 * 核心是纯函数 applySession：传入现有错题本、知识点状态和一次练习的判分结果，
 * 返回改动过的记录和事件（毕业、掌握、转给家长……），不直接读写存储。
 * commitSession(store, ...) 负责从存储读、算、写回。
 *
 * 判分结果来自 grade.js 的 gradeQuestion，另外可以带：
 *   entryId  这道题是在复练哪条错题
 *   redo     当场订正后换数重做的题
 *
 * 规则：
 *   - 进错题本：做错的，或答对但标了“不确定”的。同一模板已有未毕业的条目时，累计到那一条。
 *   - 毕业：在两次不同的练习里各做对一次（换了数字的新题，不是“不确定”），
 *     且至少一次不是选择、判断题；只有选择题模板的知识点不受这一条限制。
 *     最近一次做错的那次练习里做对不算；复练做错，已有的次数清零。
 *   - 转给家长：同一知识点因同类错因连续错 3 次 → 该知识点的条目暂停（status = 'parent'）。
 *     待定错因（cause 为 null）不计数，也不打断。
 *   - 考前规则：examMode 下，当场重做对的条目标为 'exam-pending'（考前待复查）。
 *   - 掌握度：untested 未诊断 / weak 薄弱 / practicing 练习中 / mastered 掌握。
 *     掌握 = 最近 3 次都对且没标“不确定”，且该知识点没有未毕业的条目。
 */

import { newId } from '../store/db.js';
import { TEMPLATES_BY_KP } from '../templates/index.js';
import { isChoiceType } from '../exam/paper.js';

export const PASSES_TO_GRADUATE = 2;
export const PARENT_STREAK = 3;
export const MASTERY_WINDOW = 3;
export const HISTORY_LIMIT = 10;
export const STARS = Object.freeze({ session: 3, graduated: 1, mastered: 2, causeCleared: 5 });

export const STATUSES = Object.freeze(['active', 'parent', 'exam-pending', 'graduated']);
export const LEVELS = Object.freeze(['untested', 'weak', 'practicing', 'mastered']);
export const LEVEL_LABEL = Object.freeze({ untested: '未诊断', weak: '薄弱', practicing: '练习中', mastered: '掌握' });

/** 还没毕业的条目（包括暂停的、考前待复查的）。 */
export function isOpen(entry) {
  return entry.status !== 'graduated';
}

/** 这个知识点有没有需要写答案的模板（不是选择、判断题）。 */
export function hasFreeAnswerTemplate(kp) {
  return (TEMPLATES_BY_KP[kp] ?? []).some((t) => !isChoiceType(t.type));
}

export function canGraduate(entry, { freeAnswer = hasFreeAnswerTemplate } = {}) {
  const p = entry.passes ?? [];
  if (new Set(p.map((x) => x.sessionId)).size < PASSES_TO_GRADUATE) return false;
  if (!freeAnswer(entry.kp)) return true;
  return p.some((x) => !isChoiceType(x.type));
}

export function newKpState(kp) {
  return {
    kp,
    history: [],
    streak: { cause: null, count: 0 },
    needsParent: false,
    parentCause: null,
    level: 'untested',
    updatedAt: null,
  };
}

/** 由作答记录和未毕业条目数算掌握度。 */
export function computeLevel(state, openCount) {
  const h = state.history;
  if (h.length === 0) return 'untested';
  const recent = h.slice(-MASTERY_WINDOW);
  if (openCount === 0 && recent.length === MASTERY_WINDOW && recent.every((x) => x.correct && !x.unsure)) {
    return 'mastered';
  }
  if (openCount > 0 && !h[h.length - 1].correct) return 'weak';
  return 'practicing';
}

function checkResult(r) {
  if (!r || typeof r.kp !== 'string' || typeof r.templateId !== 'string' || typeof r.correct !== 'boolean') {
    throw new TypeError('作答结果格式不对：需要 kp、templateId、correct');
  }
}

function pushHistory(state, r, ctx) {
  state.history = [
    ...state.history,
    { at: ctx.when, sessionId: ctx.sessionId, key: r.key ?? null, correct: r.correct, unsure: Boolean(r.unsure), cause: r.cause ?? null },
  ].slice(-HISTORY_LIMIT);
  if (r.correct) state.streak = { cause: null, count: 0 };
  else if (r.cause) {
    state.streak = state.streak.cause === r.cause
      ? { cause: r.cause, count: state.streak.count + 1 }
      : { cause: r.cause, count: 1 };
  }
  state.updatedAt = ctx.when;
}

function addKey(entry, key) {
  if (key && !entry.keys.includes(key)) entry.keys.push(key);
}

function markWrong(entry, r, ctx) {
  entry.passes = [];
  entry.misses += 1;
  entry.unsureOnly = false;
  entry.lastCause = r.cause ?? null;
  entry.causes.push(r.cause ?? null);
  entry.lastWrongSession = ctx.sessionId;
  if (entry.status === 'exam-pending') entry.status = 'active';
}

function newEntry(r, ctx) {
  return {
    id: ctx.makeId(),
    kp: r.kp,
    templateId: r.templateId,
    status: 'active',
    createdAt: ctx.when,
    createdSession: ctx.sessionId,
    updatedAt: ctx.when,
    lastWrongSession: ctx.sessionId,
    originKey: r.key ?? null,
    keys: r.key ? [r.key] : [],
    firstInput: r.input ?? null,
    firstExpected: r.expected ?? null,
    unsureOnly: r.correct,
    misses: r.correct ? 0 : 1,
    causes: r.correct ? [] : [r.cause ?? null],
    lastCause: r.correct ? null : r.cause ?? null,
    passes: [],
    examAt: null,
    graduatedAt: null,
  };
}

/** 复练一条错题。返回事件或 null。 */
function onRetry(entry, r, ctx) {
  const seen = Boolean(r.key) && entry.keys.includes(r.key);
  addKey(entry, r.key);
  entry.updatedAt = ctx.when;
  if (!r.correct) {
    markWrong(entry, r, ctx);
    return null;
  }
  if (r.unsure || entry.status === 'parent') return null;
  if (entry.lastWrongSession === ctx.sessionId) {
    if (ctx.examMode && r.redo && entry.status === 'active') {
      entry.status = 'exam-pending';
      entry.examAt = ctx.when;
      return { type: 'exam-pending', kp: entry.kp, entryId: entry.id, stars: 0 };
    }
    return null;
  }
  if (seen || entry.passes.some((p) => p.sessionId === ctx.sessionId)) return null;
  entry.passes.push({ sessionId: ctx.sessionId, key: r.key ?? null, type: r.type ?? null, at: ctx.when });
  if (!canGraduate(entry, ctx)) return null;
  entry.status = 'graduated';
  entry.graduatedAt = ctx.when;
  return { type: 'graduated', kp: entry.kp, entryId: entry.id, cause: entry.lastCause, stars: STARS.graduated };
}

/** 新的错题（不是复练）：累计到同一模板的未毕业条目，或新开一条。 */
function onMistake(E, r, ctx) {
  const existing = [...E.values()].find((e) => isOpen(e) && e.templateId === r.templateId);
  if (!existing) {
    const e = newEntry(r, ctx);
    E.set(e.id, e);
    return e;
  }
  addKey(existing, r.key);
  existing.updatedAt = ctx.when;
  if (!r.correct) markWrong(existing, r, ctx);
  return existing;
}

/**
 * 处理一次练习的全部判分结果。
 * 返回 { entries, kpStates, events, stars }：entries、kpStates 只含改动过的记录（副本）。
 */
export function applySession({
  entries = [],
  kpStates = [],
  results = [],
  sessionId,
  at = new Date(),
  examMode = false,
  freeAnswer = hasFreeAnswerTemplate,
  makeId = () => newId('w'),
} = {}) {
  if (typeof sessionId !== 'string' || sessionId === '') throw new TypeError('缺少 sessionId');
  const ctx = { sessionId, when: new Date(at).toISOString(), examMode, freeAnswer, makeId };
  const E = new Map(entries.map((e) => [e.id, structuredClone(e)]));
  const S = new Map(kpStates.map((s) => [s.kp, structuredClone(s)]));
  const before = new Map([...S].map(([k, s]) => [k, s.level]));
  const touchedE = new Set();
  const touchedK = new Set();
  const events = [];

  const stateOf = (kp) => {
    if (!S.has(kp)) S.set(kp, newKpState(kp));
    touchedK.add(kp);
    return S.get(kp);
  };

  for (const r of results) {
    checkResult(r);
    const st = stateOf(r.kp);
    pushHistory(st, r, ctx);
    const target = r.entryId ? E.get(r.entryId) : undefined;
    if (target && isOpen(target)) {
      const ev = onRetry(target, r, ctx);
      if (ev) events.push(ev);
      touchedE.add(target.id);
    } else if (r.toWrongbook ?? (!r.correct || r.unsure)) {
      touchedE.add(onMistake(E, r, ctx).id);
    }
    if (!st.needsParent && st.streak.count >= PARENT_STREAK) {
      st.needsParent = true;
      st.parentCause = st.streak.cause;
      events.push({ type: 'needs-parent', kp: r.kp, cause: st.parentCause, stars: 0 });
    }
  }

  // 需要家长讲解的知识点：未毕业的条目暂停推送
  for (const e of E.values()) {
    if (e.status === 'active' && S.get(e.kp)?.needsParent) {
      e.status = 'parent';
      e.updatedAt = ctx.when;
      touchedE.add(e.id);
    }
  }

  // 错因清零：毕业的条目所属错因，已经没有未毕业的条目
  const cleared = new Set();
  for (const ev of events.filter((x) => x.type === 'graduated' && x.cause)) {
    if (cleared.has(ev.cause)) continue;
    if (![...E.values()].some((e) => isOpen(e) && e.lastCause === ev.cause)) {
      cleared.add(ev.cause);
      events.push({ type: 'cause-cleared', cause: ev.cause, stars: STARS.causeCleared });
    }
  }

  // 掌握度
  for (const id of touchedE) touchedK.add(E.get(id).kp);
  const openCount = (kp) => [...E.values()].filter((e) => e.kp === kp && isOpen(e)).length;
  for (const kp of touchedK) {
    const st = stateOf(kp);
    st.level = computeLevel(st, openCount(kp));
    if (st.level === 'mastered' && before.get(kp) !== 'mastered') {
      events.push({ type: 'mastered', kp, stars: STARS.mastered });
    }
  }

  return {
    entries: [...touchedE].map((id) => E.get(id)),
    kpStates: [...touchedK].map((kp) => S.get(kp)),
    events,
    stars: events.reduce((s, e) => s + e.stars, 0),
  };
}

/** 家长讲完了：恢复推送，连续错的次数清零。返回改动过的记录。 */
export function resolveParent({ entries = [], kpStates = [], kp, at = new Date() }) {
  const when = new Date(at).toISOString();
  const st = kpStates.find((s) => s.kp === kp);
  if (!st) throw new RangeError(`没有这个知识点的记录：${kp}`);
  const s = { ...structuredClone(st), needsParent: false, parentCause: null, streak: { cause: null, count: 0 }, updatedAt: when };
  const changed = entries
    .filter((e) => e.kp === kp && e.status === 'parent')
    .map((e) => ({ ...structuredClone(e), status: 'active', updatedAt: when }));
  return { entries: changed, kpStates: [s] };
}

/**
 * 这次练习要复练的条目：未暂停、未毕业，最近一次做错不在这次练习里，这次还没通过过。
 * 先复练最久没动过的。出题时用 entry.keys 作 avoidKeys，保证换数字。
 */
export function dueEntries(entries, { sessionId, limit = Infinity } = {}) {
  return entries
    .filter((e) => e.status === 'active' && e.lastWrongSession !== sessionId && !e.passes.some((p) => p.sessionId === sessionId))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0))
    .slice(0, limit);
}

/** 考前待复查清单（给家长）。 */
export function examChecklist(entries) {
  return entries
    .filter((e) => e.status === 'exam-pending')
    .map((e) => ({ id: e.id, kp: e.kp, templateId: e.templateId, cause: e.lastCause, firstInput: e.firstInput, firstExpected: e.firstExpected }));
}

/** 从存储读出、处理、写回。注意：两张表分两次写，不是一个事务。 */
export async function commitSession(store, opts) {
  const entries = await store.getAll('wrongbook');
  const kpStates = await store.getAll('kpState');
  const out = applySession({ ...opts, entries, kpStates });
  await store.putMany('wrongbook', out.entries);
  await store.putMany('kpState', out.kpStates);
  return out;
}
