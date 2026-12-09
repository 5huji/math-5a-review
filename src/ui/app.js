/**
 * 首页和诊断卷界面（第一版）
 *
 * 页面：首页 → 卷子预览 → 诊断卷（一屏一题，做的时候不显示对错）→ 结果。
 * 数据存在本机 IndexedDB，经 src/store/db.js 读写。
 * index.html 里要有 <main id='app'>，并用 <script type='module' src='src/ui/app.js'> 引入。
 * 错题复练、主任务、星星还没做，下一步再加。
 */

import { buildDiagnosticPaper, paperKeys, summarizePaper } from '../exam/paper.js';
import { gradeQuestion, gradePaper, resultCauseLabel } from '../exam/grade.js';
import { openIndexedDB, createStore, requestPersistence, newId, backupFileName } from '../store/db.js';
import { commitSession, isOpen, LEVEL_LABEL, STARS, PASSES_TO_GRADUATE, dueEntries, resolveParent, examChecklist } from '../review/wrongbook.js';
import { KNOWLEDGE_POINTS, kpInfo } from '../templates/index.js';
import { getCard, CARD_UNITS } from '../cards/cards.js';
import { pairText, causeLabel } from '../templates/common.js';
import { paginate } from './pages.js';
import { keypadHtml, pressKey } from './keypad.js';
import { buildReview, redoOf, buildRetest, withContext } from '../review/session.js';
import { createRng, newSeed } from '../core/rng.js';

const UNIT_NAMES = {
  1: '第一单元 小数的意义和性质',
  2: '第二单元 图形的位置与运动（一）',
  3: '第三单元 小数加减法',
};
// shortcut: 提醒天数先写死 7 天，设计文档定了别的数再改
const BACKUP_REMIND_DAYS = 7;
const KP_VERDICT = { ok: '这次都对', weak: '要练', untested: '没做到' };

const app = document.getElementById('app');
let store = null;
let persist = 'unsupported';
let view = { name: 'home' };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const notice = (msg) => (msg ? `<div class='card notice'>${esc(msg)}</div>` : '');

// ---------- 首页（给孩子看）、错题本、家长页 ----------

const UNITS_LATER = [
  ['第四单元', '三角形的边与角', '12/19'],
  ['第五单元', '小数乘法', '12/19'],
  ['第六单元', '多边形面积的计算', '12/19'],
  ['第七单元', '字母表达', '12/26'],
];
const LEVEL_TAG = { untested: 'tag gray', weak: 'tag red', practicing: 'tag', mastered: 'tag blue' };
const BAR = [['mastered', 'lv-m'], ['practicing', 'lv-p'], ['weak', 'lv-w']];
const STATUS_TAG = { parent: '等家长讲', 'exam-pending': '考前待复查' };
const SESSION_KIND = { practice: '练习', diagnostic: '诊断卷' };
const unitIds = () => Object.keys(UNIT_NAMES).map(Number);
const byNewest = (a, b) => (a.updatedAt < b.updatedAt ? 1 : -1);
const entryCause = (e) => (e.unsureOnly ? '我不确定' : e.lastCause ? causeLabel(e.lastCause) : '错因待定');

/** 单元卡片：彩色条 + 点开看知识点明细（用原生 details，不用写展开逻辑）。 */
function unitCard(u, levelOf) {
  const [n, title] = UNIT_NAMES[u].split(' ');
  const kps = KNOWLEDGE_POINTS.filter((k) => k.unit === u);
  const lv = kps.map((k) => levelOf.get(k.id) ?? 'untested');
  const count = (l) => lv.filter((x) => x === l).length;
  const bar = BAR.map(([l, c]) => `<i class='${c}' style='width:${(count(l) / kps.length) * 100}%'></i>`).join('');
  const rows = kps.map((k, i) =>
    `<div><span>${esc(k.name)}</span><span>${CARD_UNITS.includes(u) ? `<button class='ghost' data-act='card' data-kp='${esc(k.id)}'>📖 卡片</button> ` : ''}<span class='${LEVEL_TAG[lv[i]]}'>${esc(LEVEL_LABEL[lv[i]])}</span></span></div>`).join('');
  return `<details class='card unit'><summary><b>${esc(n)}</b><span class='sub'>${esc(title)}</span>
    <span class='bar' role='img' aria-label='掌握 ${count('mastered')} 个，练习中 ${count('practicing')} 个，薄弱 ${count('weak')} 个，共 ${kps.length} 个'>${bar}</span>
    <span class='sub'>掌握 ${count('mastered')} / ${kps.length} · 点开看明细</span></summary>
    <div class='kps'>${rows}</div></details>`;
}

function entryRow(e) {
  const n = new Set(e.passes.map((p) => p.sessionId)).size;
  const left = Math.max(0, PASSES_TO_GRADUATE - n);
  const was = e.unsureOnly ? '答对了，但标了不确定' : `当时写 ${e.firstInput ?? '？'}，应为 ${e.firstExpected ?? '？'}`;
  return `<div class='wb-item'><span class='grow'><b>${esc(kpName(e.kp))}</b>
    ${STATUS_TAG[e.status] ? `<span class='tag'>${STATUS_TAG[e.status]}</span>` : ''}<br>
    <span class='tag red'>${esc(entryCause(e))}</span> <span class='sub'>${esc(was)}</span></span>
    ${CARD_UNITS.includes(kpInfo(e.kp)?.unit) ? `<button class='ghost' data-act='card' data-kp='${esc(e.kp)}' aria-label='看知识点卡片'>📖</button>` : ''}
    <span class='dots' role='img' aria-label='已做对 ${n} 次，要 ${PASSES_TO_GRADUATE} 次'>${'●'.repeat(n)}<span class='o'>${'●'.repeat(left)}</span></span></div>`;
}

async function showHome(msg = '') {
  view = { name: 'home' };
  const [wrongbook, kpStates, sessions, stars, days] = await Promise.all([
    store.getAll('wrongbook'),
    store.getAll('kpState'),
    store.getAll('sessions'),
    store.getMeta('stars', 0),
    store.daysSinceBackup(),
  ]);
  const open = wrongbook.filter(isOpen).sort(byNewest);
  const due = dueEntries(wrongbook, { sessionId: '' }).length;
  const practices = sessions.filter((s) => s.kind === 'practice').length;
  const levelOf = new Map(kpStates.map((s) => [s.kp, s.level]));
  const later = UNITS_LATER.map(([n, title, by]) => `<div class='card unit locked'><b>${n}</b><span class='sub'>${title}</span>
    <div class='bar'></div><span class='sub'>🔒 题目还在做，${by} 前上线</span></div>`).join('');
  const backupWarn = days === null || days >= BACKUP_REMIND_DAYS;

  app.innerHTML = `
    ${notice(msg)}
    <div class='top'>
      <div class='card hero'>
        <h1>今天练一练吧！</h1>
        <div>第 ${practices + 1} 次练习</div>
        <div class='steps'><span>① ${due ? `复练错题 ${due} 道` : '错题本是空的，不用复练'}</span><span>② 主任务</span><span>③ 收尾回测</span></div>
        <button data-act='preview'>开始今天的练习 →</button>
      </div>
      <div class='card stars'><div class='n'>⭐ ${stars}</div><div>累计星星</div>
        <div class='sub'>已完成 ${practices} 次练习<br>毕业错题 ${wrongbook.length - open.length} 道</div></div>
    </div>
    <h2>我的单元</h2>
    <div class='units'>${unitIds().map((u) => unitCard(u, levelOf)).join('')}${later}
      <div class='card legend'><b class='lv-m'></b>掌握<b class='lv-p'></b>练习中<b class='lv-w'></b>薄弱<b class='lv-u'></b>未诊断</div></div>
    <div class='card'>
      <div class='row'><h2 class='grow'>错题本 · ${open.length ? `还有 ${open.length} 道没过关` : '没有没过关的题'}</h2>
        ${open.length ? "<button class='ghost' data-act='wb'>全部 →</button>" : ''}</div>
      ${open.slice(0, 3).map(entryRow).join('')}
    </div>
    <div class='parent-link'><button class='ghost' data-act='parent'>👤 家长</button>
      <div class='sub${backupWarn ? ' warn' : ''}'>${days === null ? '还没有导出过备份' : `上次备份是 ${days} 天前`}</div></div>`;
}

async function showWrongbook() {
  view = { name: 'wb' };
  const all = await store.getAll('wrongbook');
  const open = all.filter(isOpen).sort(byNewest);
  const groups = unitIds().map((u) => [u, open.filter((e) => kpInfo(e.kp)?.unit === u)]).filter(([, list]) => list.length);
  app.innerHTML = `
    <div class='row'><h1 class='grow'>错题本</h1><button class='ghost' data-act='home'>回首页</button></div>
    <p class='sub'>在两次不同的练习里各做对一次（换了数字的新题），这道题就毕业了。● 是已经做对的次数。</p>
    ${groups.length ? '' : "<div class='card'>没有没过关的题。</div>"}
    ${groups.map(([u, list]) => `<div class='card'><h2>${esc(UNIT_NAMES[u])}</h2>${list.map(entryRow).join('')}</div>`).join('')}
    <div class='card'><h2>已毕业 ${all.length - open.length} 道</h2></div>`;
  window.scrollTo(0, 0);
}

async function showParent(msg = '') {
  view = { name: 'parent' };
  const [wrongbook, kpStates, sessions, days] = await Promise.all([
    store.getAll('wrongbook'),
    store.getAll('kpState'),
    store.getAll('sessions'),
    store.daysSinceBackup(),
  ]);
  const needs = kpStates.filter((s) => s.needsParent);
  const causes = {};
  for (const e of wrongbook.filter(isOpen)) causes[entryCause(e)] = (causes[entryCause(e)] ?? 0) + 1;
  const exam = examChecklist(wrongbook);
  const recent = [...sessions].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1)).slice(0, 10);
  const day = (iso) => new Date(iso).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
  const backupWarn = days === null || days >= BACKUP_REMIND_DAYS;

  app.innerHTML = `
    <div class='row'><h1 class='grow'>家长</h1><button class='ghost' data-act='home'>回首页</button></div>
    ${notice(msg)}
    <div class='pgrid'>
      <div class='card'><h2>需要家长讲解</h2>
        ${needs.length ? needs.map((s) => `<div class='wb-item'><span class='grow'><b>${esc(kpName(s.kp))}</b><br>
          “${esc(causeLabel(s.parentCause))}”连着错了 3 次，这个知识点的错题已暂停推送</span>
          <button data-act='resolve' data-kp='${esc(s.kp)}'>讲完了</button></div>`).join('') : "<p class='sub'>现在没有。</p>"}
      </div>
      <div class='card'><h2>出一张诊断卷</h2>
        ${unitIds().map((u) => `<label class='unit-pick'><input type='checkbox' name='unit' value='${u}' checked> ${esc(UNIT_NAMES[u])}</label>`).join('<br>')}
        <div class='btns'><button data-act='preview'>出卷</button></div>
        <p class='sub'>出卷后可以选“开始练习”，或者“只做诊断卷”（不显示对错、不复练）。</p>
      </div>
      <div class='card'><h2>练习记录</h2>
        ${recent.length ? `<table><tr><th>日期</th><th>类型</th><th>对 / 做</th></tr>${recent.map((s) =>
          `<tr><td>${day(s.startedAt)}</td><td>${SESSION_KIND[s.kind] ?? esc(s.kind)}</td><td>${s.correct} / ${s.answered ?? s.total}</td></tr>`).join('')}</table>`
          : "<p class='sub'>还没有记录。</p>"}
      </div>
      <div class='card'><h2>没过关的错题 · 按错因</h2>
        ${Object.keys(causes).length ? Object.entries(causes).sort((a, b) => b[1] - a[1])
          .map(([c, n]) => `<span class='tag red'>${esc(c)} ${n}</span>`).join(' ') : "<p class='sub'>没有。</p>"}
      </div>
      <div class='card'><h2>考前待复查清单</h2>
        ${exam.length ? exam.map((x) => `<div class='wb-item'><span class='grow'><b>${esc(kpName(x.kp))}</b>
          当时写 ${esc(x.firstInput ?? '？')}，应为 ${esc(x.firstExpected ?? '？')}</span></div>`).join('')
          : "<p class='sub'>第 5 次练习（1/9–10）才会有内容。</p>"}
      </div>
      <div class='card'><h2>备份</h2>
        <p${backupWarn ? " class='hint'" : ''}>${days === null ? '还没有导出过备份。' : `上次备份是 ${days} 天前。`}${backupWarn ? '建议现在导出一次。' : ''}</p>
        ${persist === 'denied' ? "<p class='hint'>浏览器没答应长期保存本机数据，记录有可能被清掉，请按时导出备份。</p>" : ''}
        <div class='btns'>
          <button data-act='export'>导出备份</button>
          <button class='ghost' data-act='import'>从备份恢复</button>
          <input type='file' id='importFile' accept='application/json,.json' hidden>
        </div>
      </div>
    </div>`;
  window.scrollTo(0, 0);
}

/** 家长讲完了：这个知识点的错题恢复推送。 */
async function resolveKp(kp) {
  const out = resolveParent({ entries: await store.getAll('wrongbook'), kpStates: await store.getAll('kpState'), kp });
  await store.putMany('wrongbook', out.entries);
  await store.putMany('kpState', out.kpStates);
  await showParent(`${kpName(kp)}：恢复推送了。`);
}

// ---------- 知识点卡片 ----------

const BACK = { home: () => showHome(), wb: () => showWrongbook(), parent: () => showParent() };
const CARD_ICON = { 一句话: '💡', 例题: '✏️', 常见错法: '⚠️' };

/** 从首页单元卡或错题本点进来；返回时回到原来那一页。 */
async function showCard(kp) {
  const from = BACK[view.name] ? view.name : 'home';
  view = { name: 'card' };
  const back = `<button class='ghost' data-act='back' data-from='${from}'>← 返回</button>`;
  let card = null;
  let err = '';
  try {
    card = await getCard(kp, kpInfo(kp)?.unit);
  } catch (e) {
    err = e.message;
  }
  if (!card) {
    app.innerHTML = `<div class='row'><h1 class='grow'>${esc(kpName(kp))}</h1>${back}</div>${notice(err || '这个知识点的卡片还没写好。')}`;
    return;
  }
  app.innerHTML = `
    <div class='row'><h1 class='grow'>${esc(card.name)}</h1>${back}</div>
    <p class='sub'>${esc(card.id)}</p>
    ${card.sections.map((s) => `<div class='card kcard'><h2>${CARD_ICON[s.title] ?? ''} ${esc(s.title)}</h2>${s.html}</div>`).join('')}
    <div class='btns'>${back}</div>`;
  window.scrollTo(0, 0);
}

// ---------- 卷子预览 ----------

async function showPreview() {
  // 首页没有单元勾选，默认出全部已做好的单元；家长页可以勾选
  const boxes = [...app.querySelectorAll("input[name='unit']")];
  const units = boxes.length ? boxes.filter((el) => el.checked).map((el) => Number(el.value)) : Object.keys(UNIT_NAMES).map(Number);
  if (units.length === 0) return showParent('至少选一个单元。');
  const avoidKeys = await store.getMeta('lastPaperKeys', []);
  const paper = buildDiagnosticPaper({ units, avoidKeys });
  const s = summarizePaper(paper);
  const sessionId = newId('s');
  const rng = createRng(newSeed());
  const review = buildReview(await store.getAll('wrongbook'), { sessionId, rng });
  view = { name: 'preview', paper, review, sessionId, rng };
  app.innerHTML = `
    <h1>诊断卷</h1>
    <div class='card'>
      <p>共 ${s.count} 题，预计 ${s.minutes} 分钟（上限 ${s.budgetMinutes} 分钟）。</p>
      ${s.overBudget ? "<p class='hint'>这张卷预计会超时，可以少选一个单元。</p>" : ''}
      ${s.missingKps.length ? `<p class='sub'>这次没出到的知识点：${esc(s.missingKps.join('、'))}，留到下一次。</p>` : ''}
      <p>${review.length ? `先复练错题 ${review.length} 道，再做这张卷。` : '错题本是空的，直接做这张卷。'}</p>
      <p class='sub'>开始练习：每页交了就看对错，错的当场订正，再换个数字重做，最后回测一次。<br>只做诊断卷：做的时候不显示对错，全部做完再看结果，不复练错题。<br>不会的题空着，算跳过，不算错。</p>
    </div>
    <div class='btns'>
      <button data-act='practice'>开始练习</button>
      <button class='ghost' data-act='start'>只做诊断卷</button>
      <button class='ghost' data-act='home'>回首页</button>
    </div>`;
}

// ---------- 做题 ----------

const RETEST = '收尾回测';
const toPages = (qs, title, note = '') => paginate(qs).map((page, i) => ({ title, qs: page, note: i === 0 ? note : '' }));

function startPaper() {
  const pages = toPages(view.paper.questions, '诊断卷');
  view = { name: 'paper', mode: 'diagnostic', paper: view.paper, pages, p: 0, responses: [], choices: {}, startedAt: new Date() };
  renderPage();
}

function startPractice() {
  const { paper, review, sessionId, rng } = view;
  const pages = [...toPages(review, '错题复练'), ...toPages(paper.questions, '主任务')];
  view = { name: 'paper', mode: 'practice', paper, sessionId, rng, pages, p: 0, results: [], retestAdded: false, choices: {}, startedAt: new Date() };
  renderPage();
}

function answerInput(q) {
  const a = q.answer;
  const no = q.no;
  if (a.kind === 'choice') {
    return `<div class='choices'>${a.options.map((o) =>
      `<button class='choice' data-act='choose' data-no='${no}' data-v='${esc(o)}'>${esc(o)}</button>`).join('')}</div>`;
  }
  if (a.kind === 'pair') {
    return `<div class='pair'>（ <input class='ans' data-no='${no}' data-part='col' inputmode='none' autocomplete='off' aria-label='第 ${no} 题 列'> ，
      <input class='ans' data-no='${no}' data-part='row' inputmode='none' autocomplete='off' aria-label='第 ${no} 题 行'> ）</div>`;
  }
  return `<input class='ans' data-no='${no}' inputmode='none' autocomplete='off' aria-label='第 ${no} 题 答案'>`;
}

function renderPage() {
  const { pages, p } = view;
  const { title, qs, note } = pages[p];
  // 练习时后面可能还会插订正页、回测页，加完回测才算真正最后一页
  const last = p + 1 === pages.length && (view.mode !== 'practice' || view.retestAdded);
  view.shownAt = performance.now();
  view.choices = {};
  app.innerHTML = `
    <h2>${esc(title)}</h2>
    <p class='sub'>第 ${p + 1} / ${pages.length} 页 · 不会的题空着，算跳过</p>
    ${note}
    <div class='qgrid${qs.length === 1 ? ' single' : ''}'>
    ${qs.map((q) => `
      <div class='card q' data-no='${q.no}'>
        <div class='q-text'><span class='q-no'>${q.no}</span>${q.redo ? "<span class='sub'>（重做）</span>" : ''}${esc(q.prompt)}</div>
        ${answerInput(q)}
        <label class='unsure'><input type='checkbox' class='unsure-box'> 我不确定</label>
      </div>`).join('')}
    </div>
    ${qs.some((q) => q.answer.kind !== 'choice') ? keypadHtml() : ''}
    <div class='btns'>
      <button data-act='next'>${last ? '交卷' : '下一页'}</button>
      <button class='ghost' data-act='quit'>退出</button>
    </div>`;
  window.scrollTo(0, 0);
  app.querySelector('input.ans')?.focus();
}

/** 读一道题的作答；什么都没写返回 null。 */
function readInput(q) {
  const no = q.no;
  const kind = q.answer.kind;
  if (kind === 'choice') return view.choices[no] ?? null;
  const val = (part) => app.querySelector(`input.ans[data-no='${no}']${part ? `[data-part='${part}']` : ''}`).value.trim();
  if (kind === 'pair') {
    const col = val('col');
    const row = val('row');
    // 只写了一个数不算空着，交给判分去提示看不懂
    return col === '' && row === '' ? null : { col, row };
  }
  const v = val();
  return v === '' ? null : v;
}

function showHint(card, msg) {
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = msg;
  card.append(hint);
}

function nextPage() {
  const { qs, title } = view.pages[view.p];
  // shortcut: 一页的用时平均分给这页每道题，要按题计时再改成记每题的输入时间
  const ms = (performance.now() - view.shownAt) / qs.length;
  const out = [];
  let bad = false;
  for (const q of qs) {
    const card = app.querySelector(`.card.q[data-no='${q.no}']`);
    card.querySelector('.hint')?.remove();
    const input = readInput(q);
    if (input === null) {
      out.push([q, null]);
      continue;
    }
    const unsure = card.querySelector('.unsure-box').checked;
    // 先判一次，只为挡住看不懂的写法；对错留到交卷后再显示
    if (gradeQuestion(q, input, { unsure, ms }).status === 'invalid') {
      showHint(card, '这个答案看不懂，请重新写一下。');
      bad = true;
      continue;
    }
    out.push([q, { input, unsure, ms }]);
  }
  if (bad) return;
  const blank = out.filter(([, r]) => r === null).length;
  if (blank && !confirm(`这页有 ${blank} 道没写，算跳过吗？`)) return;
  if (view.mode === 'practice') return practicePage(out, title);
  // 题号 no 从 1 开始，和卷子里的顺序一致，gradePaper 按数组下标取作答
  for (const [q, r] of out) view.responses[q.no - 1] = r;
  view.p++;
  if (view.p >= view.pages.length) return finishPaper();
  renderPage();
}

function wrongCard(q, g) {
  const cause = resultCauseLabel(g);
  return `<div class='card bad'><span class='q-no'>${q.no}</span><span class='verdict'>错了</span>
    <div class='q-text'>${esc(q.prompt)}</div>
    <div>你的答案：${esc(inputText(q, g))} 正确答案：${esc(expectedText(q))}</div>
    ${cause ? `<div class='hint'>错因：${esc(cause)}</div>` : ''}
    ${q.explain ? `<div class='explain'>${esc(q.explain)}</div>` : ''}</div>`;
}

/** 练习：这页当场判分；有错就插一页订正（错题讲解 + 换了数字的重做题）。重做题和回测题错了不再重做。 */
function practicePage(out, title) {
  const wrong = [];
  for (const [q, r] of out) {
    if (!r) continue;
    const g = withContext(gradeQuestion(q, r.input, { unsure: r.unsure, ms: r.ms }), q);
    view.results.push(g);
    if (!g.correct) wrong.push([q, g]);
  }
  if (wrong.length) {
    const note = wrong.map(([q, g]) => wrongCard(q, g)).join('');
    const redos = title === RETEST ? [] : wrong.filter(([q]) => !q.redo).map(([q]) => redoOf(q, view.rng)).filter(Boolean);
    const fix = redos.length ? toPages(redos, '订正：看懂了，换个数字再做一次', note) : [{ title: '订正：看一看错在哪', qs: [], note }];
    view.pages.splice(view.p + 1, 0, ...fix);
  }
  view.p++;
  if (view.p >= view.pages.length && !view.retestAdded) {
    view.retestAdded = true;
    const retest = buildRetest(view.results.filter((r) => !r.correct), view.rng);
    view.pages.push(...toPages(retest, RETEST, "<p class='hint'>今天错过的题，换了数字再做一次。</p>"));
  }
  if (view.p >= view.pages.length) return finishPractice();
  renderPage();
}

async function finishPractice() {
  const { paper, results, sessionId, startedAt } = view;
  const endedAt = new Date();
  let out = null;
  let saveError = null;
  try {
    const paperId = newId('p');
    await store.put('papers', { id: paperId, ...paper });
    await store.put('sessions', {
      id: sessionId, paperId, kind: 'practice',
      startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(),
      total: results.length, correct: results.filter((r) => r.correct).length,
    });
    await store.putMany('attempts', results.map((r) => ({ id: newId('a'), sessionId, at: endedAt.toISOString(), ...r })));
    out = await commitSession(store, { results, sessionId, at: endedAt });
    out.totalStars = (await store.getMeta('stars', 0)) + out.stars + STARS.session;
    await store.setMeta('stars', out.totalStars);
    await store.setMeta('lastPaperKeys', paperKeys(paper));
  } catch (e) {
    saveError = e; // 保存失败也显示结算，家长能拍照
  }
  view = { name: 'result' };
  renderSettle(results, out, saveError);
}

const kpName = (id) => kpInfo(id)?.name ?? id;
const EVENT_TEXT = {
  graduated: (e) => `一道错题毕业了：${kpName(e.kp)}`,
  mastered: (e) => `掌握了：${kpName(e.kp)}`,
  'cause-cleared': (e) => `这类错误清零了：${causeLabel(e.cause)}`,
  'needs-parent': (e) => `${kpName(e.kp)} 同类错误连着错了 3 次，请家长讲一讲`,
};

function renderSettle(results, out, saveError) {
  const correct = results.filter((r) => r.correct).length;
  const events = (out?.events ?? []).map((e) => EVENT_TEXT[e.type]?.(e)).filter(Boolean);
  const stars = out ? out.stars + STARS.session : 0;
  app.innerHTML = `
    <h1>练习完成</h1>
    ${saveError ? notice(`记录没保存成功：${saveError.message}。请先把这页拍照留底。`) : ''}
    <div class='card'>
      <div class='score'>${correct} / ${results.length}</div>
      <p>一共做了 ${results.length} 道（含复练、重做和回测），对了 ${correct} 道。</p>
      ${out ? `<p>这次得到 ${stars} 颗星星，累计 ${out.totalStars} 颗。</p>` : ''}
      ${events.map((t) => `<div class='hint'>${esc(t)}</div>`).join('')}
    </div>
    <div class='card'>
      <p>记得导出备份，防止 iPad 上的记录丢失。</p>
      <div class='btns'><button data-act='export'>导出备份</button><button class='ghost' data-act='home'>回首页</button></div>
    </div>`;
  window.scrollTo(0, 0);
}

// ---------- 交卷、保存、结果 ----------

async function finishPaper() {
  const { paper, responses, startedAt } = view;
  const graded = gradePaper(paper, responses);
  const endedAt = new Date();
  const paperId = newId('p');
  const sessionId = newId('s');
  let saveError = null;
  try {
    await store.put('papers', { id: paperId, ...paper });
    await store.put('sessions', {
      id: sessionId, paperId, kind: paper.kind,
      startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(),
      total: graded.total, answered: graded.answered, correct: graded.correct, responses,
    });
    await store.putMany('attempts', graded.results.map((r) => ({ id: newId('a'), sessionId, at: endedAt.toISOString(), ...r })));
    await commitSession(store, { results: graded.results, sessionId, at: endedAt });
    await store.setMeta('lastPaperKeys', paperKeys(paper));
  } catch (e) {
    saveError = e; // 保存失败也要把结果显示出来，家长至少能看到、能拍照
  }
  view = { name: 'result' };
  renderResult(paper, graded, saveError);
}

function expectedText(q) {
  const a = q.answer;
  return a.kind === 'pair' ? pairText(a.col, a.row) : a.value;
}

function inputText(q, r) {
  if (q.answer.kind !== 'pair') return r.input;
  const [c, w] = String(r.input).split(',');
  return pairText(c, w);
}

function renderResult(paper, graded, saveError) {
  const byNo = new Map(graded.results.map((r) => [r.no, r]));
  const cards = paper.questions.map((q) => {
    const r = byNo.get(q.no);
    if (!r) {
      return `<div class='card mid'><span class='q-no'>${q.no}</span><span class='verdict'>没做</span>
        <div class='q-text'>${esc(q.prompt)}</div><div>正确答案：${esc(expectedText(q))}</div>
        ${q.explain ? `<div class='explain'>${esc(q.explain)}</div>` : ''}</div>`;
    }
    const cls = !r.correct ? 'bad' : r.unsure ? 'mid' : 'ok';
    const verdict = !r.correct ? '错了' : r.unsure ? '对了（但不确定）' : '对了';
    const cause = resultCauseLabel(r);
    return `<div class='card ${cls}'><span class='q-no'>${q.no}</span><span class='verdict'>${verdict}</span>
      <div class='q-text'>${esc(q.prompt)}</div>
      <div>你的答案：${esc(inputText(q, r))}${r.correct ? '' : `　正确答案：${esc(expectedText(q))}`}</div>
      ${cause ? `<div class='hint'>错因：${esc(cause)}</div>` : ''}
      ${!r.correct && q.explain ? `<div class='explain'>${esc(q.explain)}</div>` : ''}</div>`;
  }).join('');

  const kpRows = Object.values(graded.byKp).map((k) =>
    `<tr><td>${esc(k.name)}</td><td>${k.correct} / ${k.answered}</td><td>${esc(KP_VERDICT[k.verdict])}</td></tr>`).join('');

  app.innerHTML = `
    <h1>诊断结果</h1>
    ${saveError ? notice(`记录没保存成功：${saveError.message}。请先把这页拍照留底。`) : ''}
    <div class='card'>
      <div class='score'>${graded.correct} / ${graded.answered}</div>
      <p>共 ${graded.total} 题，做了 ${graded.answered} 题，跳过 ${graded.skipped.length} 题。
      ${graded.wrongbook.length} 道题进了错题本（错的和“不确定”的）。</p>
    </div>
    <div class='card'><h2>按知识点</h2>
      <table><tr><th>知识点</th><th>对 / 做</th><th>结论</th></tr>${kpRows}</table></div>
    <h2>每道题</h2>
    ${cards}
    <div class='btns'><button data-act='home'>回首页</button></div>`;
  window.scrollTo(0, 0);
}

// ---------- 备份 ----------

async function exportBackup() {
  const data = await store.exportBackup();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = backupFileName();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  // shortcut: 点了就算备份过，没法知道用户是不是真的存下了文件
  await store.markBackedUp();
  await showParent('备份文件已导出。iPad 上请选“存储到文件”，存到“我的 iPad”或 iCloud 云盘。');
}

async function importBackup(file) {
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    return showHome('这个文件不是备份文件。');
  }
  if (!confirm('恢复后，本机现在的记录会全部换成备份里的内容。确定吗？')) return showHome();
  try {
    await store.importBackup(backup);
    await showHome('恢复好了。');
  } catch (e) {
    await showHome(`恢复失败，本机数据没有变：${e.message}`);
  }
}

// ---------- 事件 ----------

const ACTIONS = {
  home: () => showHome(),
  preview: showPreview,
  start: startPaper,
  practice: startPractice,
  wb: showWrongbook,
  parent: () => showParent(),
  resolve: (el) => resolveKp(el.dataset.kp),
  card: (el) => showCard(el.dataset.kp),
  back: (el) => (BACK[el.dataset.from] ?? BACK.home)(),
  key: (el) => {
    const input = view.active;
    if (!input || !app.contains(input)) return;
    if (el.dataset.key === 'enter') return focusNext(input);
    input.value = pressKey(input.value, el.dataset.key);
    input.focus();
  },
  next: nextPage,
  quit: () => { if (confirm('退出后这张卷不保存，确定吗？')) showHome(); },
  choose: (el) => {
    view.choices[el.dataset.no] = el.dataset.v;
    el.parentElement.querySelectorAll('.choice').forEach((b) => b.classList.toggle('on', b === el));
  },
  export: exportBackup,
  import: () => app.querySelector('#importFile').click(),
};

async function run(fn, ...args) {
  try {
    await fn(...args);
  } catch (e) {
    console.error(e);
    app.insertAdjacentHTML('afterbegin', notice(`出错了：${e.message}`));
  }
}

app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el && ACTIONS[el.dataset.act]) run(ACTIONS[el.dataset.act], el);
});

app.addEventListener('change', (ev) => {
  if (ev.target.id === 'importFile' && ev.target.files[0]) run(importBackup, ev.target.files[0]);
});

/** 跳到下一个答案框，已经是最后一个就翻页。回车和键盘上的“下一格”共用。 */
function focusNext(el) {
  const inputs = [...app.querySelectorAll('input.ans')];
  const next = inputs[inputs.indexOf(el) + 1];
  if (next) next.focus();
  else run(nextPage);
}

app.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && view.name === 'paper' && ev.target.matches('input.ans')) focusNext(ev.target);
});

// 记住最后选中的答案框，键盘按键写进这里
app.addEventListener('focusin', (ev) => {
  if (ev.target.matches('input.ans')) view.active = ev.target;
});

// 电脑浏览器点按钮会抢走焦点，点键盘时不让答案框失去焦点
app.addEventListener('mousedown', (ev) => {
  if (ev.target.closest('.keypad')) ev.preventDefault();
});

// ---------- 启动 ----------

async function init() {
  try {
    store = createStore(await openIndexedDB());
  } catch (e) {
    app.innerHTML = notice(`打不开本机存储：${e.message}。请用 Safari 正常模式打开，不要用无痕浏览。`);
    return;
  }
  persist = await requestPersistence();
  await showHome();
}

init();
