import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, hashSeed, newSeed, decNot } from '../src/core/rng.js';
import { D, eq, le, ge, places, digitAt, isInteger, raw } from '../src/core/decimal.js';

function take(rng, k, f = (r) => r.next()) {
  return Array.from({ length: k }, () => f(rng));
}

// ---------- 种子 ----------

describe('种子', () => {
  test('hashSeed：同样的文字得到同样的种子，结果是 32 位无符号整数', () => {
    assert.equal(hashSeed('U1-05#1'), hashSeed('U1-05#1'));
    assert.notEqual(hashSeed('U1-05#1'), hashSeed('U1-05#2'));
    for (const s of ['', 'a', '小数', '😀', 'x'.repeat(1000)]) {
      const h = hashSeed(s);
      assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff, s);
    }
  });

  test('newSeed 返回 32 位无符号整数', () => {
    for (let i = 0; i < 20; i++) {
      const s = newSeed();
      assert.ok(Number.isInteger(s) && s >= 0 && s <= 0xffffffff);
    }
  });

  test('合法与非法种子', () => {
    assert.equal(createRng(0).seed, 0);
    assert.equal(createRng(0xffffffff).seed, 0xffffffff);
    assert.equal(createRng('卷子A').seed, hashSeed('卷子A'));
    for (const bad of [-1, 1.5, 2 ** 32, NaN, null, undefined, {}]) {
      assert.throws(() => createRng(bad), RangeError, String(bad));
    }
  });
});

// ---------- 可复现 ----------

describe('可复现', () => {
  test('同一个种子，序列完全一样', () => {
    assert.deepEqual(take(createRng(20261212), 50), take(createRng(20261212), 50));
    assert.deepEqual(take(createRng('卷子A'), 20), take(createRng('卷子A'), 20));
  });

  test('不同种子，序列不同', () => {
    assert.notDeepEqual(take(createRng(1), 10), take(createRng(2), 10));
  });

  test('next 在 [0, 1) 内', () => {
    const r = createRng(9);
    for (let i = 0; i < 5000; i++) {
      const x = r.next();
      assert.ok(x >= 0 && x < 1);
    }
  });

  test('发生器对象被冻结', () => {
    const r = createRng(1);
    assert.ok(Object.isFrozen(r));
    assert.throws(() => { r.int = null; }, TypeError);
  });
});

describe('fork 子种子', () => {
  test('只取决于原始种子和标签，和已经抽过多少个数无关', () => {
    const a = createRng(123);
    const b = createRng(123);
    take(b, 37);
    assert.deepEqual(take(a.fork('U1-05#1'), 10), take(b.fork('U1-05#1'), 10));
  });

  test('不同标签、不同父种子，子序列不同', () => {
    const r = createRng(123);
    assert.notDeepEqual(take(r.fork('U1-05#1'), 10), take(r.fork('U1-05#2'), 10));
    assert.notDeepEqual(take(createRng(1).fork('x'), 10), take(createRng(2).fork('x'), 10));
  });

  test('fork 不影响父发生器的序列', () => {
    const a = createRng(77);
    const b = createRng(77);
    a.fork('x');
    a.fork('y');
    assert.deepEqual(take(a, 10), take(b, 10));
  });
});

// ---------- 整数与列表 ----------

describe('int', () => {
  test('两端都包括，范围内每个值都能抽到', () => {
    const r = createRng(5);
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
      const x = r.int(3, 9);
      assert.ok(Number.isInteger(x) && x >= 3 && x <= 9);
      seen.add(x);
    }
    assert.equal(seen.size, 7);
    assert.equal(r.int(4, 4), 4);
  });

  test('分布大致均匀：掷 6000 次骰子，每面 800–1200 次', () => {
    const r = createRng(2026);
    const count = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6000; i++) count[r.int(1, 6) - 1]++;
    for (const c of count) assert.ok(c >= 800 && c <= 1200, String(count));
  });

  test('非法参数报错', () => {
    const r = createRng(1);
    assert.throws(() => r.int(5, 1), RangeError);
    assert.throws(() => r.int(1.5, 3), RangeError);
    assert.throws(() => r.int(1, '3'), RangeError);
    assert.throws(() => r.int(0, 2 ** 53), RangeError);
  });
});

describe('pick、shuffle、sample、chance', () => {
  test('pick 从列表里取，空列表报错', () => {
    const r = createRng(3);
    const list = ['a', 'b', 'c'];
    for (let i = 0; i < 100; i++) assert.ok(list.includes(r.pick(list)));
    assert.throws(() => r.pick([]), RangeError);
    assert.throws(() => r.pick('abc'), RangeError);
  });

  test('shuffle 是原列表的一个排列，不改原数组', () => {
    const r = createRng(4);
    const list = [1, 2, 3, 4, 5, 6, 7, 8];
    const copy = [...list];
    const out = r.shuffle(list);
    assert.deepEqual(list, copy);
    assert.deepEqual([...out].sort((x, y) => x - y), copy);
    assert.deepEqual(r.shuffle([]), []);
  });

  test('sample 不重复，k 越界报错', () => {
    const r = createRng(6);
    const list = [1, 2, 3, 4, 5];
    const s = r.sample(list, 3);
    assert.equal(s.length, 3);
    assert.equal(new Set(s).size, 3);
    for (const x of s) assert.ok(list.includes(x));
    assert.deepEqual(r.sample(list, 0), []);
    assert.equal(r.sample(list, 5).length, 5);
    assert.throws(() => r.sample(list, 6), RangeError);
    assert.throws(() => r.sample(list, -1), RangeError);
    assert.throws(() => r.sample(list, 1.5), RangeError);
  });

  test('chance：0 永远 false，1 永远 true，0.3 大约三成', () => {
    const r = createRng(8);
    let hits = 0;
    for (let i = 0; i < 5000; i++) {
      assert.equal(r.chance(0), false);
      assert.equal(r.chance(1), true);
      if (r.chance(0.3)) hits++;
    }
    assert.ok(hits > 1300 && hits < 1700, String(hits));
    assert.throws(() => r.chance(-0.1), RangeError);
    assert.throws(() => r.chance(1.1), RangeError);
    assert.throws(() => r.chance(NaN), RangeError);
  });
});

// ---------- 随机小数 ----------

describe('dec 随机小数', () => {
  test('在范围内，位数不超过要求', () => {
    const r = createRng(11);
    for (let i = 0; i < 2000; i++) {
      const x = r.dec('0.5', '12.75', 2);
      assert.ok(ge(x, '0.5') && le(x, '12.75'), raw(x));
      assert.ok(places(x) <= 2, raw(x));
    }
  });

  test('能抽到两端', () => {
    const r = createRng(12);
    const seen = new Set();
    for (let i = 0; i < 500; i++) seen.add(raw(r.dec('0.1', '0.5', 1)));
    assert.deepEqual([...seen].sort(), ['0.1', '0.2', '0.3', '0.4', '0.5']);
  });

  test('exact：恰好两位小数，末位不为 0（不会出 2.30）', () => {
    const r = createRng(13);
    for (let i = 0; i < 2000; i++) {
      const x = r.dec('0.01', '9.99', 2, { exact: true });
      assert.equal(places(x), 2, raw(x));
      assert.notEqual(digitAt(x, -2), 0, raw(x));
    }
  });

  test('scale 为 0 时出整数，exact 不起作用', () => {
    const r = createRng(14);
    for (let i = 0; i < 200; i++) {
      const x = r.dec('10', '30', 0, { exact: true });
      assert.ok(isInteger(x) && ge(x, 10) && le(x, 30), raw(x));
    }
  });

  test('reject：排除整数', () => {
    const r = createRng(15);
    for (let i = 0; i < 1000; i++) {
      const x = r.dec('0', '3', 1, { reject: isInteger });
      assert.equal(isInteger(x), false, raw(x));
    }
  });

  test('结果已去掉末尾的 0，可以直接参与运算', () => {
    const r = createRng(16);
    for (let i = 0; i < 200; i++) {
      const x = r.dec('1', '2', 3);
      assert.equal(x.s, places(x));
    }
  });

  test('非法参数报错', () => {
    const r = createRng(17);
    assert.throws(() => r.dec('-1', '1', 1), RangeError);
    assert.throws(() => r.dec('2', '1', 1), RangeError);
    assert.throws(() => r.dec('0.125', '1', 2), RangeError);
    assert.throws(() => r.dec('0', '1', -1), RangeError);
    assert.throws(() => r.dec('0', '1', 1.5), RangeError);
    assert.throws(() => r.dec('0', '100000000000000000', 0), RangeError);
  });

  test('抽不到符合条件的数时报错', () => {
    const r = createRng(18);
    assert.throws(() => r.dec('1', '1', 2, { exact: true }), /次都没抽到/);
    assert.throws(() => r.dec('0', '1', 1, { reject: () => true }), /次都没抽到/);
  });

  test('同一个种子抽出的小数一样', () => {
    const f = (r) => raw(r.dec('0.01', '99.99', 2, { exact: true }));
    assert.deepEqual(take(createRng(19), 30, f), take(createRng(19), 30, f));
  });
});

describe('until 与 decNot', () => {
  test('until：抽到能围成三角形的三条边', () => {
    const r = createRng(21);
    for (let i = 0; i < 200; i++) {
      const [a, b, c] = r.until(
        (g) => [g.int(1, 20), g.int(1, 20), g.int(1, 20)],
        ([x, y, z]) => x + y > z && x + z > y && y + z > x,
      );
      assert.ok(a + b > c && a + c > b && b + c > a);
    }
  });

  test('until：抽不到时报错', () => {
    const r = createRng(22);
    assert.throws(() => r.until((g) => g.int(1, 3), (x) => x > 5, 50), /次都没抽到/);
  });

  test('decNot：不会和上一次相同（数值相等也算相同）', () => {
    const r = createRng(23);
    const prev = D('0.30');
    for (let i = 0; i < 1000; i++) {
      const x = decNot(r, prev, '0.1', '0.5', 1);
      assert.equal(eq(x, prev), false, raw(x));
    }
  });

  test('decNot：没有上一次时正常抽，原有的 reject 仍然生效', () => {
    const r = createRng(24);
    for (let i = 0; i < 500; i++) {
      const x = decNot(r, null, '0', '2', 1, { reject: isInteger });
      assert.equal(isInteger(x), false, raw(x));
    }
    for (let i = 0; i < 500; i++) {
      const x = decNot(r, '1.5', '1', '2', 1, { reject: isInteger });
      assert.ok(!isInteger(x) && !eq(x, '1.5'), raw(x));
    }
  });
});
