/**
 * 大号数字键盘（设计文档第 9 节）：数字、小数点、退格、清空，写进当前选中的答案框。
 * 答案框设 inputmode='none'，iPad 不弹系统键盘；电脑上的实体键盘照样能打字。
 * 字母键和 + − × ÷ ( ) ² 键等第七单元字母式子题的模板做好再加。
 */

const KEYS = [
  { k: '7' }, { k: '8' }, { k: '9' }, { k: 'back', label: '⌫', cls: 'fn', aria: '退格' },
  { k: '4' }, { k: '5' }, { k: '6' }, { k: 'clear', label: '清空', cls: 'fn' },
  { k: '1' }, { k: '2' }, { k: '3' }, { k: '.', aria: '小数点' },
  { k: '0', cls: 'zero' }, { k: 'enter', label: '下一格', cls: 'go' },
];

export function keypadHtml() {
  return `<div class='keypad' role='group' aria-label='数字键盘'>${KEYS.map(({ k, label = k, cls = '', aria = label }) =>
    `<button type='button' class='key ${cls}' data-act='key' data-key='${k}' aria-label='${aria}'>${label}</button>`).join('')}</div>`;
}

/** 按一个键后答案框里的内容。 */
export function pressKey(value, key) {
  if (key === 'back') return value.slice(0, -1);
  if (key === 'clear') return '';
  if (key === '.') return value.includes('.') ? value : `${value || '0'}.`;
  if (/^\d$/.test(key)) return value + key;
  return value;
}
