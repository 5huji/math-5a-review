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
    `<div><span>${esc(k.name)}</span><span class='${LEVEL_TAG[lv[i]]}'>${esc(LEVEL_LABEL[lv[i]])}</span></div>`).join('');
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

