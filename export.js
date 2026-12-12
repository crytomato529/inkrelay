'use strict';
(() => {
  const { articleHTML, dest, escape, problem } = globalThis.InkCore;
  const utf8 = new TextEncoder();

  // Only style the fixed tags emitted by articleHTML. User-supplied tags remain text.
  function rich(body) {
    return articleHTML(body)
      .replaceAll('<p>', '<p style="margin:0 0 1em;font-size:16px;line-height:1.85;color:#25342f">')
      .replaceAll('<h2>', '<h2 style="margin:1.5em 0 .7em;font-size:20px;line-height:1.5;color:#106654">')
      .replaceAll('<strong>', '<strong style="font-weight:700;color:#144c40">');
  }

  function page({ title, body }) {
    const safeTitle = escape(title);
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
</head>
<body style="max-width:42em;margin:0 auto;padding:2em 1.25em;font-family:'PingFang SC','Microsoft YaHei',sans-serif;overflow-wrap:anywhere">
<h1 style="margin:0 0 1em;font-size:26px;line-height:1.4;color:#142f29">${safeTitle}</h1>
${rich(body)}
</body>
</html>`;
  }

  // Standard ZIP32, stored entries with UTF-8 filenames and no data descriptors.
  const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }

  function archive(files) {
    if (!Array.isArray(files) || files.length > 65535) throw Error('ZIP 文件数量超出上限');
    const names = new Set();
    const entries = files.map(([path, text]) => ({
      name: filename(path), data: text instanceof Uint8Array ? text : utf8.encode(text),
    }));
    function filename(path) {
      const bytes = utf8.encode(path);
      if (typeof path !== 'string' || bytes.length > 65535 || names.has(path)
        || /[\\:\0]/.test(path) || path.split('/').some(p => !p || p === '.' || p === '..'))
        throw Error('ZIP 文件名无效或重复');
      names.add(path);
      return bytes;
    }
    const length = entries.reduce((total, item) =>
      total + 30 + 46 + 2 * item.name.length + item.data.length, 22);
    if (length > 0xffffffff) throw Error('导出内容超出 ZIP32 上限');
    const bytes = new Uint8Array(length);
    const view = new DataView(bytes.buffer);
    let pos = 0;
    function u16(value) { view.setUint16(pos, value, true); pos += 2; }
    function u32(value) { view.setUint32(pos, value, true); pos += 4; }
    function append(chunk) { bytes.set(chunk, pos); pos += chunk.length; }
    function header(entry) {
      u16(20); u16(0x0800); u16(0); // version 2.0, UTF-8, no compression
      u16(0); u16(0x0021); // fixed DOS date 1980-01-01 for reproducible exports
      u32(entry.crc); u32(entry.data.length); u32(entry.data.length);
      u16(entry.name.length); u16(0);
    }
    for (const entry of entries) {
      entry.offset = pos;
      entry.crc = crc32(entry.data);
      u32(0x04034b50);
      header(entry);
      append(entry.name); append(entry.data);
    }
    const central = pos;
    for (const entry of entries) {
      u32(0x02014b50); u16(20);
      header(entry);
      u16(0); u16(0); u16(0); u32(0); u32(entry.offset);
      append(entry.name);
    }
    const size = pos - central;
    u32(0x06054b50); u16(0); u16(0);
    u16(entries.length); u16(entries.length); u32(size); u32(central); u16(0);
    return bytes;
  }

  function zip(packet) {
    if (!Array.isArray(packet?.targets) || !packet.targets.length) throw Error('请先选择平台');
    const targets = [], files = [], seen = new Set();
    for (const item of packet.targets) {
      const platform = dest(item?.id);
      if (!platform || seen.has(platform.id)) throw Error('平台无效或重复');
      if (typeof item.title !== 'string' || typeof item.body !== 'string') throw Error('稿件格式不正确');
      const row = { id: platform.id, title: item.title, body: item.body };
      const error = problem(row);
      if (error) throw Error(platform.name + ' · ' + error);
      seen.add(platform.id);
      targets.push(row);
      const folder = platform.name + '/';
      files.push([folder + '标题.txt', row.title], [folder + '正文.txt', row.body],
        [folder + '完整文章.html', page(row)]);
    }
    const json = JSON.stringify({ targets }, null, 2);
    if (utf8.encode(json).length > 8 * 1024 * 1024) throw Error('分发包超过 8 MiB，请分批导出');
    files.push(['分发包.json', json]);
    return archive(files);
  }

  globalThis.InkExport = { zip, rich, archive };
})();
