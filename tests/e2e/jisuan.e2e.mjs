// 用仓库现有的 WebKit 跑计算练习。单独跑：node --test tests/e2e/jisuan.e2e.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, serve } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

const old = {
  'danci-xiaoben-v1': '{"stars":8}', 'juzi-v1': '{"stars":4}',
  'shuxue-v1': '{"stars":17}', 'yuwen-tingxie-v1': '{"stars":5}'
};
const portrait = { width: 768, height: 1024 }, landscape = { width: 1024, height: 768 };
const url = day => site.url + 'jisuan.html?today=2026-12-' + day;
const state = p => p.evaluate(() => JSON.parse(localStorage.getItem('jisuan-v1')));

async function open(t, viewport = portrait, day = 17) {
  const p = await browser.newPage({ viewport, locale: 'zh-CN', isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  p.setDefaultTimeout(5000);
  p.on('pageerror', e => errors.push(String(e)));
  t.after(async () => { await p.context().close(); assert.deepEqual(errors, []); });
  await p.addInitScript(keys => {
    // 测试时静音。只在第一次打开时预存旧进度，刷新时不能把被覆盖的数据写回来。
    window.AudioContext = window.webkitAudioContext = undefined;
    if (!sessionStorage.seeded) {
      Object.assign(localStorage, keys);
      sessionStorage.seeded = '1';
    }
  }, old);
  await p.goto(url(day));
  await p.waitForSelector('[data-a="start"]');
  return p;
}

// 独立验算每个格子。乘法用完整积取位，除法用被除数的各段前缀求余。
function columns(q) {
  const { a, b } = q, rows = [];
  const add = (role, value) => rows.push([role, String(value)]);
  if (q.kind === 'mul') {
    for (const place of [1, 10, 100]) {
      const product = Math.floor(a * b / place);
      add('digit', place === 100 ? product : product % 10);
      const carry = Math.floor((a % (place * 10)) * b / (place * 10));
      if (carry && place !== 100) add('carry', carry);
    }
  } else {
    const high = a >= b * 100 ? 100 : 10;
    add('place', high === 100 ? '百位' : '十位');
    for (let place = high; place >= 1; place /= 10) {
      const prefix = Math.floor(a / place);
      if (place !== high) add('bring', prefix % 10);
      const digit = Math.floor(prefix / b) % 10;
      add('quotient', digit);
      if (!digit) continue; // 商 0 只占位，剩下的数直接参与下一步。
      add('product', digit * b);
      add('difference', prefix % b);
    }
  }
  return rows;
}

const operations = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => a / b };
function verify(q, steps) {
  const { kind, a, b, c, op, op2, answer, rem } = q;
  const values = steps.map(s => s[1]);
  assert.ok(Number.isInteger(answer) && answer >= 0);
  if (kind === 'order') {
    const first = q.group || ('+−'.includes(op) && '×÷'.includes(op2) ? 'right' : 'left');
    const mid = first === 'left' ? operations[op](a, b) : operations[op2](b, c);
    assert.ok(Number.isInteger(mid) && mid >= 0);
    assert.equal(answer, first === 'left' ? operations[op2](mid, c) : operations[op](a, mid));
    assert.deepEqual([q.first, q.mid], [first, mid]);
    assert.deepEqual(values, [first, String(mid), String(answer)]);
    return;
  }
  if (kind === 'story') {
    assert.ok(q.unit && !q.text.includes('{'));
    assert.deepEqual(q.text.match(/\d+/g).map(Number).sort(), [a, b].sort(), '题干数字要和列式一致');
    assert.equal(op, q.focus === 'more' ? '×' : '÷');
    assert.equal(op, q.focus === 'more' ? '×' : '÷');
    assert.ok(b <= 9 && b > 0, '应用题只需一位数乘除');
    assert.equal(q.unit, q.focus === 'ratio' ? '倍' : q.type === 'price' && q.focus !== 'count' ? '元' : q.itemUnit);
    assert.equal(answer, operations[op](a, b));
    assert.deepEqual(values, [a + op + b, String(answer), q.unit]);
    return;
  }
  assert.ok(Number.isInteger(b) && b >= 1 && b <= 9);
  assert.ok(kind === 'oral' ? a >= 10 && (a < 100 || a % 100 === 0) : a >= 100 && a <= 999);
  if (op === '÷') {
    assert.equal(answer, Math.floor(a / b));
    assert.equal(rem, a % b);
  } else {
    assert.equal(op, '×');
    assert.equal(answer, a * b);
  }
  if (kind === 'oral') {
    const withRem = q.type === 'twoR' || q.type === 'twoD';
    assert.deepEqual(values, withRem ? [String(answer), String(rem)] : [String(answer)]);
  } else {
    assert.deepEqual(steps, columns(q));
  }
}

test('五周共 1000 组、12000 题，独立验算答案、中间结果、进位和余数，逐格判对判错', { timeout: 60000 }, async t => {
  const p = await open(t), covered = new Set();
  // 分批传回，避免一次把上万道题塞进同一条 WebKit 消息。
  for (let batch = 0; batch < 10; batch++) {
    const sets = await p.evaluate(batch => Array.from({ length: 100 }, (_, i) => {
      const seed = (batch * 100 + i + 1) * 7919;
      return makeSet(seed, i % 5 + 1).map(q => {
        const steps = stepsFor(q).map(({ role, value }, j) => {
          let wrong = String(Number(value) + 1);
          if (role === 'formula') wrong = q.answer + '×1'; // 得数相同，列式与题意无关
          if (role === 'first') wrong = value === 'left' ? 'right' : 'left';
          if (role === 'place') wrong = value === '百位' ? '十位' : '百位';
          if (role === 'unit') wrong = value === '元' ? '倍' : '元';
          if (!checkStep(q, j, value) || checkStep(q, j, wrong) || checkStep(q, j, '')) {
            throw Error('判错格子 ' + JSON.stringify({ seed, q, role, value, wrong }));
          }
          return [role, value];
        });
        if (q.kind === 'story' && q.op === '×' && !checkStep(q, 0, q.b + '×' + q.a)) throw Error('因数交换 ' + q.text);
        return [q, steps];
      });
    }), batch);
    for (const set of sets) {
      const kinds = set.map(([q]) => q.kind);
      assert.deepEqual(['oral', 'mul', 'div', 'order', 'story'].map(k => kinds.filter(x => x === k).length), [6, 1, 1, 2, 2]);
      const unique = new Set();
      for (const [q, steps] of set) {
        verify(q, steps);
        unique.add(q.text || [q.kind, q.a, q.op, q.b, q.op2, q.c, q.group].join());
        if (q.kind === 'oral') covered.add(q.op + (q.a % 100 === 0 ? '百' : q.a % 10 === 0 ? '十' : '两位'));
        if (q.kind === 'oral' && q.rem) covered.add('余数');
        if (q.kind === 'order') covered.add(q.group ? '括号' : q.first);
        if (q.kind === 'story') covered.add(q.type);
        if (q.kind === 'div' && /^\d0\d$/.test(q.answer)) covered.add('商中间0');
        if (q.kind === 'div' && q.answer % 10 === 0) covered.add('商末尾0');
        if (q.kind === 'mul' && steps.length === 5) covered.add('连续进位');
      }
      assert.equal(unique.size, 12, '组内不重复');
    }
  }
  for (const key of ['×十', '×百', '×两位', '÷十', '÷百', '÷两位', '余数', '商中间0', '商末尾0', '连续进位', '括号', 'left', 'right', 'times', 'price']) {
    assert.ok(covered.has(key), '未覆盖 ' + key);
  }
});

test('从首页进入计算练习，五周题单和实际日期相符，第三周两种含 0 的竖式都练到', async t => {
  const p = await open(t);
  await p.goto(site.url);
  await p.locator('a[href="jisuan.html"]').tap();
  await p.waitForSelector('[data-a="start"]');
  const days = await p.evaluate(() => Array.from({length:35}, (_,n) => {
    const date = new Date(Date.UTC(2026,11,17+n)).toISOString().slice(0,10);
    const d = newDay(date);
    return { week:d.week, qs:d.qs.map(q => q.type) };
  }));
  days.forEach((day,i) => {
    assert.equal(day.week, 1+Math.floor(i/7));
    assert.equal(day.qs.length,12);
  });
  const third = days.slice(14,21).flatMap(d => d.qs);
  for (const type of ['inside','end','insideQ','endQ']) assert.ok(third.includes(type),type);
});

test('同日有四项竖式到期，四项都复习，一组仍然只有 12 题', async t => {
  const p = await open(t);
  const due = ['basic', 'carry', 'insideQ', 'endQ'];
  const qs = await p.evaluate(types => {
    const date = '2026-12-31';
    const reviews = Object.fromEntries(types.map(type => [type, { due: date }]));
    reviews.price = { due: '2027-01-01' };
    return makeSet(456, 3, reviews, date);
  }, due);
  assert.equal(qs.length, 12);
  assert.deepEqual(qs.filter(q => q.review).map(q => q.type).sort(), due.sort());
  assert.equal(new Set(qs.map(q => q.type)).size, qs.length, '同一天同一考点不重复');
});

// 除了页面本身，也检查内部被 overflow:hidden 裁切的面板和被遮挡的按键。
// 每次在点击之前检查，避免 Playwright 的自动滚动掩盖问题。
async function fits(p, label) {
  const errors = await p.evaluate(() => {
    const bad = [], root = document.documentElement;
    if (scrollX || scrollY || root.scrollWidth > innerWidth + 1 || root.scrollHeight > innerHeight + 1) {
      bad.push('页面需要滚动，宽高 ' + root.scrollWidth + '×' + root.scrollHeight);
    }
    for (const node of document.querySelectorAll('body *')) {
      const r = node.getBoundingClientRect(), s = getComputedStyle(node);
      if (!r.width || !r.height || s.visibility === 'hidden') continue;
      const name = node.tagName + '.' + node.className + ' ' + node.textContent.trim().slice(0, 15);
      if (s.overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 1) bad.push(name + ' 纵向溢出');
      if (s.overflowX !== 'visible' && node.scrollWidth > node.clientWidth + 1) bad.push(name + ' 横向溢出');
      if (node.matches('button,a') || node.firstChild?.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(name + ' 超出屏幕');
      }
      if (node.matches('button:enabled,a')) {
        if (r.width < 44 || r.height < 44) bad.push(name + ' 触控区域太小');
        if (!node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) bad.push(name + ' 被遮挡');
      }
    }
    return bad;
  });
  assert.deepEqual(errors, [], label + ' ' + errors.join('、'));
}

const tap = (p, action, value) => p.locator('[data-a="' + action + '"]' + (value == null ? '' : '[data-v="' + value + '"]')).tap();
async function enter(p, q, i, value) {
  if ((['order', 'div'].includes(q.kind) && i === 0) || (q.kind === 'story' && i === 2)) return tap(p, 'pick', value);
  for (const char of value) await tap(p, 'key', char);
  await tap(p, 'submit');
}

async function play(p, q, mistakes, resume) {
  await p.locator('[data-view="play"] [data-kind="' + q.kind + '"]').waitFor();
  const steps = await p.evaluate(q => stepsFor(q).map(x => x.value), q);
  for (let i = 0; i < steps.length; i++) {
    const label = q.kind + ' 第 ' + (i + 1) + ' 步';
    await fits(p, label);
    if (mistakes && (i === 0 || q.kind === 'mul' || q.kind === 'div')) {
      let wrong = steps[i] === '1' ? '2' : '1';
      if (q.kind === 'order') wrong = q.first === 'left' ? 'right' : 'left';
      if (q.kind === 'div' && i === 0) wrong = steps[i] === '百位' ? '十位' : '百位';
      if (q.kind === 'story') wrong = q.a + (q.op === '×' ? '÷' : '×') + q.b;
      await enter(p, q, i, wrong);
      assert.ok((await p.locator('.hint').innerText()).trim(), label);
      assert.equal((await state(p)).day.step, i, label + ' 错了留在原位');
      await fits(p, label + ' 提示');
      if (q.kind === 'story') {
        await enter(p, q, i, wrong);
        assert.equal((await state(p)).day.step, i, '列式没通过，还不能填得数');
        await fits(p, label + ' 第二次提示');
      }
    }
    if (resume && i === 1) {
      const prior = (await state(p)).day;
      await p.reload(); await tap(p, 'start');
      const current = (await state(p)).day;
      assert.deepEqual([current.qs, current.i, current.step], [prior.qs, prior.i, i]);
    }
    await enter(p, q, i, steps[i]);
    if (i < steps.length - 1) assert.equal((await state(p)).day.step, i + 1, label + ' 答对才前进');
  }
  await p.locator('[data-a="next"]').waitFor();
  await fits(p, q.kind + ' 答对了');
  if (q.kind === 'story') {
    const reply = await p.locator('.reply').innerText();
    assert.ok(reply.replace(/\s/g,'').includes(String(q.answer)+q.unit), reply);
    if (q.unit === '倍') assert.doesNotMatch(await p.locator('.work').innerText(), /倍/);
  }
}

// 用固定数字验证孩子看到的竖式与提示，按键、判分和存档仍走页面本身。
const division = (a, b, type) => ({ kind:'div', type, a, b, op:'÷', answer:Math.floor(a/b), rem:a%b });
const compact = async (p, sel) => (await p.locator(sel).innerText()).replace(/\s/g, '');
async function examples(t, qs) {
  const p = await open(t);
  await tap(p, 'start');
  await p.evaluate(items => { st.day.qs.splice(0, items.length, ...items); render(); }, qs);
  return p;
}

test('827÷4、843÷4、180÷9、182÷9：商 0 后直接落位或结束，不写 0×除数和多余的减法', async t => {
  const cases = [
    [division(827, 4, 'insideQ'), ['8', '27', '24', '3']],
    [division(843, 4, 'endQ'), ['8', '4', '4', '3']],
    [division(180, 9, 'endQ'), ['18', '0']],
    [division(182, 9, 'endQ'), ['18', '2']],
    [division(801, 8, 'endQ'), ['8', '1']] // 连续两位商 0
  ];
  const p = await examples(t, cases.map(([q]) => q));
  for (const [q, expected] of cases) {
    const label = q.a + '÷' + q.b;
    const steps = await p.evaluate(q => stepsFor(q).map(s => [s.role, s.value]), q);
    assert.deepEqual(steps, columns(q), label);
    await play(p, q, false);
    assert.equal((await p.locator('.grid.div .quotient').allInnerTexts()).join(''), String(q.answer), label + ' 商保留 0');
    // 用实际屏幕坐标归行，跳过商和被除数两行。相邻两位要贴在一起，例如 2 和落下来的 7。
    const rows = await p.locator('.grid.div .cell').evaluateAll(cells => {
      const lines = new Map();
      for (const cell of cells) {
        if (!cell.innerText.trim()) continue;
        const { x, y, right } = cell.getBoundingClientRect();
        if (!lines.has(y)) lines.set(y, []);
        lines.get(y).push({ x, right, text:cell.innerText.trim() });
      }
      return [...lines.keys()].sort((a,b) => a-b).slice(2).map(y => lines.get(y).sort((a,b) => a.x-b.x));
    });
    assert.deepEqual(rows.map(row => row.map(c => c.text).join('')), expected, label);
    for (const row of rows) if (row.length === 2) assert.ok(Math.abs(row[0].right - row[1].x) < 1, label + ' 同行相邻');
    assert.equal(await p.locator('.grid.div .rule').count(), String(q.answer).replace(/0/g, '').length, label + ' 横线数');
    assert.ok((await compact(p, '.ok')).includes(label + '=' + q.answer + (q.rem ? '余' + q.rem : '')), label);
    await tap(p, 'next');
  }
});

test('651÷7 先选商的最高位，选百位给出原因，选十位才出现商格', async t => {
  const p = await examples(t, [division(651, 7, 'exact')]);
  assert.equal(await compact(p, '.cue h3'), '商的最高位在哪一位？');
  assert.deepEqual((await p.locator('[data-a="pick"]').allInnerTexts()).sort(), ['十位', '百位']);
  assert.equal(await p.locator('.quotient').count(), 0);
  await tap(p, 'pick', '百位');
  assert.match(await compact(p, '.hint'), /百位上的6比7小.*不够除.*看前两位/);
  assert.equal(await p.locator('.quotient').count(), 0);
  await tap(p, 'pick', '十位');
  await p.locator('.quotient #entry').waitFor();
  assert.match(await compact(p, '.cue'), /十位.*商/);
});

test('72÷4 仍要填余数 0，答完只显示 72÷4=18，73÷4 则保留余数 1', async t => {
  const qs = [72, 73].map(a => ({ ...division(a, 4, a === 72 ? 'twoD' : 'twoR'), kind:'oral' }));
  const p = await examples(t, qs);
  for (const q of qs) {
    await enter(p, q, 0, '18');
    assert.match(await compact(p, '.cue'), /还余几？没有就填0/);
    await enter(p, q, 1, String(q.rem));
    await p.locator('[data-a="next"]').waitFor();
    assert.equal(await compact(p, '.sum'), q.a === 72 ? '72÷4=18' : '73÷4=18余1');
    assert.doesNotMatch(await compact(p, 'body'), /余0/);
    await tap(p, 'next');
  }
});

test('十位加上个位进的 1，116×2 提示写 3，166×2 提示写 3 并向百位进 1', async t => {
  const qs = [116, 166].map(a => ({ kind:'mul', type:a === 116 ? 'basic' : 'carry', a, b:2, op:'×', answer:a*2 }));
  const p = await examples(t, qs);
  for (const q of qs) {
    await enter(p, q, 0, '2');
    await enter(p, q, 1, '1');
    await enter(p, q, 2, '0');
    const hint = await compact(p, '.hint');
    assert.match(hint, q.a === 116 ? /十位算1×2\+1[=＝]3.*3写在十位上/ : /13.*十位写3.*向百位进1/);
    await fits(p, hint);
    for (const [i, [, value]] of columns(q).entries()) if (i >= 2) await enter(p, q, i, value);
    await tap(p, 'next');
  }
});

test('旧版 827÷4 末题已落完 7，刷新续做个位商，保留原进度且只结算一次', async t => {
  const p = await open(t);
  await tap(p, 'start');
  const saved = await state(p), d = saved.day;
  saved.stars = 9;
  d.i = d.qs.length - 1;
  d.qs[d.i] = division(827, 4, 'insideQ');
  d.first = 8;
  d.values = ['2','8','0','2','0','0','2','7'];
  d.step = d.values.length;
  await p.evaluate(s => localStorage.setItem('jisuan-v1', JSON.stringify(s)), saved);
  await p.reload(); await tap(p, 'start');
  const resumed = await state(p);
  assert.deepEqual([resumed.stars, resumed.day.first, resumed.day.i], [9, 8, d.i]);
  assert.match(await compact(p, '.cue'), /个位.*商/);
  assert.equal(resumed.day.step, 7);
  for (const [i, value] of ['6', '24', '3'].entries()) await enter(p, d.qs[d.i], resumed.day.step + i, value);
  await tap(p, 'next');
  await p.locator('[data-view="done"]').waitFor();
  await p.reload();
  await p.locator('[data-view="done"]').waitFor();
  const end = await state(p);
  assert.deepEqual([end.stars, end.day.first], [11, 9]);
});

for (const viewport of [portrait, landscape]) {
  test('iPad ' + viewport.width + '×' + viewport.height + '：一整组触屏作答、逐格纠错、续做与结算都在一屏内', { timeout: 120000 }, async t => {
    // 第二周有连续进位，第三周有商中间或末尾的 0。
    const p = await open(t, viewport, viewport === portrait ? 24 : 31);
    await fits(p, '首页');
    await tap(p, 'start');
    const { qs } = (await state(p)).day;
    assert.equal(qs.length, 12);
    for (const q of qs) {
      await play(p, q, q.kind !== 'oral', q.kind === 'mul');
      await tap(p, 'next');
    }
    await p.locator('[data-view="done"]').waitFor();
    await fits(p, '结算');
    const s = await state(p);
    assert.deepEqual([s.day.done, s.day.first, s.stars], [true, 6, 1]);
    await p.reload();
    await p.locator('[data-view="done"]').waitFor();
    assert.equal((await state(p)).stars, 1, '刷新不能重复领星星');
    const saved = await p.evaluate(() => { const keys = { ...localStorage }; delete keys['jisuan-v1']; return keys; });
    assert.deepEqual(saved, old, '只改 jisuan-v1');
  });
}

test('求几倍先列除法算式，倍字只填入答句；乘法可交换因数', async t => {
  const p = await open(t, portrait, 25);
  await tap(p, 'start');
  const qs = await p.evaluate(() => {
    const questions = [story(SX.rng(42),'times',{},'ratio'),story(SX.rng(43),'price',{},'more')];
    st.day.qs.splice(0,2,...questions);
    render();
    return questions;
  });
  await play(p, qs[0], true);
  await tap(p, 'next');
  const q = qs[1];
  await enter(p,q,0,q.b+'×'+q.a);
  assert.equal((await state(p)).day.step,1);
  await enter(p,q,1,String(q.answer));
  await enter(p,q,2,q.unit);
  assert.match(await p.locator('.work').innerText(),new RegExp(q.b+'\\s*×\\s*'+q.a));
  assert.ok((await p.locator('.reply').innerText()).includes('元'));
  await fits(p,'完成答句');
});

test('计算练习跨过午夜，做错或复习的日期按作答日算', async t => {
  const p = await open(t);
  await p.goto(site.url + 'jisuan.html?today=2027-01-01');
  await tap(p, 'start');
  const dates = await p.evaluate(() => {
    st.day = newDay('2026-12-31');
    const [miss, review] = st.day.qs;
    schedule(miss, true);
    st.reviews[review.type] = { due: '2026-12-31', stage: 0 };
    schedule({ ...review, review: true }, false);
    return [st.reviews[miss.type].due, st.reviews[review.type].due];
  });
  assert.deepEqual(dates, ['2027-01-02', '2027-01-02']);
});

test('按错题类型换数字，第 1、2、4、7 天各复习一次，漏做顺延，再错重排', { timeout: 90000 }, async t => {
  const p = await open(t);
  await tap(p, 'start');
  const original = (await state(p)).day.qs[0];
  await play(p, original, true);
  await tap(p, 'next');
  const stored = await state(p), due = s => s.reviews[original.type]?.due;
  assert.equal(due(stored), '2026-12-18');

  async function review(day, mistake = false) {
    await p.goto(url(day)); await tap(p, 'start');
    const { qs } = (await state(p)).day;
    assert.equal(qs.length, 12);
    const pending = qs.filter(q => q.review);
    assert.deepEqual(pending.map(q => q.type), [original.type]);
    assert.notDeepEqual([pending[0].a, pending[0].b], [original.a, original.b], '换数字');
    for (const q of qs) {
      await play(p, q, mistake && q.review);
      await tap(p, 'next');
      if (q.review) break;
    }
    return due(await state(p));
  }
  assert.equal(await review(18), '2026-12-19');
  assert.equal(await review(19), '2026-12-21');
  assert.equal(await review(21), '2026-12-24');
  assert.ok(!await review(24));
  // 回到第一次错题，晚两天再来。第二次复习又做错，明天就该练。
  await p.evaluate(s => localStorage.setItem('jisuan-v1', JSON.stringify(s)), stored);
  assert.equal(await review(20), '2026-12-21');
  assert.equal(await review(21, true), '2026-12-22');
});

test('时间回拨不替换上次的题单，跨年、闰日照常开始', async t => {
  const p = await open(t, portrait, 31);
  await tap(p, 'start');
  const goto = async date => { await p.goto(site.url + 'jisuan.html?today=' + date); await p.waitForSelector('[data-a="start"]'); };
  for (const day of ['2027-01-01', '2028-02-29']) {
    await goto(day);
    await tap(p, 'start');
    await tap(p, 'key', '1');
    const saved = await state(p);
    assert.equal(saved.day.date, day);
    await goto('2026-12-31');
    await p.evaluate(() => act('start'));
    assert.deepEqual(await state(p), saved);
    assert.equal(await p.locator('[data-a=start]').isDisabled(), true);
    assert.match(await p.locator('body').innerText(), /日期/);
  }
});
