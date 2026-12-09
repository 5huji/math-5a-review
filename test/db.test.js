import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMA, STORE_NAMES, SCHEMA_VERSION, APP_ID, keyOf, createMemoryBackend, createStore,
  validateBackup, backupFileName, requestPersistence, newId,
} from '../src/store/db.js';
import { buildDiagnosticPaper } from '../src/exam/paper.js';
import { gradePaper } from '../src/exam/grade.js';

const NOW = '2026-12-12T01:00:00Z';
const mem = () => createStore(createMemoryBackend());

async function seeded() {
  const s = mem();
  await s.put('papers', { id: 'p-1', seed: 1 });
  await s.put('sessions', { id: 's-1', paperId: 'p-1' });
  await s.putMany('attempts', [
    { id: 's-1#1', sessionId: 's-1', kp: 'U1-05' },
    { id: 's-1#2', sessionId: 's-1', kp: 'U3-01' },
  ]);
  await s.put('wrongbook', { id: 'w-1', kp: 'U3-01', status: 'active' });
  await s.put('kpState', { kp: 'U3-01', level: 'weak' });
  await s.setMeta('lastBackupAt', '2026-12-05T01:00:00.000Z');
  return s;
}

// ---------- 表结构 ----------

describe('表结构', () => {
  test('6 张表，主键和索引', () => {
    assert.deepEqual([...STORE_NAMES], ['papers', 'sessions', 'attempts', 'wrongbook', 'kpState', 'meta']);
    assert.equal(SCHEMA.kpState.keyPath, 'kp');
    assert.equal(SCHEMA.meta.keyPath, 'key');
    assert.deepEqual(Object.keys(SCHEMA.attempts.indexes), ['sessionId', 'kp']);
    assert.deepEqual(Object.keys(SCHEMA.wrongbook.indexes), ['kp', 'status']);
    assert.deepEqual(Object.keys(SCHEMA.sessions.indexes), ['paperId']);
    assert.ok(Object.isFrozen(SCHEMA));
  });

  test('keyOf：取主键，不合格时报错', () => {
    assert.equal(keyOf('papers', { id: 'p-1' }), 'p-1');
    assert.equal(keyOf('papers', { id: 3 }), 3);
    assert.equal(keyOf('kpState', { kp: 'U1-05' }), 'U1-05');
    for (const bad of [null, undefined, 'x', 5, [], [{ id: 1 }]]) {
      assert.throws(() => keyOf('papers', bad), TypeError, JSON.stringify(bad));
    }
    for (const id of [undefined, '', null, NaN, Infinity, {}, true]) {
      assert.throws(() => keyOf('papers', { id }), /缺少主键/, String(id));
    }
    assert.throws(() => keyOf('nope', { id: 1 }), RangeError);
  });
});

// ---------- 内存版 ----------

describe('内存版存储', () => {
  test('存、取、覆盖；没有的记录返回 undefined', async () => {
    const s = mem();
    assert.equal(await s.get('papers', 'p-1'), undefined);
    assert.equal(await s.put('papers', { id: 'p-1', v: 1 }), 'p-1');
    await s.put('papers', { id: 'p-1', v: 2 });
    assert.deepEqual(await s.get('papers', 'p-1'), { id: 'p-1', v: 2 });
    assert.equal((await s.getAll('papers')).length, 1);
  });

  test('存进去和读出来的都是副本', async () => {
    const s = mem();
    const rec = { id: 'p-1', list: [1, 2] };
    await s.put('papers', rec);
    rec.list.push(3);
    const a = await s.get('papers', 'p-1');
    assert.deepEqual(a.list, [1, 2]);
    a.list.push(9);
    (await s.getAll('papers'))[0].list.push(9);
    assert.deepEqual((await s.get('papers', 'p-1')).list, [1, 2]);
  });

  test('按主键排序：数字在前、字符串在后', async () => {
    const s = mem();
    await s.putMany('papers', [{ id: 'b' }, { id: 10 }, { id: 'a' }, { id: 2 }]);
    assert.deepEqual((await s.getAll('papers')).map((x) => x.id), [2, 10, 'a', 'b']);
  });

  test('按索引查', async () => {
    const s = await seeded();
    assert.deepEqual((await s.getAllBy('attempts', 'sessionId', 's-1')).map((x) => x.id), ['s-1#1', 's-1#2']);
    assert.deepEqual((await s.getAllBy('attempts', 'kp', 'U3-01')).map((x) => x.id), ['s-1#2']);
    assert.deepEqual(await s.getAllBy('wrongbook', 'status', 'graduated'), []);
    await assert.rejects(() => s.getAllBy('papers', 'kp', 'x'), /没有索引/);
    await assert.rejects(() => s.getAllBy('nope', 'kp', 'x'), /没有这个表/);
  });

  test('批量写入：返回条数；有一条不合格就一条都不写', async () => {
    const s = mem();
    assert.equal(await s.putMany('wrongbook', [{ id: 'w-1' }, { id: 'w-2' }]), 2);
    await assert.rejects(() => s.putMany('wrongbook', [{ id: 'w-3' }, { kp: '缺主键' }]), /缺少主键/);
    assert.deepEqual((await s.getAll('wrongbook')).map((x) => x.id), ['w-1', 'w-2']);
    assert.equal(await s.putMany('wrongbook', []), 0);
  });

  test('删除与清空', async () => {
    const s = await seeded();
    await s.delete('attempts', 's-1#1');
    await s.delete('attempts', '不存在');
    assert.deepEqual((await s.getAll('attempts')).map((x) => x.id), ['s-1#2']);
    await s.clear('attempts');
    assert.deepEqual(await s.getAll('attempts'), []);
    assert.equal((await s.getAll('papers')).length, 1, '只清这一张表');
  });

  test('表名写错时报错', async () => {
    const s = mem();
    for (const f of [() => s.get('nope', 1), () => s.getAll('nope'), () => s.put('nope', { id: 1 }), () => s.delete('nope', 1), () => s.clear('nope')]) {
      await assert.rejects(f, /没有这个表/);
    }
  });

  test('close 不报错', async () => {
    await mem().close();
  });
});

// ---------- 设置项与备份提醒 ----------

describe('设置项与备份提醒', () => {
  test('getMeta 默认值、setMeta 覆盖、可以存对象', async () => {
    const s = mem();
    assert.equal(await s.getMeta('x'), undefined);
    assert.equal(await s.getMeta('x', 0), 0);
    await s.setMeta('x', 1);
    await s.setMeta('x', { a: [1] });
    assert.deepEqual(await s.getMeta('x', 0), { a: [1] });
  });

  test('daysSinceBackup', async () => {
    const s = mem();
    assert.equal(await s.daysSinceBackup(NOW), null);
    await s.markBackedUp(NOW);
    assert.equal(await s.getMeta('lastBackupAt'), '2026-12-12T01:00:00.000Z');
    assert.equal(await s.daysSinceBackup(NOW), 0);
    await s.markBackedUp('2026-12-05T01:00:00Z');
    assert.equal(await s.daysSinceBackup(NOW), 7);
    await s.markBackedUp('2026-12-05T04:00:00Z');
    assert.equal(await s.daysSinceBackup(NOW), 6, '不满 7 天按 6 天算');
  });
});

// ---------- 导出与导入 ----------

describe('导出与导入', () => {
  test('导出的结构', async () => {
    const s = await seeded();
    const b = await s.exportBackup(NOW);
    assert.equal(b.app, APP_ID);
    assert.equal(b.schema, SCHEMA_VERSION);
    assert.equal(b.exportedAt, '2026-12-12T01:00:00.000Z');
    assert.deepEqual(Object.keys(b.data), [...STORE_NAMES]);
    assert.deepEqual(b.counts, { papers: 1, sessions: 1, attempts: 2, wrongbook: 1, kpState: 1, meta: 1 });
    assert.deepEqual(validateBackup(JSON.stringify(b)), b.data);
  });

  test('导入对象或 JSON 文字都行；整体替换，不是合并', async () => {
    const src = await seeded();
    const b = await src.exportBackup(NOW);
    for (const input of [b, JSON.stringify(b)]) {
      const s = mem();
      await s.put('papers', { id: '旧卷' });
      await s.put('wrongbook', { id: '旧错题', kp: 'U1-01', status: 'active' });
      assert.deepEqual(await s.importBackup(input), b.counts);
      assert.equal(await s.get('papers', '旧卷'), undefined);
      assert.equal(await s.get('wrongbook', '旧错题'), undefined);
      assert.equal(JSON.stringify(await s.exportBackup(NOW)), JSON.stringify(b));
    }
  });

  test('导入空备份会清空全部数据', async () => {
    const s = await seeded();
    const empty = { app: APP_ID, schema: 1, data: Object.fromEntries(STORE_NAMES.map((n) => [n, []])) };
    await s.importBackup(empty);
    for (const n of STORE_NAMES) assert.deepEqual(await s.getAll(n), [], n);
  });

  test('拒绝坏备份，原来的数据不动', async () => {
    const s = await seeded();
    const good = await s.exportBackup(NOW);
    const before = JSON.stringify(good);
    const bad = (f) => {
      const b = structuredClone(good);
      f(b);
      return b;
    };
    const cases = [
      ['{oops', /不是有效的 JSON/],
      [null, /备份内容不对/],
      ['"abc"', /备份内容不对/],
      [bad((b) => { b.app = 'other'; }), /不是本工具/],
      [bad((b) => { delete b.schema; }), /缺少版本号/],
      [bad((b) => { b.schema = 0; }), /缺少版本号/],
      [bad((b) => { b.schema = SCHEMA_VERSION + 1; }), /更新的版本/],
      [bad((b) => { delete b.data; }), /缺少数据/],
      [bad((b) => { b.data = []; }), /缺少数据/],
      [bad((b) => { delete b.data.attempts; }), /缺少表 attempts/],
      [bad((b) => { b.data.meta = {}; }), /缺少表 meta/],
      [bad((b) => { b.data.extra = []; }), /不认识的表/],
      [bad((b) => { delete b.data.attempts[1].id; }), /缺少主键/],
      [bad((b) => { b.data.attempts.push(b.data.attempts[0]); }), /主键重复/],
    ];
    for (const [input, re] of cases) {
      await assert.rejects(() => s.importBackup(input), re, String(re));
      assert.equal(JSON.stringify(await s.exportBackup(NOW)), before, `${re} 之后数据变了`);
    }
  });

  test('backupFileName', () => {
    assert.equal(backupFileName(NOW), 'math-5a-review-backup-2026-12-12.json');
    assert.match(backupFileName(), /^math-5a-review-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });
});

// ---------- 其他 ----------

describe('长期保存与编号', () => {
  test('requestPersistence', async () => {
    const nav = (persisted, persist) => ({ storage: { persisted: async () => persisted, persist: async () => persist } });
    assert.equal(await requestPersistence(nav(true, false)), 'granted');
    assert.equal(await requestPersistence(nav(false, true)), 'granted');
    assert.equal(await requestPersistence(nav(false, false)), 'denied');
    assert.equal(await requestPersistence({ storage: { persist: async () => true } }), 'granted');
    assert.equal(await requestPersistence({ storage: { persist: async () => { throw new Error('x'); } } }), 'unsupported');
    assert.equal(await requestPersistence({}), 'unsupported');
    assert.equal(await requestPersistence(undefined), 'unsupported');
  });

  test('newId：带前缀，1000 个不重复', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId('w')));
    assert.equal(ids.size, 1000);
    for (const id of ids) assert.match(id, /^w-[0-9a-f-]{32,36}$/);
  });
});

// ---------- 真实数据 ----------

describe('真实数据走一遍', () => {
  test('组卷 → 判分 → 存储 → 导出 → 导入，数据不变', async () => {
    const paper = buildDiagnosticPaper({ seed: 20261212, now: NOW });
    const resp = Object.fromEntries(paper.questions.map((q, i) => [
      q.no,
      { input: i % 4 === 0 && q.mistakes.length ? q.mistakes[0].value : q.answer.value, unsure: i % 7 === 0, ms: 20000 + i },
    ]));
    const report = gradePaper(paper, resp);
    const s = mem();
    const paperId = `p-${paper.seed}`;
    const sessionId = newId('s');
    await s.put('papers', { id: paperId, ...paper });
    await s.put('sessions', { id: sessionId, paperId, startedAt: NOW, correct: report.correct, total: report.total, byCause: report.byCause });
    await s.putMany('attempts', report.results.map((r) => ({ id: `${sessionId}#${r.no}`, sessionId, ...r })));

    const s2 = mem();
    await s2.importBackup(JSON.stringify(await s.exportBackup(NOW)));
    const back = await s2.get('papers', paperId);
    assert.equal(JSON.stringify(back.questions), JSON.stringify(paper.questions));
    const attempts = await s2.getAllBy('attempts', 'sessionId', sessionId);
    assert.equal(attempts.length, report.results.length);
    const byNo = Object.fromEntries(attempts.map((a) => [a.no, a]));
    for (const r of report.results) {
      const { id, sessionId: sid, ...rest } = byNo[r.no];
      assert.deepEqual(rest, { ...r }, `第 ${r.no} 题`);
    }
    assert.deepEqual((await s2.get('sessions', sessionId)).byCause, { ...report.byCause });
  });
});
