import test from 'node:test';
import assert from 'node:assert/strict';
import '../core.js';
import { preflight } from '../tools/sync.mjs';

const {
  initial, id, destinations, dest, backup, matches, link, escape, articleHTML,
  packet, problem, submit,
} = globalThis.InkCore;

const sources = [{ id: 'news' }];
const article = { id: 'weixin', title: '一个标题', body: '正文 📝' };
const account = { type: 'weixin', title: '测试账号' };

function sample() {
  const source = {
    source: 'news', rank: 2, at: 1730000000000, url: 'https://example.org/a?x=1&y=2',
    title: 'AI 如何影响职场？', note: '要补充例子',
  };
  return {
    ...initial(), interval: 15, mode: 'list', bookmarks: [source],
    drafts: [{
      id: 'draft-12', at: source.at, source, title: ' 原标题 ', body: ' 原文\n\n第二段 ',
      selected: ['zhihu', 'weixin'],
      overrides: {
        zhihu: { title: ' 知乎标题 ', body: ' 知乎正文 ' },
        smzdm: { title: '值友版', body: '尚未选中' },
      },
    }],
  };
}

test('each workspace has independent defaults and generated ids survive a backup', () => {
  const one = initial(), two = initial();
  assert.equal(one.interval, 0);
  assert.deepEqual(one.drafts, []);
  assert.deepEqual(one.bookmarks, []);
  one.topics[0].words.push('仅此工作区');
  assert.ok(!two.topics[0].words.includes('仅此工作区'));
  const ids = [id(), id()];
  assert.notEqual(ids[0], ids[1]);
  one.topics = ids.map(key => ({ id: key, name: '测试', words: ['技术'] }));
  assert.deepEqual(backup(one, sources), one);
});

test('backup restores bookmarks, notes, draft variants and selections without sharing references', () => {
  const input = sample();
  const restored = backup(JSON.parse(JSON.stringify(input)), sources);
  assert.deepEqual(restored, input);
  restored.drafts[0].source.note = '新备注';
  restored.drafts[0].overrides.zhihu.body = '修改';
  restored.topics[0].words[0] = '自定义';
  assert.deepEqual(input, sample());
  assert.equal(restored.bookmarks[0].note, '要补充例子');
});

test('backup permits standalone drafts and removes fields outside the backup format', () => {
  const input = sample();
  input.secret = 'private';
  input.drafts[0].source = null;
  input.drafts[0].account = 'hidden';
  input.drafts[0].overrides.zhihu.cookie = 'secret';
  delete input.bookmarks[0].note;
  const restored = backup(input, sources);
  assert.equal(restored.drafts[0].source, null);
  assert.equal(restored.bookmarks[0].note, '');
  assert.doesNotMatch(JSON.stringify(restored), /private|hidden|secret/);
});

test('backup rejects unknown schema values, invalid references and duplicate identities', () => {
  for (const mutate of [
    s => { s.version = 0; }, s => { s.interval = 1; }, s => { s.mode = 'grid'; },
    s => { s.topics[0].id = 'bad"id'; }, s => { s.topics.push(s.topics[0]); },
    s => { s.drafts.push(s.drafts[0]); }, s => { s.drafts[0].selected.push('zhihu'); },
    s => { s.drafts[0].selected = ['not-a-site']; },
    s => { s.drafts[0].overrides = JSON.parse('{"__proto__":{"title":"bad","body":"bad"}}'); },
    s => { s.bookmarks[0].source = 'not-a-source'; }, s => { s.bookmarks[0].rank = 0; },
    s => { s.bookmarks[0].rank = 1.1; }, s => { s.bookmarks[0].at = -1; },
    s => { s.drafts[0].at = 8e15; }, s => { s.bookmarks[0].url = 'javascript:alert(1)'; },
  ]) {
    const data = sample();
    mutate(data);
    assert.throws(() => backup(data, sources), String(mutate));
  }
});

test('backup limits large bodies, oversized collections and malformed fields', () => {
  for (const mutate of [
    s => { s.drafts[0].body = '文'.repeat(250001); },
    s => { s.drafts[0].overrides.zhihu.title = null; },
    s => { s.topics[0].words = Array(51).fill('词'); },
    s => { s.topics[0].words = ['字'.repeat(51)]; },
    s => { s.bookmarks[0].note = '字'.repeat(5001); },
    s => { s.bookmarks = Array(5001).fill(s.bookmarks[0]); },
  ]) {
    const data = sample();
    mutate(data);
    assert.throws(() => backup(data, sources), String(mutate));
  }
});

test('matching normalizes case, full-width keywords, spacing and mixed Chinese text', () => {
  assert.ok(matches('新一代ＡＩ工具', ['  ai  ']));
  assert.ok(matches('2026 年度面试问题', ['加班', '面试']));
  assert.ok(matches('openAI 产品', ['ＯｐｅｎＡＩ']));
  assert.ok(matches('AI-手机', ['AI']));
  assert.equal(matches('未知', ['', '  ']), false);
  assert.equal(matches('人工智能', []), false);
});

test('short ASCII keys require boundaries and punctuation is matched literally', () => {
  for (const title of ['mail', 'paid', 'AI2', '2AI', 'OpenAI']) {
    assert.equal(matches(title, ['AI']), false, title);
  }
  assert.equal(matches('PLC123', ['PLC']), false);
  assert.ok(matches('这里有 C++ 和 [测试]', ['c++']));
  assert.ok(matches('写入 [测试]', ['[测试]']));
  assert.equal(matches('普通标题', ['.*', '(a+)+$']), false);
});

test('external links accept HTTP(S) and exclude unsafe schemes and embedded credentials', () => {
  assert.equal(link('https://EXAMPLE.org'), 'https://example.org/');
  assert.equal(link('http://example.org/1'), 'http://example.org/1');
  for (const url of ['', 'broken', '//example.org', 'file:///a', 'data:text/html,hi',
    'jAvAsCrIpT:alert(1)', 'https://user@example.org', 'https://a:b@example.org']) {
    assert.equal(link(url), '', url);
  }
});

test('HTML escapes sensitive characters and only renders supported text formatting', () => {
  assert.equal(escape(null), '');
  assert.equal(escape(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
  assert.equal(articleHTML('## 标题\r\n\r\n一行\r\n**重点** & "引号"'),
    '<h2>标题</h2><p>一行<br><strong>重点</strong> &amp; &quot;引号&quot;</p>');
  const html = articleHTML('<img src=x onerror="x">\n\n**<script>1</script>**\n\n[x](javascript:alert(1))');
  assert.doesNotMatch(html, /<(img|script|a)\b/i);
  assert.match(html, /<strong>&lt;script&gt;1&lt;\/script&gt;<\/strong>/);
  assert.equal(articleHTML(' \n\n '), '');
});

test('packet preserves selected order and intentional variants and interoperates with local preflight', () => {
  const draft = sample().drafts[0];
  const data = packet(draft);
  assert.deepEqual(data, {
    targets: [
      { id: 'zhihu', title: '知乎标题', body: '知乎正文' },
      { id: 'weixin', title: '原标题', body: '原文\n\n第二段' },
    ],
  });
  assert.deepEqual(preflight(JSON.parse(JSON.stringify(data))).map(r => r.id), ['zhihu', 'weixin']);
  assert.deepEqual(packet(draft, ['smzdm']).targets, [{ id: 'smzdm', title: '值友版', body: '尚未选中' }]);
  assert.deepEqual(packet(draft, []).targets, []);
  assert.ok(!JSON.stringify(packet(draft,['smzdm'])).includes('原文'));
  assert.deepEqual(draft, sample().drafts[0]);
});

test('target checks validate Unicode title limits, unknown platforms and blank content', () => {
  assert.deepEqual(destinations.filter(p => p.sync).map(p => p.id).sort(), ['weixin', 'zhihu']);
  for (const key of ['weixin', 'zhihu', 'xiaohongshu']) {
    const cap = dest(key).cap;
    assert.equal(problem({ ...article, id: key, title: '🐱'.repeat(cap) }), '');
    assert.ok(problem({ ...article, id: key, title: '🐱'.repeat(cap + 1) }));
  }
  for (const change of [{ id: 'other' }, { title: '  ' }, { body: '\n' }]) {
    assert.ok(problem({ ...article, ...change }));
  }
});

test('submit refuses mismatches, blank articles and unsupported platforms before calling extension', () => {
  let calls = 0;
  const syncer = { addTask() { calls++; } };
  for (const key of ['xiaohongshu', 'smzdm', 'toutiao', 'other']) {
    assert.throws(() => submit(syncer, { type: key }, { ...article, id: key }));
  }
  assert.throws(() => submit(syncer, { type: 'zhihu' }, article));
  assert.throws(() => submit(syncer, account, { ...article, title: ' ' }));
  assert.throws(() => submit(syncer, account, { ...article, body: '' }));
  assert.throws(() => submit(syncer, account, { ...article, title: '字'.repeat(65) }));
  assert.equal(calls, 0);
});

test('submit passes one account and escaped HTML, resolves only matching final progress once', async () => {
  let payload;
  const syncer = {
    addTask(task, report, callback) {
      payload = task;
      callback({ success: true });
      report({ accounts: [{ type: 'zhihu', status: 'failed' }] });
      report({ accounts: [{ ...account, status: 'uploading' }] });
      report({ accounts: [{ ...account, status: 'done', editResp: { draftLink: 'https://example.org/?token=secret' } }] });
      report({ accounts: [{ ...account, status: 'failed' }] });
    },
  };
  const result = await submit(syncer, account, { ...article, title: ' 标题 ', body: '<img> & **正文**' });
  assert.equal(result, 'done');
  assert.deepEqual(payload.accounts, [account]);
  assert.equal(payload.post.title, '标题');
  assert.equal(payload.post.content, '<p>&lt;img&gt; &amp; <strong>正文</strong></p>');
});

test('submit reports explicit matching failures, never treats an acknowledgement as completion', async () => {
  const target = { ...article, id: 'zhihu' };
  const result = await submit({
    addTask(task, report, callback) {
      callback({ success: true });
      report({ accounts: [{ type: 'weixin', status: 'done' }, { type: 'zhihu', status: 'failed' }] });
    },
  }, { type: 'zhihu' }, target);
  assert.equal(result, 'failed');
});

test('timeouts, malformed responses and extension errors return unknown, never retry', async () => {
  let calls = 0;
  let late;
  const result = await submit({
    addTask(task, report, callback) {
      calls++;
      callback({ success: true });
      report(null);
      report({ accounts: [{ type: 'zhihu', status: 'done' }] });
      report({ accounts: [{ ...account, status: 'pending' }] });
      late = report;
    },
  }, account, article, 5);
  assert.equal(result, 'unknown');
  late({ accounts: [{ ...account, status: 'done' }] });
  assert.equal(calls, 1);
  assert.equal(await submit({ addTask() { throw Error('offline'); } }, account, article), 'unknown');
});
