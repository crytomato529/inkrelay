import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import '../core.js';
import '../export.js';
import { preflight } from '../tools/sync.mjs';

const { zip, rich } = globalThis.InkExport;
const { packet, destinations } = globalThis.InkCore;
const example = { id: 'zhihu', title: '观点与讨论 📝', body: '## 观察\n**导语**\n正文 & 数字' };

// Read the central directory independently and verify both headers and the CRC of each entry.
function unpack(bytes) {
  assert.ok(bytes instanceof Uint8Array);
  const buf = Buffer.from(bytes);
  const end = buf.length - 22;
  assert.equal(buf.readUInt32LE(end), 0x06054b50);
  const count = buf.readUInt16LE(end + 10);
  const central = buf.readUInt32LE(end + 16);
  assert.equal(central + buf.readUInt32LE(end + 12), end);
  const files = new Map();
  let cursor = central, local = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(cursor), 0x02014b50);
    assert.equal(buf.readUInt32LE(cursor + 42), local);
    assert.equal(buf.readUInt32LE(local), 0x04034b50);
    assert.equal(buf.readUInt16LE(local + 6), 0x0800);
    assert.equal(buf.readUInt16LE(local + 8), 0);
    const size = buf.readUInt32LE(local + 18);
    const nameSize = buf.readUInt16LE(local + 26);
    assert.equal(size, buf.readUInt32LE(local + 22));
    assert.equal(size, buf.readUInt32LE(cursor + 24));
    assert.equal(nameSize, buf.readUInt16LE(cursor + 28));
    const start = local + 30 + nameSize;
    const name = decoder.decode(buf.subarray(local + 30, start));
    assert.equal(name, decoder.decode(buf.subarray(cursor + 46, cursor + 46 + nameSize)));
    assert.ok(!files.has(name));
    const data = buf.subarray(start, start + size);
    assert.equal(crc32(data), buf.readUInt32LE(local + 14));
    assert.equal(crc32(data), buf.readUInt32LE(cursor + 16));
    files.set(name, decoder.decode(data));
    cursor += 46 + nameSize;
    local = start + size;
  }
  assert.equal(cursor, end);
  assert.equal(local, central);
  return files;
}

test('all destinations export distinct UTF-8 title, body and HTML files plus a CLI packet', () => {
  const targets = destinations.map(p => ({ id: p.id, title: p.name + ' 🐱', body: p.name + '内容\n第二行' }));
  const files = unpack(zip({ targets }));
  assert.equal(files.size, 1 + targets.length * 3);
  for (const [i, p] of destinations.entries()) {
    assert.equal(files.get(p.name + '/标题.txt'), targets[i].title);
    assert.equal(files.get(p.name + '/正文.txt'), targets[i].body);
    const html = files.get(p.name + '/完整文章.html');
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /charset="utf-8"/);
    assert.ok(html.includes(targets[i].title));
    assert.ok(html.includes(rich(targets[i].body)));
  }
  const bundle = JSON.parse(files.get('分发包.json'));
  assert.deepEqual(bundle, { targets });
  assert.deepEqual(preflight(bundle).map(row => row.id), targets.map(row => row.id));
});

test('only selected versions are included, even if unrelated metadata is supplied', () => {
  const draft = {
    title: 'private', body: 'private', selected: ['zhihu'],
    overrides: { zhihu: example, weixin: { title: 'private', body: 'private' } },
  };
  const selected = packet(draft);
  selected.body = 'private';
  selected.targets[0].meta = 'private';
  const files = unpack(zip(selected));
  assert.equal(files.size, 4);
  assert.doesNotMatch([...files.values()].join(''), /private/);
  assert.deepEqual(JSON.parse(files.get('分发包.json')), { targets: [example] });
});

test('rich text styles headings, strong text and paragraphs without inserting the main title', () => {
  const html = rich(example.body);
  assert.match(html, /<h2 style="[^"]+">观察<\/h2>/);
  assert.match(html, /<p style="[^"]+"><strong style="[^"]+">导语<\/strong><br>正文 &amp; 数字/);
  assert.doesNotMatch(html, /<h1|<html|<body/);
  assert.equal(rich('  '), '');
});

test('user content cannot inject executable HTML, network requests or archive paths', () => {
  const title = '../路径</title><script>x</script>';
  const body = '<img src="https://example.org/a" onerror="alert(1)">\n\n<style>@import "bad"</style>';
  const files = unpack(zip({ targets: [{ ...example, title, body }] }));
  const html = files.get('知乎/完整文章.html');
  assert.match(html, /&lt;\/title&gt;/);
  assert.match(html, /&lt;img/);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<(?:script|img|style|link|iframe)\b/i);
  assert.equal(files.get('知乎/标题.txt'), title);
  assert.ok([...files.keys()].every(path => !path.includes('..')));
});

test('large multibyte content round-trips beyond the 16-bit boundary', () => {
  const body = '长篇🪶'.repeat(15000);
  const bundle = { targets: [{ ...example, body }] };
  const bytes = zip(bundle);
  assert.equal(unpack(bytes).get('知乎/正文.txt'), body);
  assert.deepEqual(bytes, zip(bundle));
});

test('invalid, blank, duplicate and unsupported destinations are rejected before download', () => {
  for (const targets of [null, [], [null], [example, example], [{ ...example, id: '../../' }],
    [{ ...example, title: ' ' }], [{ ...example, body: null }], [{ ...example, title: '字'.repeat(101) }]]) {
    assert.throws(() => zip({ targets }));
  }
});
