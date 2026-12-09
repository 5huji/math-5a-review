/**
 * 模板总表与知识点清单
 *
 * KNOWLEDGE_POINTS 和设计文档第 4 节一致：编号、单元、名称、诊断权重（high 高 / mid 中 / low 低）。
 * 目前有第一到第四单元；第五到第七单元的知识点和模板一起加。
 * 加载时检查：模板编号不能重复，模板的知识点必须在清单里。
 */

import { TEMPLATES_U1 } from './u1.js';
import { TEMPLATES_U2 } from './u2.js';
import { TEMPLATES_U3 } from './u3.js';
import { TEMPLATES_U4 } from './u4.js';

export const WEIGHTS = Object.freeze(['high', 'mid', 'low']);
export const WEIGHT_LABEL = Object.freeze({ high: '高', mid: '中', low: '低' });

function kp(id, name, weight) {
  if (!/^U[1-8]-\d{2}$/.test(id)) throw new RangeError(`知识点编号不对：${id}`);
  if (!WEIGHTS.includes(weight)) throw new RangeError(`知识点 ${id} 的权重不对：${weight}`);
  return Object.freeze({ id, unit: Number(id[1]), name, weight });
}

export const KNOWLEDGE_POINTS = Object.freeze([
  kp('U1-01', '小数的意义与计数单位', 'mid'),
  kp('U1-02', '数位顺序、读写小数', 'low'),
  kp('U1-03', '小数的性质', 'mid'),
  kp('U1-04', '比较大小、排序', 'mid'),
  kp('U1-05', '小数点移动引起大小变化', 'high'),
  kp('U1-06', '名数改写', 'high'),
  kp('U1-07', '用万、亿作单位与近似数', 'high'),
  kp('U2-01', '用数对确定位置', 'high'),
  kp('U2-02', '平移', 'high'),
  kp('U2-03', '旋转', 'mid'),
  kp('U2-04', '轴对称', 'mid'),
  kp('U2-05', '描述图形变换', 'low'),
  kp('U3-01', '小数加减竖式', 'high'),
  kp('U3-02', '运算律与减法的性质', 'high'),
  kp('U3-03', '估算钱够不够', 'mid'),
  kp('U3-04', '看错数位', 'mid'),
  kp('U3-05', '多步加减应用题', 'high'),
  kp('U4-01', '三边关系', 'high'),
  kp('U4-02', '用内角和求未知角', 'high'),
  kp('U4-03', '内角和的判断与拓展', 'mid'),
]);

export const KP_BY_ID = Object.freeze(Object.fromEntries(KNOWLEDGE_POINTS.map((k) => [k.id, k])));

export const TEMPLATES = Object.freeze([...TEMPLATES_U1, ...TEMPLATES_U2, ...TEMPLATES_U3, ...TEMPLATES_U4]);

const byId = {};
const byKp = {};
for (const t of TEMPLATES) {
  if (byId[t.id]) throw new Error(`模板编号重复：${t.id}`);
  if (!KP_BY_ID[t.kp]) throw new Error(`模板 ${t.id} 的知识点 ${t.kp} 不在清单里`);
  byId[t.id] = t;
  (byKp[t.kp] ??= []).push(t);
}

export const TEMPLATES_BY_ID = Object.freeze(byId);
export const TEMPLATES_BY_KP = Object.freeze(
  Object.fromEntries(Object.entries(byKp).map(([k, list]) => [k, Object.freeze(list)])),
);

export function kpInfo(id) {
  return KP_BY_ID[id] ?? null;
}
