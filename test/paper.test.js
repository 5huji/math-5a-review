import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { hashSeed } from '../src/core/rng.js';
import {
  buildDiagnosticPaper, paperKeys, summarizePaper, tierOf, spreadBy, interleave, isChoiceType,
  SLOTS, DEFAULT_BUDGET_SEC, CHOICE_CAP, PAPER_VERSION,
} from '../src/exam/paper.js';
import {
  KNOWLEDGE_POINTS, KP_BY_ID, TEMPLATES, TEMPLATES_BY_ID, TEMPLATES_BY_KP, kpInfo,
} from '../src/templates/index.js';

const NOW = '2026-12-12T01:00:00Z';
const SEEDS = 300;
const build = (o = {}) => buildDiagnosticPaper({ seed: 20261212, now: NOW, ...o });
const PAPERS = Array.from({ length: SEEDS }, (_, i) => buildDiagnosticPaper({ seed: i + 1, now: NOW }));
const SCOPE = KNOWLEDGE_POINTS.filter((k) => k.unit <= 3);
const FULL_COUNT = SCOPE.reduce((s, k) => s + SLOTS[k.weight], 0);
const isFig = (q) => q.kp.startsWith('U2-');
const slotOf = (q) => parseInt(q.label.split('#')[1], 10);

function countBy(list, f) {
  const out = {};
  for (const x of list) out[f(x)] = (out[f(x)] ?? 0) + 1;
  return out;
}

// ---------- 模板总表与知识点清单 ----------

describe('模板总表与知识点清单', () => {
  test('第一到第三单元 17 个知识点，编号唯一，每个都有模板', () => {
    assert.equal(SCOPE.length, 17);
    assert.equal(new Set(KNOWLEDGE_POINTS.map((k) => k.id)).size, KNOWLEDGE_POINTS.length);
    for (const k of SCOPE) {
      assert.ok((TEMPLATES_BY_KP[k.id] ?? []).length > 0, `${k.id} 没有模板`);
      assert.equal(k.unit, Number(k.id[1]), k.id);
      assert.ok(k.name.length > 0, k.id);
    }
  });

  test('权重和设计文档第 4 节一致', () => {
    const high = SCOPE.filter((k) => k.weight === 'high').map((k) => k.id);
    assert.deepEqual(high, ['U1-05', 'U1-06', 'U1-07', 'U2-01', 'U2-02', 'U3-01', 'U3-02', 'U3-05']);
    const low = SCOPE.filter((k) => k.weight === 'low').map((k) => k.id);
    assert.deepEqual(low, ['U1-02', 'U2-05']);
  });

  test('模板总表：37 个模板，按编号、按知识点都能查到', () => {
    assert.equal(TEMPLATES.length, 37);
    for (const t of TEMPLATES) {
      assert.equal(TEMPLATES_BY_ID[t.id], t);
      assert.ok(TEMPLATES_BY_KP[t.kp].includes(t), t.id);
      assert.ok(KP_BY_ID[t.kp], t.id);
    }
    assert.equal(Object.values(TEMPLATES_BY_KP).reduce((s, l) => s + l.length, 0), TEMPLATES.length);
  });

  test('kpInfo', () => {
    assert.equal(kpInfo('U1-05').weight, 'high');
    assert.equal(kpInfo('U1-05').name, '小数点移动引起大小变化');
    assert.equal(kpInfo('U9-01'), null);
  });
});

// ---------- 辅助函数 ----------

describe('辅助函数', () => {
  test('tierOf：低 → 中 → 高的第 2 题 → 高的第 1 题', () => {
    assert.equal(tierOf('low', 0), 0);
    assert.equal(tierOf('mid', 0), 1);
    assert.equal(tierOf('high', 1), 2);
    assert.equal(tierOf('high', 0), 3);
  });

  test('isChoiceType', () => {
    assert.ok(isChoiceType('choice'));
    assert.ok(isChoiceType('judge'));
    for (const t of ['calc', 'fill', 'app', 'pair']) assert.equal(isChoiceType(t), false, t);
  });

  test('spreadBy：相邻尽量不同，做不到时把剩下的放在最后', () => {
    const id = (x) => x;
    assert.deepEqual(spreadBy(['a', 'a', 'b', 'b'], id), ['a', 'b', 'a', 'b']);
    assert.deepEqual(spreadBy(['a', 'a', 'a', 'b'], id), ['a', 'b', 'a', 'a']);
    assert.deepEqual(spreadBy([], id), []);
    const src = ['a', 'b'];
    spreadBy(src, id);
    assert.deepEqual(src, ['a', 'b'], '不改原数组');
  });

  test('interleave：均匀插入，第一项不是插进来的', () => {
    assert.deepEqual(interleave([1, 2, 3, 4], ['x', 'y']), [1, 'x', 2, 3, 'y', 4]);
    assert.deepEqual(interleave([1], ['a', 'b', 'c']), [1, 'a', 'b', 'c']);
    assert.deepEqual(interleave([], ['a', 'b']), ['a', 'b']);
    assert.deepEqual(interleave([1, 2], []), [1, 2]);
  });
});

// ---------- 默认诊断卷 ----------

describe('默认诊断卷（第一到第三单元）', () => {
  const p = build();

  test('卷面信息', () => {
    assert.equal(p.version, PAPER_VERSION);
    assert.equal(p.kind, 'diagnostic');
    assert.equal(p.seed, 20261212);
    assert.deepEqual(p.units, [1, 2, 3]);
    assert.equal(p.budgetSec, DEFAULT_BUDGET_SEC);
    assert.equal(p.createdAt, '2026-12-12T01:00:00.000Z');
    assert.equal(p.overBudget, false);
    assert.deepEqual(p.deferred, []);
    assert.deepEqual(p.missingKps, []);
  });

  test('满额 25 题，题号从 1 连续编号，预估用时等于各题之和', () => {
    assert.equal(FULL_COUNT, 25);
    assert.equal(p.questions.length, FULL_COUNT);
    p.questions.forEach((q, i) => assert.equal(q.no, i + 1));
    assert.equal(p.estimatedSec, p.questions.reduce((s, q) => s + q.seconds, 0));
    assert.ok(p.estimatedSec <= p.budgetSec);
  });

  test('同一个种子组出的卷完全一样，不同种子不一样', () => {
    assert.equal(JSON.stringify(build()), JSON.stringify(p));
    const other = build({ seed: 20261213 });
    assert.notDeepEqual(paperKeys(other), paperKeys(p));
  });

  test('字符串种子', () => {
    assert.equal(build({ seed: '第1次诊断' }).seed, hashSeed('第1次诊断'));
  });

  test('卷子和题目都被冻结', () => {
    assert.ok(Object.isFrozen(p));
    assert.ok(Object.isFrozen(p.questions));
    assert.ok(Object.isFrozen(p.questions[0]));
    assert.ok(Object.isFrozen(p.units));
  });

  test('avoidKeys 为空时和默认一样', () => {
    assert.equal(JSON.stringify(build({ avoidKeys: [] })), JSON.stringify(p));
  });
});

// ---------- 300 个种子 ----------

describe(`${SEEDS} 个种子统计`, () => {
  test('每张卷：题数、知识点题数、不重复、题目信息完整', () => {
    for (const p of PAPERS) {
      assert.equal(p.questions.length, FULL_COUNT, `种子 ${p.seed}`);
      assert.equal(p.overBudget, false, `种子 ${p.seed}`);
      const counts = countBy(p.questions, (q) => q.kp);
      for (const k of SCOPE) assert.equal(counts[k.id], SLOTS[k.weight], `种子 ${p.seed} ${k.id}`);
      assert.equal(new Set(paperKeys(p)).size, p.questions.length, `种子 ${p.seed} 有重复题`);
      for (const q of p.questions) {
        const t = TEMPLATES_BY_ID[q.templateId];
        assert.ok(t, q.key);
        assert.equal(t.kp, q.kp, q.key);
        assert.equal(q.weight, KP_BY_ID[q.kp].weight, q.key);
        assert.ok(q.label.startsWith(`${q.kp}#`), q.key);
      }
    }
  });

  test('选择题、判断题合计不超过 20%', () => {
    for (const p of PAPERS) {
      const n = p.questions.filter((q) => isChoiceType(q.type)).length;
      assert.ok(n <= Math.floor(p.questions.length * CHOICE_CAP), `种子 ${p.seed}：${n} 道`);
    }
  });

  test('第一题不是图形题，两道图形题不挨着', () => {
    for (const p of PAPERS) {
      assert.equal(isFig(p.questions[0]), false, `种子 ${p.seed}`);
      for (let i = 1; i < p.questions.length; i++) {
        assert.ok(!(isFig(p.questions[i]) && isFig(p.questions[i - 1])), `种子 ${p.seed} 第 ${i} 题`);
      }
    }
  });

  test('有两个以上模板的知识点，两道题用不同模板', () => {
    for (const p of PAPERS) {
      for (const k of SCOPE) {
        const qs = p.questions.filter((q) => q.kp === k.id);
        if (qs.length === 2 && TEMPLATES_BY_KP[k.id].length >= 2) {
          assert.notEqual(qs[0].templateId, qs[1].templateId, `种子 ${p.seed} ${k.id}`);
        }
      }
    }
  });

  test('相邻两题是同一知识点的情况不超过 2%', () => {
    let same = 0;
    let pairs = 0;
    for (const p of PAPERS) {
      for (let i = 1; i < p.questions.length; i++) {
        pairs++;
        if (p.questions[i].kp === p.questions[i - 1].kp) same++;
      }
    }
    assert.ok(same <= pairs * 0.02, `${same} / ${pairs}`);
  });
});

// ---------- 避开上一张卷 ----------

describe('避开上一张卷', () => {
  test('同一个种子连组 5 张，每张都不和上一张重复', () => {
    let prev = build();
    for (let i = 0; i < 5; i++) {
      const next = build({ avoidKeys: paperKeys(prev) });
      const old = new Set(paperKeys(prev));
      const dup = paperKeys(next).filter((k) => old.has(k));
      assert.deepEqual(dup, [], `第 ${i + 2} 张`);
      assert.equal(next.questions.length, FULL_COUNT);
      prev = next;
    }
  });

  test('不同种子的多张卷，也都能避开上一张', () => {
    for (let s = 1; s <= 50; s++) {
      const a = buildDiagnosticPaper({ seed: s, now: NOW });
      const b = buildDiagnosticPaper({ seed: s + 1000, now: NOW, avoidKeys: paperKeys(a) });
      const old = new Set(paperKeys(a));
      assert.equal(paperKeys(b).filter((k) => old.has(k)).length, 0, `种子 ${s}`);
    }
  });
});

// ---------- 按时间裁题 ----------

describe('按时间裁题', () => {
  test('10 分钟：不超时，高权重知识点都在，裁题顺序是低 → 中 → 高的第 2 题', () => {
    for (let s = 1; s <= 50; s++) {
      const p = buildDiagnosticPaper({ seed: s, now: NOW, budgetSec: 600 });
      assert.ok(p.estimatedSec <= 600, `种子 ${s}`);
      assert.equal(p.overBudget, false, `种子 ${s}`);
      for (const k of SCOPE.filter((x) => x.weight === 'high')) {
        assert.ok(p.questions.some((q) => q.kp === k.id && slotOf(q) === 0), `种子 ${s} 缺 ${k.id}`);
      }
      assert.ok(p.deferred.length > 0, `种子 ${s}`);
      for (const d of p.deferred) assert.equal(d.reason, 'time', `种子 ${s}`);
      const deferredMax = Math.max(...p.deferred.map((d) => tierOf(KP_BY_ID[d.kp].weight, d.slot)));
      const keptMin = Math.min(...p.questions.map((q) => tierOf(q.weight, slotOf(q))));
      assert.ok(keptMin >= deferredMax, `种子 ${s}：留下的最低档 ${keptMin}，裁掉的最高档 ${deferredMax}`);
      const present = new Set(p.questions.map((q) => q.kp));
      assert.deepEqual([...p.missingKps], SCOPE.map((k) => k.id).filter((id) => !present.has(id)), `种子 ${s}`);
      const deferredKps = new Set(p.deferred.map((d) => d.kp));
      for (const id of p.missingKps) assert.ok(deferredKps.has(id), `种子 ${s} ${id}`);
    }
  });

  test('只给 1 分钟：只剩 8 道高权重的第 1 题，标为超时', () => {
    const p = build({ budgetSec: 60 });
    assert.equal(p.overBudget, true);
    assert.equal(p.questions.length, 8);
    for (const q of p.questions) {
      assert.equal(q.weight, 'high', q.key);
      assert.equal(slotOf(q), 0, q.key);
    }
  });

  test('时间上限越小，题越少', () => {
    let last = Infinity;
    for (let b = 1800; b >= 300; b -= 60) {
      const n = build({ budgetSec: b }).questions.length;
      assert.ok(n <= last, `${b} 秒：${n} 题，比上一档多`);
      last = n;
    }
  });

  test('时间充足时不裁题', () => {
    const p = build({ budgetSec: 3600 });
    assert.equal(p.questions.length, FULL_COUNT);
    assert.deepEqual(p.deferred, []);
  });
});

// ---------- 只出某些单元 ----------

describe('只出某些单元', () => {
  test('单个单元的题数', () => {
    const expect = { 1: 10, 2: 7, 3: 8 };
    for (const [u, n] of Object.entries(expect)) {
      const p = build({ units: [Number(u)] });
      assert.equal(p.questions.length, n, `第 ${u} 单元`);
      for (const q of p.questions) assert.equal(q.kp[1], u, q.key);
      assert.ok(p.questions.filter((q) => isChoiceType(q.type)).length <= Math.floor(n * CHOICE_CAP), `第 ${u} 单元`);
    }
  });

  test('第一、三单元：没有图形题', () => {
    const p = build({ units: [1, 3] });
    assert.equal(p.questions.length, 18);
    assert.equal(p.questions.filter(isFig).length, 0);
  });

  test('单元顺序写乱或写重复，结果不变', () => {
    const a = build({ units: [3, 1, 1] });
    assert.deepEqual(a.units, [1, 3]);
    assert.equal(JSON.stringify(a), JSON.stringify(build({ units: [1, 3] })));
  });
});

// ---------- 参数检查 ----------

describe('参数检查', () => {
  test('单元编号不对时报错', () => {
    for (const units of [[], [0], [9], [1.5], 'abc', null]) {
      assert.throws(() => build({ units }), RangeError, JSON.stringify(units));
    }
  });

  test('时间上限不对时报错', () => {
    for (const budgetSec of [0, -60, 1.5, '600']) {
      assert.throws(() => build({ budgetSec }), RangeError, String(budgetSec));
    }
  });
});

// ---------- 概况 ----------

describe('paperKeys 与 summarizePaper', () => {
  test('paperKeys', () => {
    const p = build();
    const keys = paperKeys(p);
    assert.equal(keys.length, p.questions.length);
    assert.equal(keys[0], p.questions[0].key);
  });

  test('summarizePaper：各项合计等于题数', () => {
    const p = build();
    const s = summarizePaper(p);
    assert.equal(s.count, 25);
    assert.equal(Object.values(s.byUnit).reduce((a, b) => a + b, 0), 25);
    assert.equal(Object.values(s.byType).reduce((a, b) => a + b, 0), 25);
    assert.deepEqual(Object.keys(s.byUnit).sort(), ['U1', 'U2', 'U3']);
    assert.equal(s.byUnit.U2, 7);
    assert.equal(s.minutes, Math.round(p.estimatedSec / 6) / 10);
    assert.equal(s.budgetMinutes, 25);
    assert.equal(s.overBudget, false);
    assert.deepEqual(s.missingKps, []);
  });
});
