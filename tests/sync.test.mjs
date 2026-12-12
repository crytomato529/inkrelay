import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { articleHtml, parseArgs, preflight, syncBundle } from '../tools/sync.mjs';

const all = ['weixin', 'zhihu', 'xiaohongshu', 'toutiao', 'smzdm'];
const bundle = {
  title: '转发 & 研究',
  body: '第一段 🐱\n第二行\n\n第二段',
  targets: [{ id: 'weixin' }, { id: 'zhihu', title: '--选题 & "讨论"|测试', body: '独立版本' }],
};
const quiet = () => {};
const receipt = (title, platform, override) => ({
  title, success: true,
  results: [{ platform, success: true, draftOnly: true, postId: '12345', ...override }],
});

test('only explicit --send-drafts after a filename enables sending', () => {
  assert.deepEqual(parseArgs(['中文 稿.json']), { file: '中文 稿.json', send: false });
  assert.equal(parseArgs(['a.json', '--send-drafts']).send, true);
  for (const args of [[], ['--send-drafts'], ['x', '--send'], ['x', '--send-drafts', 'extra']])
    assert.throws(() => parseArgs(args));
});

test('real CLI preflights a UTF-8 BOM document on a path with spaces and rejects malformed input', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inkrelay-test-'));
  const file = join(dir, '试稿 短文.json');
  const script = fileURLToPath(new URL('../tools/sync.mjs', import.meta.url));
  const preview = () => spawnSync(process.execPath, [script, file], {
    shell: false, windowsHide: true, encoding: 'utf8',
  });
  try {
    writeFileSync(file, '\uFEFF' + JSON.stringify(bundle));
    const result = preview();
    assert.equal(result.status, 0);
    assert.match(result.stdout, /公众号/);
    assert.match(result.stdout, /知乎/);
    assert.match(result.stdout, /未连接浏览器/);
    writeFileSync(file, '{"title": "hidden"');
    const bad = preview();
    assert.equal(bad.status, 1);
    assert.doesNotMatch(bad.stderr, /hidden/);
  } finally {
    if (existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  }
});

test('default preflight is offline for all five platforms and honors each variant', () => {
  const pack = { ...bundle, targets: all.map(id => ({ id })) };
  const rows = preflight(pack);
  assert.deepEqual(rows.filter(r => r.draft).map(r => r.id), ['weixin', 'zhihu']);
  assert.equal(preflight(bundle)[1].title, bundle.targets[1].title);
  let calls = 0;
  syncBundle(pack, { log: quiet, run: () => calls++ });
  assert.throws(() => syncBundle(pack, { send: true, log: quiet, run: () => calls++ }), /本批未发送/);
  assert.equal(calls, 0);
});

test('bad platform, duplicate, blank, raw control and overlength are blocked up front', () => {
  for (const targets of [[], [{}], [null], [{ id: 'zhihu,weixin' }], [{ id: '__proto__' }],
    [{ id: 'weixin' }, { id: 'weixin' }], [{ id: 'zhihu', body: ' ' }],
    [{ id: 'zhihu', title: '换\n行' }], [{ id: 'weixin', title: 'a'.repeat(65) }],
    [{ id: 'xiaohongshu', title: '🐱'.repeat(21) }]])
    assert.throws(() => preflight({ ...bundle, targets }));
  assert.doesNotThrow(() => preflight({ ...bundle, targets: [{ id: 'xiaohongshu', title: '🐱'.repeat(20) }] }));
});

test('body is escaped, including syntax that would upload local images', () => {
  const html = articleHtml('<img src="file:///a.jpg">\n![](./x.png)\n\n茶 & 咖啡');
  assert.doesNotMatch(html, /<img|!\[/);
  assert.match(html, /&lt;img/);
  assert.match(html, /<br>/);
  assert.match(html, /<p>茶 &amp; 咖啡<\/p>/);
});

test('both logins checked first, then only intended titles and bodies, no sensitive URLs printed', () => {
  const calls = [], files = [], logs = [];
  syncBundle(bundle, {
    send: true, log: line => logs.push(line),
    run(args) {
      calls.push(args[0]);
      if (args[0] === 'auth') return { isAuthenticated: true };
      const [_, file, flag, id, option] = args;
      files.push(file);
      assert.equal(flag, '--platforms');
      const row = preflight(bundle).find(r => r.id === id);
      assert.equal(option, '--title=' + row.title);
      assert.equal(readFileSync(file, 'utf8'), articleHtml(row.body));
      return receipt(row.title, row.id, { postUrl: 'https://mp.weixin.qq.com/?token=hidden' });
    },
  });
  assert.deepEqual(calls, ['auth', 'auth', 'sync', 'sync']);
  assert.ok(files.every(file => !existsSync(file)));
  assert.equal(logs.filter(line => line.includes('12345')).length, 2);
  assert.doesNotMatch(logs.join(''), /token|hidden|独立版本/);
});

test('a missing login aborts the entire batch before submission', () => {
  const calls = [];
  assert.throws(() => syncBundle(bundle, {
    send: true, log: quiet, run: ([cmd, id]) => {
      calls.push(cmd);
      return { isAuthenticated: id === 'weixin' };
    },
  }), /未确认登录/);
  assert.deepEqual(calls, ['auth', 'auth']);
});

test('missing, inconsistent or ambiguous receipts stop the batch without automatic retries', () => {
  for (const result of [null, { success: true }, receipt(bundle.title, 'zhihu'),
    receipt('wrong', 'weixin'), receipt(bundle.title, 'weixin', { draftOnly: false }),
    receipt(bundle.title, 'weixin', { success: false }), receipt(bundle.title, 'weixin', { postId: null }),
    new Error('timeout')]) {
    const files = [];
    assert.throws(() => syncBundle(bundle, {
      send: true, log: quiet, run: ([cmd, arg]) => {
        if (cmd === 'auth') return { isAuthenticated: true };
        files.push(arg);
        if (result instanceof Error) throw result;
        return result;
      },
    }), /勿直接重发/);
    assert.equal(files.length, 1);
    assert.ok(!existsSync(files[0]));
  }
});
