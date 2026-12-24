/* 假的 Blob 仓库：测试和本地预览用，方法和 @edgeone/pages-blob 一样（只做了收集箱用到的几个）。
   给了 dir 就存成文件，关掉预览再开还在；不给就只在内存里。 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function fakeBlob(dir) {
  const file = dir && join(dir, 'blob.json');
  const m = new Map(file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).map(([k, v]) => [k, Buffer.from(v, 'base64')]) : []);
  const keep = () => { if (!file) return; mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify([...m].map(([k, v]) => [k, v.toString('base64')]))); };
  const S = {
    m, fail: null,   // fail(做什么, 键)：返回 true 就假装存储坏了
    ops: [],
    async set(k, v) { S.hit('set', k); m.set(k, Buffer.from(typeof v === 'string' ? v : new Uint8Array(v))); keep(); },
    async setJSON(k, v) { await S.set(k, JSON.stringify(v)); },
    async get(k, o = {}) {
      S.hit('get', k); const b = m.get(k); if (!b) return null;
      return o.type === 'json' ? JSON.parse(b.toString()) : o.type === 'arrayBuffer' ? new Uint8Array(b).buffer : b.toString();
    },
    async delete(k) { S.hit('delete', k); m.delete(k); keep(); },
    async list(o = {}) { S.hit('list', o.prefix || ''); return { blobs: [...m.keys()].filter(k => k.startsWith(o.prefix || '')).sort().map(key => ({ key, etag: '' })), directories: [] }; },
    hit(op, k) { S.ops.push(op + ' ' + k); if (S.fail && S.fail(op, k)) throw new Error('存储坏了 /secret/path'); },
    keys: p => [...m.keys()].filter(k => k.startsWith(p || '')).sort()
  };
  return S;
}
