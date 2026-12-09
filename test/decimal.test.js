import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  D, isDec, ZERO, ONE,
  add, sub, mul, sum, product, neg, abs,
  divExact, isDivisible,
  cmp, eq, lt, le, gt, ge, min, max, sign, isZero,
  trim, places, isInteger, withScale, shift,
  roundTo, ceilInt,
  digitAt, setDigit, powerOfTenRatio,
  str, raw, fixed, toNumber,
  normalizeInput, parseAnswer, checkDecimal,
} from '../src/core/decimal.js';

// ---------- 构造 ----------

describe('D 构造', () => {
  test('字符串保留写出的位数', () => {
    const x = D('12.50');
    assert.equal(x.n, 1250n);
    assert.equal(x.s, 2);
    assert.equal(raw(x), '12.50');
  });

  test('省略整数部分或小数部分、正负号、空白', () => {
    assert.equal(raw(D('.5')), '0.5');
    assert.equal(raw(D('5.')), '5');
    assert.equal(raw(D('+3')), '3');
    assert.equal(raw(D('-0.5')), '-0.5');
    assert.equal(raw(D(' 2.5 ')), '2.5');
  });

  test('整数、bigint、简单浮点数', () => {
    assert.equal(raw(D(42)), '42');
    assert.equal(raw(D(-7)), '-7');
    assert.equal(raw(D(5n)), '5');
    assert.equal(raw(D(0.5)), '0.5');
  });

  test('已经是 Dec 的原样返回', () => {
    const x = D('1.5');
    assert.equal(D(x), x);
    assert.ok(isDec(x));
    assert.equal(isDec({ n: 1n, s: 0 }), false);
    assert.equal(isDec(null), false);
  });

  test('非法输入报错', () => {
    for (const bad of ['', '.', 'abc', '1e5', '1,000', '1.2.3', '--1']) {
      assert.throws(() => D(bad), TypeError, bad);
    }
    assert.throws(() => D(null), TypeError);
    assert.throws(() => D(undefined), TypeError);
    assert.throws(() => D({}), TypeError);
    assert.throws(() => D(NaN), RangeError);
    assert.throws(() => D(Infinity), RangeError);
    assert.throws(() => D(2 ** 53), RangeError);
    assert.throws(() => D(1e-7), RangeError);
  });

  test('先用浮点数算好再传进来，拿到的已经是错的数', () => {
    assert.equal(eq(D(0.1 + 0.2), '0.3'), false);
    assert.equal(raw(add('0.1', '0.2')), '0.3');
  });

  test('常量', () => {
    assert.equal(raw(ZERO), '0');
    assert.equal(raw(ONE), '1');
  });
});

describe('不可变与序列化', () => {
  test('对象被冻结', () => {
    const x = D('1.5');
    assert.ok(Object.isFrozen(x));
    assert.throws(() => { x.n = 5n; }, TypeError);
  });

  test('toString、模板字符串、JSON 都保留位数，能原样读回', () => {
    const x = D('1.50');
    assert.equal(String(x), '1.50');
    assert.equal(`${x}`, '1.50');
    const json = JSON.stringify({ a: x });
    assert.equal(json, '{"a":"1.50"}');
    const back = D(JSON.parse(json).a);
    assert.equal(back.s, 2);
    assert.ok(eq(back, x));
  });
});

// ---------- 运算 ----------

describe('加减法（第三单元）', () => {
  test('课本竖式', () => {
    assert.equal(raw(add('7.92', '4.6')), '12.52');
    assert.equal(raw(sub('12.6', '7.82')), '4.78');
    assert.equal(raw(add('0.52', '52')), '52.52');
    assert.equal(raw(sub('10', '0.01')), '9.99');
    assert.equal(raw(sub('1', '2.5')), '-1.5');
  });

  test('运算律与减法的性质', () => {
    assert.equal(str(sum(['6.7', '12.25', '3.3', '7.75'])), '30');
    assert.ok(eq(sub(sub('18.75', '0.43'), '4.57'), sub('18.75', add('0.43', '4.57'))));
    assert.equal(str(sub('13.25', add('6.25', '3.5'))), '3.5');
    // 去括号时符号没变的错误答案
    assert.equal(str(add(sub('13.25', '6.25'), '3.5')), '10.5');
    assert.equal(raw(sum([])), '0');
  });
});

describe('乘法（第五单元）', () => {
  test('积的小数位数 = 乘数小数位数之和', () => {
    assert.equal(raw(mul('2.35', 4)), '9.40');
    assert.equal(str(mul('2.35', 4)), '9.4');
    assert.equal(raw(mul('0.26', '0.14')), '0.0364');
    assert.equal(raw(mul('0.1', '0.1')), '0.01');
    assert.equal(raw(mul('3.3', '0.2')), '0.66');
    assert.equal(str(mul('8', '1.25')), '10');
    assert.equal(raw(mul('5.53', '2.8')), '15.484');
    assert.equal(raw(mul('7.5', '2.35')), '17.625');
  });

  test('连乘与分配律', () => {
    assert.equal(str(product(['2.5', '0.66', '4'])), '6.6');
    assert.equal(str(product(['0.8', '1.2', '12.5'])), '12');
    const left = add(mul('32.2', 4), mul('17.8', 4));
    assert.equal(str(left), '200');
    assert.ok(eq(left, mul(add('32.2', '17.8'), 4)));
  });

  test('积与乘数比大小', () => {
    assert.ok(lt(mul('3.6', '0.9'), '3.6'));
    assert.ok(gt(mul('3.6', '1.1'), '3.6'));
  });

  test('取相反数和绝对值', () => {
    assert.equal(raw(neg('3.2')), '-3.2');
    assert.equal(raw(neg('-1')), '1');
    assert.equal(raw(abs('-0.05')), '0.05');
  });
});

describe('除法（只给出题程序用）', () => {
  test('有限小数返回商，并去掉末尾的 0', () => {
    assert.equal(raw(divExact('9', '2')), '4.5');
    assert.equal(raw(divExact('2.5', '0.5')), '5');
    assert.equal(raw(divExact('3.00', '1')), '3');
    assert.equal(raw(divExact('-6', '4')), '-1.5');
    assert.equal(raw(divExact('6', '-4')), '-1.5');
    assert.equal(raw(divExact('1', '1024')), '0.0009765625');
  });

  test('除不尽或超过位数上限返回 null', () => {
    assert.equal(divExact('1', '3'), null);
    assert.equal(divExact('1', '1024', 5), null);
  });

  test('除数为 0 报错', () => {
    assert.throws(() => divExact('1', '0'), RangeError);
  });

  test('isDivisible：商必须是整数', () => {
    assert.equal(isDivisible('18', '3'), true);
    assert.equal(isDivisible('2.4', '0.6'), true);
    assert.equal(isDivisible('20', '8'), false);
    assert.equal(isDivisible('7', '3'), false);
  });
});

describe('比较（第一单元）', () => {
  test('大小比较与排序', () => {
    assert.equal(cmp('5.001', '5.09'), -1);
    assert.ok(eq('8', '8.00'));
    assert.ok(lt('0.703', '0.73'));
    assert.ok(gt('7.30', '3.07'));
    assert.ok(le('1', '1.0'));
    assert.ok(ge('1.0', '1'));
    const sorted = ['0.73', '7.30', '3.07', '0.703'].map((x) => D(x)).sort(cmp).map(raw);
    assert.deepEqual(sorted, ['0.703', '0.73', '3.07', '7.30']);
  });

  test('min、max、sign、isZero', () => {
    assert.equal(raw(min('0.7', '0.70')), '0.7');
    assert.equal(raw(max('3.07', '3.7')), '3.7');
    assert.equal(sign('-0.01'), -1);
    assert.equal(sign('0.00'), 0);
    assert.equal(sign('2'), 1);
    assert.ok(isZero('0.000'));
  });
});

describe('小数的性质与位数', () => {
  test('trim 只去小数末尾的 0', () => {
    assert.equal(raw(trim('20.020')), '20.02');
    assert.equal(raw(trim('0.700')), '0.7');
    assert.equal(raw(trim('100')), '100');
    const x = D('1.5');
    assert.equal(trim(x), x);
  });

  test('places 与 isInteger', () => {
    assert.equal(places('20.020'), 2);
    assert.equal(places('3.000'), 0);
    assert.ok(isInteger('3.000'));
    assert.equal(isInteger('3.01'), false);
  });

  test('withScale：不改变大小改写位数', () => {
    assert.equal(raw(withScale('0.7', 3)), '0.700');
    assert.equal(raw(withScale('5', 2)), '5.00');
    assert.equal(raw(withScale('1.230', 2)), '1.23');
    assert.throws(() => withScale('1.234', 2), RangeError);
    assert.throws(() => withScale('1', -1), RangeError);
    assert.throws(() => withScale('1', 1.5), RangeError);
  });
});

describe('小数点移动与名数改写', () => {
  test('扩大与缩小，位数不够补 0', () => {
    assert.equal(raw(shift('0.05', 2)), '5');
    assert.equal(raw(shift('3.2', -3)), '0.0032');
    assert.equal(raw(shift('0.408', 3)), '408');
    assert.equal(raw(shift('4.5', 3)), '4500');
    assert.equal(raw(shift('12', -1)), '1.2');
    assert.equal(raw(shift('2.50', 1)), '25');
    assert.equal(raw(shift('0', 3)), '0');
    assert.equal(raw(shift('1', 0)), '1');
    assert.throws(() => shift('1', 1.5), RangeError);
  });

  test('课本里的名数改写', () => {
    assert.equal(str(shift(302, -2)), '3.02'); // 302 cm = 3.02 m
    assert.equal(str(add(8, shift(700, -3))), '8.7'); // 8 kg 700 g = 8.7 kg
    assert.equal(str(add(4, shift(60, -3))), '4.06'); // 4 吨 60 千克 = 4.06 吨
    assert.equal(str(shift(860700, -4)), '86.07'); // 860700 = 86.07 万
    assert.equal(str(shift(2060, -2)), '20.6'); // 2060 hm² = 20.6 km²
  });
});

describe('取近似数', () => {
  test('四舍五入，末尾的 0 保留', () => {
    assert.equal(raw(roundTo('49.973', 1)), '50.0');
    assert.equal(fixed('7.996', 2), '8.00');
    assert.equal(fixed('2.345', 2), '2.35');
    assert.equal(fixed('2.344', 2), '2.34');
    assert.equal(fixed('15.484', 1), '15.5');
    assert.equal(fixed('17.625', 2), '17.63');
    assert.equal(fixed('-2.345', 2), '-2.35');
    assert.equal(raw(roundTo('8', 2)), '8.00');
  });

  test('近似数是 4.30 的三位小数：最小 4.295，最大 4.304', () => {
    assert.equal(fixed('4.295', 2), '4.30');
    assert.equal(fixed('4.304', 2), '4.30');
    assert.equal(fixed('4.294', 2), '4.29');
    assert.equal(fixed('4.305', 2), '4.31');
  });

  test('进一法与去尾法', () => {
    assert.equal(fixed('3.2', 0, 'up'), '4');
    assert.equal(fixed('3.0', 0, 'up'), '3');
    assert.equal(fixed('3.99', 1, 'down'), '3.9');
    assert.equal(raw(ceilInt('3.2')), '4');
    assert.equal(raw(ceilInt('5')), '5');
    assert.equal(raw(ceilInt('5.01')), '6');
  });

  test('非法参数报错', () => {
    assert.throws(() => roundTo('1', -1), RangeError);
    assert.throws(() => roundTo('1.555', 2, 'bogus'), RangeError);
    assert.throws(() => roundTo('1.5', 2, 'bogus'), RangeError);
  });
});

describe('数位', () => {
  test('digitAt', () => {
    assert.equal(digitAt('42.195', -2), 9);
    assert.equal(digitAt('42.195', 1), 4);
    assert.equal(digitAt('42.195', 0), 2);
    assert.equal(digitAt('42.195', -4), 0);
    assert.equal(digitAt('42.195', 3), 0);
    assert.equal(digitAt('-3.5', 0), 3);
    assert.throws(() => digitAt('1', 0.5), RangeError);
  });

  test('setDigit：看错数位', () => {
    assert.equal(str(setDigit('3.49', -2, 6)), '3.46');
    assert.equal(str(setDigit('5.38', -1, 8)), '5.88');
    assert.equal(str(setDigit('1.2', -3, 7)), '1.207');
    assert.throws(() => setDigit('-1', 0, 2), RangeError);
    assert.throws(() => setDigit('1.2', -1, 10), RangeError);
  });
});

describe('小数点错位判定', () => {
  test('powerOfTenRatio', () => {
    assert.equal(powerOfTenRatio('0.364', '0.0364'), 1);
    assert.equal(powerOfTenRatio('0.00364', '0.0364'), -1);
    assert.equal(powerOfTenRatio('364', '0.0364'), 4);
    assert.equal(powerOfTenRatio('0.365', '0.0364'), null);
    assert.equal(powerOfTenRatio('0.0364', '0.0364'), null);
    assert.equal(powerOfTenRatio('0', '1'), null);
    assert.equal(powerOfTenRatio('3640000', '0.0364'), null);
    assert.equal(powerOfTenRatio('3640000', '0.0364', 8), 8);
  });
});

describe('输出', () => {
  test('str、raw、toNumber', () => {
    assert.equal(str(mul('2.5', 4)), '10');
    assert.equal(raw(mul('2.5', 4)), '10.0');
    assert.equal(raw(D('-0.05')), '-0.05');
    assert.equal(str('-0'), '0');
    assert.equal(toNumber('2.5'), 2.5);
  });
});

// ---------- 作答与判分 ----------

describe('作答解析', () => {
  test('normalizeInput', () => {
    assert.equal(normalizeInput('１２．５'), '12.5');
    assert.equal(normalizeInput('3。5'), '3.5');
    assert.equal(normalizeInput(' 1 2 . 5 '), '12.5');
    assert.equal(normalizeInput('−3'), '-3');
    assert.equal(normalizeInput('1,000'), '1,000');
  });

  test('parseAnswer 记录写出的位数', () => {
    const p = parseAnswer('8.00');
    assert.equal(p.places, 2);
    assert.equal(p.text, '8.00');
    assert.ok(eq(p.value, 8));
    assert.equal(parseAnswer(' 0.70 ').places, 2);
    assert.equal(parseAnswer(8).places, 0);
  });

  test('无法识别返回 null', () => {
    for (const bad of ['', '1,000', 'abc', null, undefined]) {
      assert.equal(parseAnswer(bad), null, String(bad));
    }
  });
});

describe('判分 checkDecimal', () => {
  test('不要求位数时只比较数值', () => {
    assert.equal(checkDecimal('0.7', '0.70').status, 'correct');
    assert.equal(checkDecimal('0.70', '0.7').status, 'correct');
    assert.equal(checkDecimal('0.07', '0.7').status, 'wrong');
  });

  test('保留两位小数：8 和 8.0 判为格式错，8.00 才对', () => {
    assert.equal(checkDecimal('8.00', '7.996', { places: 2 }).status, 'correct');
    assert.equal(checkDecimal('8', '7.996', { places: 2 }).status, 'format');
    assert.equal(checkDecimal('8.0', '7.996', { places: 2 }).status, 'format');
    assert.equal(checkDecimal('8.000', '7.996', { places: 2 }).status, 'format');
    assert.equal(checkDecimal('7.99', '7.996', { places: 2 }).status, 'wrong');
  });

  test('保留一位小数', () => {
    assert.equal(checkDecimal('50.0', '49.973', { places: 1 }).status, 'correct');
    assert.equal(checkDecimal('50', '49.973', { places: 1 }).status, 'format');
    assert.equal(checkDecimal('１５．５', '15.484', { places: 1 }).status, 'correct');
  });

  test('无法识别不算错', () => {
    assert.equal(checkDecimal('', '1').status, 'invalid');
    assert.equal(checkDecimal('1,5', '1.5').status, 'invalid');
    assert.equal(checkDecimal('1,5', '1.5').parsed, null);
  });
});

// ---------- 随机回归（固定种子，结果可复现） ----------

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randDec(r, maxScale) {
  const n = Math.floor(r() * 200001) - 100000;
  const s = Math.floor(r() * (maxScale + 1));
  return shift(D(n), -s);
}

describe('随机回归', () => {
  test('加减互逆、乘法交换、乘除互逆', () => {
    const r = rng(20261212);
    for (let i = 0; i < 2000; i++) {
      const a = randDec(r, 2);
      const b = randDec(r, 2);
      assert.ok(eq(sub(add(a, b), b), a), `${a} ${b}`);
      assert.ok(eq(mul(a, b), mul(b, a)), `${a} ${b}`);
      if (!isZero(b)) assert.ok(eq(divExact(mul(a, b), b), a), `${a} ${b}`);
    }
  });

  test('近似数位数固定，误差不超过半个单位；进一不变小，去尾不变大', () => {
    const r = rng(42);
    for (let i = 0; i < 2000; i++) {
      const x = randDec(r, 4);
      for (let p = 0; p <= 2; p++) {
        const h = roundTo(x, p);
        assert.equal(h.s, p);
        assert.ok(le(abs(sub(h, x)), shift(D(5), -(p + 1))), `${x} ${p}`);
        assert.ok(ge(abs(roundTo(x, p, 'up')), abs(x)), `${x} ${p} up`);
        assert.ok(le(abs(roundTo(x, p, 'down')), abs(x)), `${x} ${p} down`);
      }
    }
  });

  test('小数点移动往返、输出再读回', () => {
    const r = rng(7);
    for (let i = 0; i < 1000; i++) {
      const x = randDec(r, 3);
      for (let k = 1; k <= 4; k++) assert.ok(eq(shift(shift(x, k), -k), x), `${x} ${k}`);
      assert.ok(eq(D(str(x)), x));
      assert.equal(D(raw(x)).s, x.s);
    }
  });
});
