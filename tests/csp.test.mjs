import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as stamp from '../tools/stamp.mjs';

test('CSP 只允许本站和每一段实际内联脚本，保留样式', () => {
  const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const config = JSON.parse(read('edgeone.json'));
  const csp = config.headers.find(h => h.source === '/*').headers.find(h => h.key === 'Content-Security-Policy').value;
  const hashes = stamp.PAGES.flatMap(p => [...read(p).matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => "'sha256-" + createHash('sha256').update(m[1]).digest('base64') + "'"));
  assert.equal(csp.match(/script-src [^;]+/)[0], "script-src 'self' " + [...new Set(hashes)].join(' '));
  assert.match(csp, /style-src 'self' 'unsafe-inline'/);
  assert.ok(csp.length <= 1000);
});

test('stamp 支持多段、换行、外部脚本，超过 1000 字符报错', () => {
  const config = () => ({headers:[{source:'/*',headers:[{key:'Content-Security-Policy',value:"script-src 'self'"}]}]});
  const html = '<script src="a.js"></script><script>\r\n1 </script><script>2</script>';
  const calc = s => stamp.withCsp(config(), [s]).headers[0].headers[0].value;
  assert.equal(calc(html), calc(html.replace('\r', '')));
  assert.equal(calc(html).match(/sha256-/g).length, 2);
  assert.throws(() => calc(Array.from({length:20}, (_, i) => '<script>' + i + '</script>').join('')), /1000/);
});
