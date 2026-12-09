/**
 * 本机存储（设计文档第 11 节）
 *
 * 两种实现，接口完全一样（都是 async）：
 *   createMemoryBackend()   内存版，给 Node 测试和逻辑模块用
 *   openIndexedDB()         iPad Safari 上用的 IndexedDB 版
 * 再用 createStore(backend) 包一层，加上设置项和备份。
 *
 * 表（主键）：
 *   papers    卷子（id）
 *   sessions  每次练习（id），按 paperId 查
 *   attempts  每题作答（id），按 sessionId、kp 查
 *   wrongbook 错题本条目（id），按 kp、status 查
 *   kpState   知识点掌握度（kp）
 *   meta      设置项（key），如上次备份时间
 *
 * 记录必须是普通对象（字符串、数字、布尔、数组、对象），不要存 Dec，存它的字符串。
 * 读出来的都是副本，改了不影响已存的数据。
 */

export const DB_NAME = 'math-5a-review';
export const APP_ID = 'math-5a-review';
export const SCHEMA_VERSION = 1;

export const SCHEMA = Object.freeze({
  papers: Object.freeze({ keyPath: 'id', indexes: Object.freeze({}) }),
  sessions: Object.freeze({ keyPath: 'id', indexes: Object.freeze({ paperId: 'paperId' }) }),
  attempts: Object.freeze({ keyPath: 'id', indexes: Object.freeze({ sessionId: 'sessionId', kp: 'kp' }) }),
  wrongbook: Object.freeze({ keyPath: 'id', indexes: Object.freeze({ kp: 'kp', status: 'status' }) }),
  kpState: Object.freeze({ keyPath: 'kp', indexes: Object.freeze({}) }),
  meta: Object.freeze({ keyPath: 'key', indexes: Object.freeze({}) }),
});

export const STORE_NAMES = Object.freeze(Object.keys(SCHEMA));

// ---------- 检查 ----------

function assertStore(name) {
  if (!Object.hasOwn(SCHEMA, name)) throw new RangeError(`没有这个表：${name}`);
}

function assertIndex(name, index) {
  assertStore(name);
  if (!Object.hasOwn(SCHEMA[name].indexes, index)) throw new RangeError(`表 ${name} 没有索引 ${index}`);
}

function isKey(k) {
  return (typeof k === 'string' && k !== '') || (typeof k === 'number' && Number.isFinite(k));
}

/** 取记录的主键；缺主键或不是普通对象时报错。 */
export function keyOf(name, value) {
  assertStore(name);
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`表 ${name} 的记录必须是对象`);
  }
  const kp = SCHEMA[name].keyPath;
  const k = value[kp];
  if (!isKey(k)) throw new TypeError(`表 ${name} 的记录缺少主键 ${kp}`);
  return k;
}

/** 和 IndexedDB 一样的主键顺序：数字在前，字符串在后。 */
function cmpKey(a, b) {
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

const clone = (v) => structuredClone(v);

// ---------- 内存版 ----------

export function createMemoryBackend() {
  const data = Object.fromEntries(STORE_NAMES.map((n) => [n, new Map()]));

  function all(name) {
    assertStore(name);
    return [...data[name].entries()].sort(([a], [b]) => cmpKey(a, b)).map(([, v]) => clone(v));
  }

  return Object.freeze({
    kind: 'memory',
    async get(name, key) {
      assertStore(name);
      const v = data[name].get(key);
      return v === undefined ? undefined : clone(v);
    },
    async getAll(name) {
      return all(name);
    },
    async getAllBy(name, index, value) {
      assertIndex(name, index);
      const field = SCHEMA[name].indexes[index];
      return all(name).filter((v) => v[field] === value);
    },
    async put(name, value) {
      const k = keyOf(name, value);
      data[name].set(k, clone(value));
      return k;
    },
    /** 先检查全部记录，有一条不合格就一条都不写。 */
    async putMany(name, values) {
      assertStore(name);
      const staged = values.map((v) => [keyOf(name, v), clone(v)]);
      for (const [k, v] of staged) data[name].set(k, v);
      return staged.length;
    },
    async delete(name, key) {
      assertStore(name);
      data[name].delete(key);
    },
    async clear(name) {
      assertStore(name);
      data[name].clear();
    },
    /** 用 dump（{ 表名: [记录] }）整体替换全部数据；先检查，再替换。 */
    async replaceAll(dump) {
      const staged = {};
      for (const n of STORE_NAMES) staged[n] = new Map((dump[n] ?? []).map((v) => [keyOf(n, v), clone(v)]));
      for (const n of STORE_NAMES) data[n] = staged[n];
    },
    async close() {},
  });
}

// ---------- IndexedDB 版 ----------

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('存储操作被中止'));
  });
}

export async function openIndexedDB({ name = DB_NAME, idb = globalThis.indexedDB } = {}) {
  if (!idb) throw new Error('这个浏览器不支持 IndexedDB，无法在本机保存数据');
  const open = idb.open(name, SCHEMA_VERSION);
  open.onupgradeneeded = () => {
    const db = open.result;
    for (const [n, s] of Object.entries(SCHEMA)) {
      const os = db.objectStoreNames.contains(n)
        ? open.transaction.objectStore(n)
        : db.createObjectStore(n, { keyPath: s.keyPath });
      for (const [idx, field] of Object.entries(s.indexes)) {
        if (!os.indexNames.contains(idx)) os.createIndex(idx, field);
      }
    }
  };
  const db = await req(open);
  // 另一个标签页要升级数据库时，先让出来
  db.onversionchange = () => db.close();

  async function read(n, fn) {
    const tx = db.transaction(n, 'readonly');
    const r = fn(tx.objectStore(n));
    await done(tx);
    return r.result;
  }

  async function write(names, fn) {
    const tx = db.transaction(names, 'readwrite');
    fn(tx);
    await done(tx);
  }

  return Object.freeze({
    kind: 'indexeddb',
    async get(n, key) {
      assertStore(n);
      return read(n, (os) => os.get(key));
    },
    async getAll(n) {
      assertStore(n);
      return read(n, (os) => os.getAll());
    },
    async getAllBy(n, index, value) {
      assertIndex(n, index);
      return read(n, (os) => os.index(index).getAll(value));
    },
    async put(n, value) {
      const k = keyOf(n, value);
      await write(n, (tx) => tx.objectStore(n).put(value));
      return k;
    },
    async putMany(n, values) {
      assertStore(n);
      values.forEach((v) => keyOf(n, v));
      await write(n, (tx) => {
        const os = tx.objectStore(n);
        for (const v of values) os.put(v);
      });
      return values.length;
    },
    async delete(n, key) {
      assertStore(n);
      await write(n, (tx) => tx.objectStore(n).delete(key));
    },
    async clear(n) {
      assertStore(n);
      await write(n, (tx) => tx.objectStore(n).clear());
    },
    async replaceAll(dump) {
      for (const n of STORE_NAMES) (dump[n] ?? []).forEach((v) => keyOf(n, v));
      // 一个事务：中途出错整体回滚，原来的数据不动
      await write([...STORE_NAMES], (tx) => {
        for (const n of STORE_NAMES) {
          const os = tx.objectStore(n);
          os.clear();
          for (const v of dump[n] ?? []) os.put(v);
        }
      });
    },
    async close() {
      db.close();
    },
  });
}

// ---------- 备份 ----------

/**
 * 检查备份，返回 { 表名: [记录] }。可以传对象或 JSON 文字。
 * 不是本工具的备份、版本比当前新、缺表、多了不认识的表、记录缺主键，都报错。
 */
export function validateBackup(backup) {
  let b = backup;
  if (typeof b === 'string') {
    try {
      b = JSON.parse(b);
    } catch {
      throw new TypeError('备份文件不是有效的 JSON');
    }
  }
  if (b == null || typeof b !== 'object') throw new TypeError('备份内容不对');
  if (b.app !== APP_ID) throw new TypeError('这不是本工具的备份文件');
  if (!Number.isInteger(b.schema) || b.schema < 1) throw new TypeError('备份缺少版本号');
  if (b.schema > SCHEMA_VERSION) throw new RangeError(`备份来自更新的版本（${b.schema}），请先更新本工具`);
  const d = b.data;
  if (d == null || typeof d !== 'object' || Array.isArray(d)) throw new TypeError('备份缺少数据');
  for (const n of Object.keys(d)) {
    if (!STORE_NAMES.includes(n)) throw new RangeError(`备份里有不认识的表：${n}`);
  }
  const out = {};
  for (const n of STORE_NAMES) {
    if (!Array.isArray(d[n])) throw new TypeError(`备份缺少表 ${n}`);
    const keys = new Set();
    for (const v of d[n]) {
      const k = keyOf(n, v);
      if (keys.has(k)) throw new RangeError(`备份的表 ${n} 里主键重复：${k}`);
      keys.add(k);
    }
    out[n] = d[n];
  }
  return out;
}

function countsOf(data) {
  return Object.fromEntries(STORE_NAMES.map((n) => [n, data[n].length]));
}

/** 备份文件名：math-5a-review-backup-2026-12-12.json（按 UTC 日期）。 */
export function backupFileName(now = new Date()) {
  return `${APP_ID}-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
}

// ---------- 包装 ----------

export function createStore(backend) {
  const pass = (m) => (...args) => backend[m](...args);
  return Object.freeze({
    backend,
    get: pass('get'),
    getAll: pass('getAll'),
    getAllBy: pass('getAllBy'),
    put: pass('put'),
    putMany: pass('putMany'),
    delete: pass('delete'),
    clear: pass('clear'),
    close: pass('close'),

    async getMeta(key, fallback = undefined) {
      const r = await backend.get('meta', key);
      return r === undefined ? fallback : r.value;
    },
    async setMeta(key, value) {
      await backend.put('meta', { key, value });
    },

    /** 导出全部数据，返回可以直接 JSON.stringify 的对象。 */
    async exportBackup(now = new Date()) {
      const data = {};
      for (const n of STORE_NAMES) data[n] = await backend.getAll(n);
      return {
        app: APP_ID,
        schema: SCHEMA_VERSION,
        exportedAt: new Date(now).toISOString(),
        counts: countsOf(data),
        data,
      };
    },

    /** 用备份整体替换本机数据；检查不过就报错，原来的数据不动。返回各表条数。 */
    async importBackup(backup) {
      const data = validateBackup(backup);
      await backend.replaceAll(data);
      return countsOf(data);
    },

    async markBackedUp(now = new Date()) {
      await this.setMeta('lastBackupAt', new Date(now).toISOString());
    },

    /** 距上次导出备份多少天；从没备份过返回 null。 */
    async daysSinceBackup(now = new Date()) {
      const last = await this.getMeta('lastBackupAt', null);
      if (!last) return null;
      return Math.floor((new Date(now) - new Date(last)) / 86400000);
    },
  });
}

// ---------- 其他 ----------

/**
 * 请浏览器长期保存本机数据，不要自动清理。
 * 返回 'granted' 已批准 / 'denied' 没批准 / 'unsupported' 不支持。没批准也能用，只是要按时备份。
 */
export async function requestPersistence(nav = globalThis.navigator) {
  try {
    if (!nav?.storage?.persist) return 'unsupported';
    if (nav.storage.persisted && (await nav.storage.persisted())) return 'granted';
    return (await nav.storage.persist()) ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/** 生成记录编号：前缀-随机串，如 s-3f2a…。 */
export function newId(prefix) {
  const c = globalThis.crypto;
  if (c?.randomUUID) return `${prefix}-${c.randomUUID()}`;
  const buf = new Uint8Array(16);
  c.getRandomValues(buf);
  return `${prefix}-${[...buf].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}
