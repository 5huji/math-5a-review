/**
 * 把卷子的题分页：应用题一页一道，其他短题连着放，一页最多 PER_PAGE 道，顺序不变。
 */

// 按 iPad Air 4 竖屏、弹出键盘后还能看全 6 道短题来定
export const PER_PAGE = 6;

export function paginate(questions, perPage = PER_PAGE) {
  const pages = [];
  let cur = [];
  for (const q of questions) {
    if (q.type === 'app') {
      if (cur.length) pages.push(cur);
      pages.push([q]);
      cur = [];
      continue;
    }
    cur.push(q);
    if (cur.length === perPage) {
      pages.push(cur);
      cur = [];
    }
  }
  if (cur.length) pages.push(cur);
  return pages;
}
