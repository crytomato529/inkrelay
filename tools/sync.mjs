#!/usr/bin/env node
// Optional, local-only draft handoff. Running without --send-drafts never invokes the CLI.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const platforms = new Map([
  ['weixin', { name: '微信公众号', limit: 64, draft: true }],
  ['zhihu', { name: '知乎', limit: 100, draft: true }],
  ['toutiao', { name: '今日头条' }],
  ['smzdm', { name: '什么值得买' }],
  ['xiaohongshu', { name: '小红书', limit: 20 }],
]);
const usage = '用法  node tools/sync.mjs <分发包.json> [--send-drafts]';

export function parseArgs(args) {
  if (![1, 2].includes(args.length) || !args[0] || args[0].startsWith('-')
    || (args.length === 2 && args[1] !== '--send-drafts')) throw Error(usage);
  return { file: args[0], send: args.length === 2 };
}

function readBundle(file) {
  const info = statSync(file);
  if (!info.isFile() || info.size > 8 * 1024 * 1024) throw Error('请选择不超过 8 MiB 的 JSON 文件。');
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)));
  } catch {
    throw Error('无法读取 UTF-8 JSON，请重新导出分发包。');
  }
}

export function preflight(bundle) {
  if (!Array.isArray(bundle?.targets) || !bundle.targets.length) throw Error('分发包缺少目标平台。');
  const seen = new Set();
  return bundle.targets.map(target => {
    const id = target?.id;
    const platform = platforms.get(id);
    if (!platform) throw Error('分发包包含不支持的平台。');
    const { name, limit, draft } = platform;
    if (seen.has(id)) throw Error(name + ' 重复出现，请只保留一个版本。');
    seen.add(id);
    const title = target.title === undefined ? bundle.title : target.title;
    const body = target.body === undefined ? bundle.body : target.body;
    if (typeof title !== 'string' || !title.trim() || /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(title))
      throw Error(name + ' 的标题为空、含换行或无效字符。');
    if (typeof body !== 'string' || !body.trim() || /[\p{Cs}\0]/u.test(body))
      throw Error(name + ' 的正文为空或含无效字符。');
    const length = [...title.trim()].length;
    if (limit && length > limit) throw Error(name + ' 标题上限为 ' + limit + ' 字，当前 ' + length + ' 字。');
    if (id === 'xiaohongshu' && [...body.trim()].length > 10000)
      throw Error('小红书长文超过 10000 字，请先修改。');
    return { id, name, title: title.trim(), body: body.trim(), draft: !!draft };
  });
}

// Never let an imported bundle make the CLI fetch an image, local file or stylesheet.
export function articleHtml(body) {
  const text = body.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('![', '!&#91;').replace(/\r\n?/g, '\n');
  return '<!doctype html><html><body>' + text.split(/\n{2,}/)
    .map(p => '<p>' + p.replaceAll('\n', '<br>') + '</p>').join('\n') + '</body></html>';
}

function cliRunner() {
  const dir = fileURLToPath(new URL('../node_modules/@wechatsync/cli/', import.meta.url));
  const entry = join(dir, 'dist', 'index.js');
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (pkg.name !== '@wechatsync/cli' || pkg.version !== '1.2.0' || !statSync(entry).isFile()) throw Error();
  } catch {
    throw Error('请按 docs/sync.md 安装并配对本项目的 @wechatsync/cli@1.2.0。');
  }
  return args => {
    const result = spawnSync(process.execPath, [entry, ...args, '--json'], {
      shell: false, windowsHide: true, encoding: 'utf8', timeout: 180000,
      maxBuffer: 2 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Do not echo stdout, stderr, URLs or stack traces. Draft URLs can include session tokens.
    if (result.error || result.status !== 0) throw Error('同步助手连接中断或命令失败。');
    try { return JSON.parse(result.stdout); }
    catch { throw Error('同步助手未返回完整的 JSON。'); }
  };
}

function verified(response, row) {
  const { results } = response || {};
  if (response?.success !== true || response.title !== row.title || response.dryRun
    || !Array.isArray(results) || results.length !== 1) return false;
  const receipt = results[0];
  return receipt?.platform === row.id && receipt.success === true && receipt.draftOnly === true
    && ['string', 'number'].includes(typeof receipt.postId) && /^[1-9]\d*$/.test(String(receipt.postId));
}

export function syncBundle(bundle, { send = false, run, log = console.log } = {}) {
  const rows = preflight(bundle);
  for (const row of rows) {
    log(row.name + ' · ' + (row.draft ? '可送草稿' : '手动粘贴') + ' · ' + row.title
      + ' · 正文 ' + [...row.body].length + ' 字');
  }
  if (send !== true) {
    log('本地格式预检通过。未连接浏览器，未发送。');
    return;
  }
  if (rows.some(r => !r.draft))
    throw Error('仅支持公众号、知乎直存草稿。请单独导出这两个平台。本批未发送。');

  log('仅发送文字草稿，封面和配图请在平台补充。');
  const cli = run ?? cliRunner();
  for (const row of rows) {
    const auth = cli(['auth', row.id]);
    // Single-platform auth returns AuthResult and usually does not include an id.
    if (auth?.isAuthenticated !== true || (auth.id !== undefined && auth.id !== row.id))
      throw Error(row.name + ' 未确认登录，请检查浏览器账号和扩展配对。本批未发送。');
  }
  for (const row of rows) {
    const dir = mkdtempSync(join(tmpdir(), 'inkrelay-'));
    const file = join(dir, 'article.html');
    try {
      writeFileSync(file, articleHtml(row.body), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      let response;
      try {
        response = cli(['sync', file, '--platforms', row.id, '--title=' + row.title]);
      } catch {
        // Transport errors are ambiguous after submission. Never retry automatically.
      }
      if (!verified(response, row))
        throw Error(row.name + ' 未取得可核对的草稿回执，已停止。请先检查各平台草稿箱，勿直接重发整批。');
      const id = response.results[0].postId;
      const label = typeof id === 'string' || Number.isSafeInteger(id) ? '编号 ' + id : '回执';
      log(row.name + ' · 同步助手已返回草稿' + label + '，请在后台复核。');
    } finally {
      try { unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      rmdirSync(dir);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { file, send } = parseArgs(process.argv.slice(2));
    syncBundle(readBundle(file), { send });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
