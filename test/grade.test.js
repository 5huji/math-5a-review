import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildDiagnosticPaper } from '../src/exam/paper.js';
import {
  STATUS, PENDING, normalizeChoice, checkChoice, checkAnswer, diagnose, gradeQuestion,
  resultCauseLabel, gradePaper, isKnownCause,
} from '../src/exam/grade.js';
import { decAnswer, choiceAnswer, pairAnswer, mistakes, causeLabel } from '../src/templates/common.js';
import { D, eq, add, powerOfTenRatio } from '../src/core/decimal.js';

const NOW = '2026-12-12T01:00:00Z';
const PAPER = buildDiagnosticPaper({ seed: 20261212, now: NOW });
const ALL_RIGHT = Object.fromEntries(PAPER.questions.map((x) => [x.no, { input: x.answer.value }]));

function mk(answer, pairs = [], extra = {}) {
  return { no: 1, key: 'T-1|{}', templateId: 'T-1', kp: 'U1-05', type: 'fill', answer, mistakes: mistakes(answer, pairs), ...extra };
}

const DEC = mk(decAnswer('0.0364'), [['0.00364', 'concept.shift-amount']]);
const DEC2 = mk(decAnswer('7.996', 2));
const PAIR = mk(pairAnswer(3, 5), [], { type: 'pair' });
const PAIR_SAME = mk(pairAnswer(4, 4), [], { type: 'pair' });
const CHOICE = mk(choiceAnswer(['>', '<', '='], '<'), [['>', 'concept.compare-by-length']], { type: 'choice' });

const diag = (question, input) => diagnose(question, checkAnswer(question, input));

// ---------- 选择题 ----------

describe('选择题输入', () => {
  test('normalizeChoice：全角转半角、去空白', () => {
    assert.equal(normalizeChoice('＞'), '>');
    assert.equal(normalizeChoice(' ＜ '), '<');
    assert.equal(normalizeChoice('＝'), '=');
    assert.equal(normalizeChoice('不 够'), '不够');
    assert.equal(normalizeChoice(null), '');
    assert.equal(normalizeChoice(undefined), '');
  });

  test('checkChoice：对、错、无法识别', () => {
    const a = CHOICE.answer;
    assert.equal(checkChoice('<', a).status, 'correct');
    assert.equal(checkChoice('＜', a).status, 'correct');
    assert.equal(checkChoice(' < ', a).status, 'correct');
    assert.equal(checkChoice('>', a).status, 'wrong');
    assert.equal(checkChoice('>', a).parsed, '>');
    for (const bad of ['x', '', '  ', null, undefined, '<>']) {
      assert.equal(checkChoice(bad, a).status, 'invalid', JSON.stringify(bad));
    }
  });

  test('长选项：空格写法不同也能对上', () => {
    const a = choiceAnswer(['向右平移 5 格，再向上平移 1 格', '向左平移 5 格，再向上平移 1 格'], '向左平移 5 格，再向上平移 1 格');
    assert.equal(checkChoice('向左平移5格，再向上平移1格', a).status, 'correct');
    assert.equal(checkChoice('向右平移 5 格，再向上平移 1 格', a).status, 'wrong');
  });
});

// ---------- 判分 ----------

describe('checkAnswer', () => {
  test('小数：保留写出的位数', () => {
    assert.deepEqual([checkAnswer(DEC2, '8.00').status, checkAnswer(DEC2, '8.00').text], ['correct', '8.00']);
    assert.deepEqual([checkAnswer(DEC2, '8').status, checkAnswer(DEC2, '8').text], ['format', '8']);
    assert.equal(checkAnswer(DEC, '０．０３６４').status, 'correct');
    assert.equal(checkAnswer(DEC, '1,5').status, 'invalid');
    assert.equal(checkAnswer(DEC, '1,5').text, null);
  });

  test('数对：存成 3,5', () => {
    assert.deepEqual([checkAnswer(PAIR, { col: '3', row: '5' }).status, checkAnswer(PAIR, { col: '3', row: '5' }).text], ['correct', '3,5']);
    assert.equal(checkAnswer(PAIR, '（5，3）').text, '5,3');
    assert.equal(checkAnswer(PAIR, '3.5').status, 'invalid');
  });

  test('选择题：存成选项原文', () => {
    assert.equal(checkAnswer(CHOICE, '＞').text, '>');
  });

  test('未知的答案类型报错', () => {
    assert.throws(() => checkAnswer(mk({ kind: 'essay', value: 'x' }), 'x'), RangeError);
  });
});

// ---------- 错因 ----------

describe('diagnose：错因顺序', () => {
  test('对的题、无法识别的题没有错因', () => {
    assert.equal(diag(DEC, '0.0364'), null);
    assert.equal(diag(DEC, 'abc'), null);
  });

  test('1. 位数写法不对 → 审题 · 保留位数', () => {
    assert.deepEqual(diag(DEC2, '8'), { cause: 'review.places', source: 'rule' });
    assert.deepEqual(diag(DEC2, '8.0'), { cause: 'review.places', source: 'rule' });
  });

  test('2. 模板的常见错误答案优先于通用规则', () => {
    // 0.00364 是正确答案的 1/10，通用规则会判“小数点位置”，但模板写了更具体的错因
    assert.deepEqual(diag(DEC, '0.00364'), { cause: 'concept.shift-amount', source: 'template' });
    assert.deepEqual(diag(DEC, '0.003640'), { cause: 'concept.shift-amount', source: 'template' });
    assert.deepEqual(diag(CHOICE, '>'), { cause: 'concept.compare-by-length', source: 'template' });
  });

  test('3. 通用规则：小数点错位', () => {
    assert.deepEqual(diag(DEC, '0.364'), { cause: 'calc.decimal-point', source: 'rule' });
    assert.deepEqual(diag(DEC, '364'), { cause: 'calc.decimal-point', source: 'rule' });
    assert.deepEqual(diag(DEC2, '80.0'), { cause: 'calc.decimal-point', source: 'rule' });
  });

  test('3. 通用规则：数对列和行颠倒（列行相同时不适用）', () => {
    assert.deepEqual(diag(PAIR, '(5, 3)'), { cause: 'concept.coord-swap', source: 'rule' });
    assert.deepEqual(diag(PAIR_SAME, '(4, 5)'), { cause: null, source: PENDING });
  });

  test('4. 都不符合 → 待定', () => {
    assert.deepEqual(diag(DEC, '0.5'), { cause: null, source: PENDING });
    assert.deepEqual(diag(DEC2, '8.01'), { cause: null, source: PENDING });
    assert.deepEqual(diag(PAIR, '(3, 6)'), { cause: null, source: PENDING });
    assert.deepEqual(diag(CHOICE, '='), { cause: null, source: PENDING });
  });
});

// ---------- 单题 ----------

describe('gradeQuestion', () => {
  test('无法识别：请孩子重输，不生成记录', () => {
    const g = gradeQuestion(DEC, 'abc');
    assert.deepEqual({ ...g }, { status: 'invalid', retry: true, key: DEC.key });
  });

  test('答对：不进错题本；标了“不确定”就进', () => {
    const a = gradeQuestion(DEC, '0.0364');
    assert.equal(a.correct, true);
    assert.equal(a.toWrongbook, false);
    assert.equal(a.cause, null);
    assert.equal(a.causeSource, null);
    const b = gradeQuestion(DEC, '0.0364', { unsure: true });
    assert.equal(b.correct, true);
    assert.equal(b.unsure, true);
    assert.equal(b.toWrongbook, true);
  });

  test('答错：记录作答、正确答案和错因', () => {
    const g = gradeQuestion(DEC2, '8', { ms: 32000 });
    assert.equal(g.status, 'format');
    assert.equal(g.correct, false);
    assert.equal(g.toWrongbook, true);
    assert.equal(g.input, '8');
    assert.equal(g.expected, '8.00');
    assert.equal(g.cause, 'review.places');
    assert.equal(g.kp, 'U1-05');
    assert.equal(g.templateId, 'T-1');
    assert.equal(g.no, 1);
    assert.equal(g.ms, 32000);
    assert.ok(Object.isFrozen(g));
  });

  test('作答用时：取整，负数和非数字记为空', () => {
    assert.equal(gradeQuestion(DEC, '1', { ms: 1234.6 }).ms, 1235);
    assert.equal(gradeQuestion(DEC, '1', { ms: 0 }).ms, 0);
    for (const ms of [-1, NaN, Infinity, '100', undefined]) {
      assert.equal(gradeQuestion(DEC, '1', { ms }).ms, null, String(ms));
    }
  });

  test('resultCauseLabel', () => {
    assert.equal(resultCauseLabel(gradeQuestion(DEC, '0.0364')), '');
    assert.equal(resultCauseLabel(null), '');
    assert.equal(resultCauseLabel(gradeQuestion(DEC, '0.5')), '待定');
    assert.equal(resultCauseLabel(gradeQuestion(DEC, '0.364')), causeLabel('calc.decimal-point'));
  });

  test('STATUS 与 isKnownCause', () => {
    assert.deepEqual([...STATUS], ['correct', 'format', 'wrong', 'invalid']);
    assert.ok(isKnownCause(null));
    assert.ok(isKnownCause('calc.decimal-point'));
    assert.equal(isKnownCause('calc.typo'), false);
  });
});

// ---------- 整卷 ----------

describe('gradePaper', () => {
  test('全部答对', () => {
    const r = gradePaper(PAPER, ALL_RIGHT);
    assert.equal(r.paperSeed, 20261212);
    assert.equal(r.total, 25);
    assert.equal(r.answered, 25);
    assert.equal(r.correct, 25);
    assert.equal(r.wrong, 0);
    assert.deepEqual(r.wrongbook, []);
    assert.deepEqual(r.skipped, []);
    assert.deepEqual({ ...r.byCause }, {});
    assert.deepEqual(r.weakKps, []);
    for (const k of Object.values(r.byKp)) assert.equal(k.verdict, 'ok', k.kp);
    assert.equal(Object.values(r.byKp).reduce((s, k) => s + k.total, 0), 25);
    assert.equal(r.byKp['U1-05'].name, '小数点移动引起大小变化');
    assert.equal(r.byKp['U1-05'].weight, 'high');
    assert.equal(r.byKp['U1-05'].total, 2);
  });

  test('对象、数组、Map、直接写字符串，结果一样', () => {
    const base = JSON.stringify(gradePaper(PAPER, ALL_RIGHT));
    const arr = PAPER.questions.map((x) => ({ input: x.answer.value }));
    const map = new Map(PAPER.questions.map((x) => [x.no, { input: x.answer.value }]));
    const strs = Object.fromEntries(PAPER.questions.map((x) => [x.no, x.answer.value]));
    assert.equal(JSON.stringify(gradePaper(PAPER, arr)), base);
    assert.equal(JSON.stringify(gradePaper(PAPER, map)), base);
    assert.equal(JSON.stringify(gradePaper(PAPER, strs)), base);
  });

  test('一题都没做：全部记为“没做”，知识点未诊断', () => {
    for (const resp of [{}, undefined, null, []]) {
      const r = gradePaper(PAPER, resp);
      assert.equal(r.answered, 0);
      assert.equal(r.skipped.length, 25);
      for (const s of r.skipped) assert.equal(s.reason, 'blank');
      for (const k of Object.values(r.byKp)) assert.equal(k.verdict, 'untested');
      assert.deepEqual(r.weakKps, []);
      assert.deepEqual(r.wrongbook, []);
    }
  });

  test('无法识别的作答记为“没做”，不算错', () => {
    const resp = { ...ALL_RIGHT, 1: { input: 'abc' }, 2: { input: '' } };
    const r = gradePaper(PAPER, resp);
    assert.equal(r.answered, 23);
    assert.equal(r.wrong, 0);
    assert.deepEqual(r.skipped.map((s) => [s.no, s.reason]), [[1, 'invalid'], [2, 'invalid']]);
  });

  test('只标了“不确定”：知识点算薄弱，进错题本', () => {
    const q1 = PAPER.questions[0];
    const r = gradePaper(PAPER, { ...ALL_RIGHT, [q1.no]: { input: q1.answer.value, unsure: true } });
    assert.equal(r.correct, 25);
    assert.equal(r.wrongbook.length, 1);
    assert.equal(r.wrongbook[0].no, q1.no);
    assert.deepEqual(r.weakKps, [q1.kp]);
    assert.equal(r.byKp[q1.kp].unsure, 1);
  });

  test('判不出错因的计入“待定”；错题本按题号顺序', () => {
    const target = PAPER.questions.find((x) => {
      if (x.answer.kind !== 'decimal' || x.answer.places !== undefined) return false;
      const w = add(x.answer.value, '0.007');
      return !x.mistakes.some((m) => eq(m.value, w)) && powerOfTenRatio(w, x.answer.value) === null;
    });
    assert.ok(target, '卷子里应有能出“待定”的小数题');
    const choiceQ = PAPER.questions.find((x) => x.answer.kind === 'choice' && x.mistakes.length > 0);
    assert.ok(choiceQ);
    const resp = {
      ...ALL_RIGHT,
      [target.no]: { input: add(target.answer.value, '0.007').toString() },
      [choiceQ.no]: { input: choiceQ.mistakes[0].value },
    };
    const r = gradePaper(PAPER, resp);
    assert.equal(r.wrong, 2);
    assert.equal(r.byCause[PENDING], 1);
    assert.equal(r.byCause[choiceQ.mistakes[0].cause], 1);
    assert.deepEqual(r.wrongbook.map((x) => x.no), [target.no, choiceQ.no].sort((a, b) => a - b));
    assert.ok(r.weakKps.includes(target.kp) && r.weakKps.includes(choiceQ.kp));
    assert.equal(r.byKp[target.kp].verdict, 'weak');
  });

  test('作答格式不对时报错', () => {
    assert.throws(() => gradePaper(PAPER, { 1: { foo: 1 } }), TypeError);
    assert.throws(() => gradePaper(PAPER, { 1: 5n }), TypeError);
  });

  test('结果被冻结', () => {
    const r = gradePaper(PAPER, ALL_RIGHT);
    assert.ok(Object.isFrozen(r));
    assert.ok(Object.isFrozen(r.results));
    assert.ok(Object.isFrozen(r.byKp['U1-05']));
  });
});

// ---------- 300 张卷 ----------

describe('300 张卷', () => {
  test('每个常见错误答案都判回模板里写的错因；正确答案都判对', () => {
    let n = 0;
    for (let s = 1; s <= 300; s++) {
      const p = buildDiagnosticPaper({ seed: s, now: NOW });
      for (const x of p.questions) {
        assert.equal(gradeQuestion(x, x.answer.value).correct, true, x.key);
        for (const m of x.mistakes) {
          const g = gradeQuestion(x, m.value);
          assert.equal(g.status, 'wrong', `${x.key} ${m.value}`);
          assert.equal(g.cause, m.cause, `${x.key} ${m.value}`);
          assert.equal(g.causeSource, 'template', `${x.key} ${m.value}`);
          assert.ok(isKnownCause(g.cause));
          n++;
        }
      }
    }
    assert.ok(n > 10000, `只试了 ${n} 个错误答案`);
  });

  test('D 能读回所有小数作答记录', () => {
    const r = gradePaper(PAPER, ALL_RIGHT);
    for (const x of r.results) if (x.type !== 'pair' && x.type !== 'choice') assert.doesNotThrow(() => D(x.input), x.key);
  });
});
