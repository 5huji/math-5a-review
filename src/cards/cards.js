// 知识点卡片：运行时读取 docs/cards/unitN.md，按 "## 编号 名称" 和 "### 小标题" 拆开。
// 内容只维护在 md 里，改了 md 刷新页面就能看到。

/** 已经写好卡片的单元。写好一个单元就加进来。 */
export const CARD_UNITS = [1];

/** 编号统一成大写字母+数字再比，U1-01、U1–01、u1_01 都算同一个。 */
const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inline = (s) => escHtml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/** 只认三种写法："- " 列表、"1. " 编号列表、普通段落；"---" 分隔线忽略。 */
function renderBody(text) {
  const out = [];
  let list = null;
  const close = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const m = line.match(/^(-|\d+\.)\s+(.*)$/);
    if (m) {
      const tag = m[1] === '-' ? 'ul' : 'ol';
      if (list?.tag !== tag) { close(); list = { tag, items: [] }; }
      list.items.push(inline(m[2]));
      continue;
    }
    close();
    if (line && line !== '---') out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join('');
}

/** md 文本 → { 规范化编号: { id, name, sections: [{ title, html }] } } */
export function parseCards(md) {
  const cards = {};
  for (const chunk of md.split(/^## /m).slice(1)) {
    const [head, ...parts] = chunk.split(/^### /m);
    const [id, ...name] = head.split('\n')[0].trim().split(/\s+/);
    cards[norm(id)] = {
      id,
      name: name.join(' '),
      sections: parts.map((p) => {
        const nl = p.indexOf('\n');
        return nl < 0 ? { title: p.trim(), html: '' } : { title: p.slice(0, nl).trim(), html: renderBody(p.slice(nl + 1)) };
      }),
    };
  }
  return cards;
}

const loaded = new Map();
function loadUnit(u) {
  if (!loaded.has(u)) {
    const p = fetch(`./docs/cards/unit${u}.md`, { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`读不到 docs/cards/unit${u}.md（${r.status}）`);
        return r.text();
      })
      .then(parseCards)
      .catch((e) => { loaded.delete(u); throw e; });
    loaded.set(u, p);
  }
  return loaded.get(u);
}

/** 找一个知识点的卡片；这个单元还没写卡片就返回 null。 */
export async function getCard(kp, unit) {
  if (!CARD_UNITS.includes(unit)) return null;
  const cards = await loadUnit(unit);
  return cards[norm(kp)] ?? null;
}
