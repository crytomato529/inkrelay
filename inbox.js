'use strict';
(() => {
  const KEY = 'inkrelay.inbox.v1';
  const WEEK = 7 * 86400000;
  const { escape: esc, matches, link } = InkCore;
  const key = item => item.source + ':' + item.title.normalize('NFKC').trim()
    .replace(/^#(.+)#$/, '$1').replace(/\s+/g, ' ').toLowerCase();
  const iso = stamp => new Date(stamp).toISOString();
  const clock = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month:'numeric', day:'numeric',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  const date = value => clock.format(Date.parse(value));
  const name = id => globalThis.InkFeeds?.sources.find(s => s.id === id)?.name || id;
  function valid(item) {
    return typeof item?.source === 'string' && /^[\w-]{1,40}$/.test(item.source) &&
      (!globalThis.InkFeeds || InkFeeds.sources.some(s => s.id === item.source)) &&
      typeof item.title === 'string' && item.title.trim() && item.title.length <= 500 &&
      Number.isSafeInteger(item.rank) && item.rank > 0 && typeof item.url === 'string' &&
      item.url.length < 4096 && link(item.url).startsWith('https://');
  }
  function create(storage) {
    const empty = () => ({ seen: {}, cleared: {}, rows: [] });
    let data = empty(), previous = null, memory = !storage, truncated = false;
    let dialog, hooks, unreadOnly = false, group = '', limit = 30, confirm = false;
    function read() {
      if (!memory) try {
        const raw = storage.getItem(KEY) ?? null;
        if (raw !== previous) {
          const parsed = raw ? JSON.parse(raw) : empty();
          data = empty();
          for (const [source, time] of Object.entries(parsed.seen || {})) {
            if (/^[\w-]{1,40}$/.test(source) && Number.isSafeInteger(time)) data.seen[source] = time;
          }
          for (const [source, time] of Object.entries(parsed.cleared || {})) {
            if (/^[\w-]{1,40}$/.test(source) && Number.isSafeInteger(time)) data.cleared[source] = time;
          }
          data.rows = parsed.rows.filter(row => valid(row) &&
            Number.isSafeInteger(row.bestRank) && row.bestRank > 0 &&
            Array.isArray(row.groups) && row.groups.every(g => typeof g === 'string') &&
            Date.parse(row.firstSeen) <= Date.parse(row.updatedAt)).slice(0, 300);
          previous = raw;
        }
      } catch { memory = true; }
      const cutoff = Date.now() - WEEK;
      for (const state of [data.seen,data.cleared]) for (const [source,time] of Object.entries(state))
        if (time < cutoff || time > Date.now()+600000) delete state[source];
      data.rows = data.rows.filter(r => Date.parse(r.updatedAt) >= cutoff && Date.parse(r.updatedAt) <= Date.now()+600000);
      return data.rows;
    }
    const unread = () => read().filter(row => !row.read).length;
    function notify() {
      globalThis.dispatchEvent?.(new Event('inkInbox:change'));
    }
    function write() {
      if (!memory) {
        let cap = data.rows.length;
        for (;;) {
          try {
            const rows = data.rows.slice(0, cap);
            const next = JSON.stringify({ ...data, rows });
            storage.setItem(KEY, next);
            previous = next;
            data.rows = rows;
            break;
          } catch {
            if (cap <= 1) { memory = true; break; }
            truncated = true;
            cap = Math.floor(cap / 2);
          }
        }
      }
      notify();
    }
    function clear() {
      read();
      const cleared = {...data.cleared,...data.seen};
      data = {...empty(),cleared};
      truncated = false;
      memory = !storage;
      write();
      if (dialog?.open) { group = ''; confirm = false; render(); }
      return !memory;
    }
    function ingest(items, topics) {
      const saved = new Map(read().map(row => [key(row), row]));
      const batches = new Map();
      for (const item of items) {
        if (item.stale || !valid(item)) continue;
        const time = Date.parse(item.updatedAt);
        if (!Number.isFinite(time) || time < Date.now()-48*3600000 || time > Date.now()+600000 ||
            time < (data.seen[item.source] || 0) || time <= (data.cleared[item.source] || 0)) continue;
        // One snapshot per source. Never let out-of-order rows generate new events.
        let batch = batches.get(item.source);
        if (!batch || time > batch.time) {
          batch = { time, rows: [] };
          batches.set(item.source, batch);
        }
        if (time === batch.time) batch.rows.push(item);
      }
      if (!batches.size) return 0;
      let added = 0, changed = false;
      for (const [source, batch] of batches) {
        const same = data.seen[source] === batch.time;
        const base = !data.seen[source] || same;
        if (!same) changed = true;
        const updatedAt = iso(batch.time);
        data.seen[source] = batch.time;
        for (const item of batch.rows) {
          const names = topics.filter(t => matches(item.title, t.words)).map(t => t.name);
          if (!names.length) continue;
          const id = key(item), old = saved.get(id);
          if (old?.updatedAt === updatedAt && old.rank <= item.rank) {
            if (names.some(group => !old.groups.includes(group))) {
              old.groups = [...new Set([...names,...old.groups])].slice(0,100);
              changed = true;
            }
            continue;
          }
          changed = true;
          if (!old && !base) added++;
          saved.set(id, {
            source, title:item.title.trim(), url:link(item.url), rank:item.rank,
            bestRank:Math.min(old?.bestRank ?? Infinity, item.rank),
            firstSeen:old?.firstSeen || updatedAt, updatedAt,
            groups:[...new Set([...names,...(old?.groups || [])])].slice(0,100),
            baseline:old?.baseline ?? base, read:old?.read ?? base
          });
        }
      }
      if (!changed) return 0;
      data.rows = [...saved.values()].sort((a,b) => b.updatedAt.localeCompare(a.updatedAt) || a.rank-b.rank).slice(0,300);
      write();
      if (dialog?.open) render();
      return added;
    }

    function button(action, title, cls = '') {
      return '<button type="button" class="'+cls+'" data-inbox="'+action+'">'+title+'</button>';
    }
    function render() {
      const rows = read();
      const names = [...new Set(rows.flatMap(row => row.groups))];
      if (!names.includes(group)) group = '';
      const pending = rows.filter(row => !row.read).length;
      const shown = rows.filter(row => (!unreadOnly || !row.read) && (!group || row.groups.includes(group)));
      const scroll = dialog.querySelector('.ib-scroll')?.scrollTop || 0;
      const active = dialog.querySelector(':focus')?.dataset.inbox;
      dialog.innerHTML = `
        <div class="modal-head"><h2 id="ib-title">关注收件箱 <small>${pending} 条未读</small></h2>
          <button type="button" class="mini ib-close" data-inbox="close" aria-label="关闭">×</button></div>
        <p class="ib-note">记录最近 7 天内的匹配，最多 300 条。各平台首次读取作为基线，默认已读。仅在页面刷新热榜时更新。</p>
        ${memory || truncated ? '<p class="ib-warning" role="status">'+(memory ? '本机存储受限，当前更改仅在本页有效。' : '本机空间不足，已缩减保存条数。')+'</p>' : ''}
        <p class="ib-error" role="alert"></p>
        <div class="ib-tools">
          <select aria-label="按关注分组筛选" data-inbox="group"><option value="">所有分组</option>
          ${names.map(g => '<option '+(g===group?'selected':'')+' value="'+esc(g)+'">'+esc(g)+'</option>').join('')}</select>
          <label><input type="checkbox" data-inbox="unread" ${unreadOnly?'checked':''}>只看未读</label>
          ${pending ? button('all','全部已读','text') : ''}
        </div>
        <div class="ib-scroll">${shown.slice(0,limit).map(row => {
          const saved = hooks.isSaved?.(row);
          return `<article class="ib-item ${row.read?'':'ib-new'}" data-ib-key="${esc(key(row))}">
            <div class="ib-meta"><b>${esc(name(row.source))}</b> ${!row.read?'<strong>未读</strong>':row.baseline?'<span>基线</span>':''}
              ${row.groups.map(g => '<span>'+esc(g)+'</span>').join('')}</div>
            <a href="${esc(link(row.url))}" target="_blank" rel="noopener noreferrer" data-inbox="visit">${esc(row.title)} ↗</a>
            <small>首次 ${date(row.firstSeen)}　最近 ${date(row.updatedAt)}　最高第 ${row.bestRank} 名</small>
            <div class="ib-ops">${button('read',row.read?'标为未读':'标为已读','quiet')}
              ${saved?'<span>已收藏</span>':button('save','收藏')}${button('write','写稿','primary')}</div>
          </article>`;
        }).join('') || '<p class="ib-empty">'+(rows.length?'没有符合条件的记录':'还没有匹配的热点。设置关注词后刷新热榜，即可在这里查看。')+'</p>'}
        ${shown.length>limit?button('more','显示更多','ib-more'):''}</div>
        <div class="ib-foot">${confirm?
          '<span>清空所有记录并重建基线？</span>'+button('cancel','取消')+button('confirm','确认清空','danger'):
          '<small>当前 '+shown.length+' 条 · 仅保存在本机</small>'+(rows.length?button('clear','清空记录','quiet'):'')}</div>`;
      dialog.querySelector('.ib-scroll').scrollTop = scroll;
      if (['group','unread'].includes(active)) dialog.querySelector('[data-inbox="'+active+'"]').focus();
    }
    function onClick(event) {
      const el = event.target.closest('[data-inbox]');
      const action = el?.dataset.inbox;
      if (!action) return;
      if (action === 'close') return dialog.close();
      if (action === 'confirm') return clear();
      if (action === 'clear' || action === 'cancel') confirm = action === 'clear';
      if (action === 'more') limit += 30;
      if (action === 'all') { read().forEach(row => row.read = true); write(); }
      const id = el.closest('[data-ib-key]')?.dataset.ibKey;
      if (id) {
        const row = read().find(r => key(r) === id);
        if (!row) return render();
        if (action === 'save' || action === 'write') {
          const callback = action === 'save' ? hooks.onSave : hooks.onWrite;
          const fallback = (action === 'save' ? '收藏失败' : '创建稿件失败') + '，请先备份并检查本机存储空间。';
          try {
            if (!callback || callback({...row, groups:[...row.groups]}) === false) throw Error(fallback);
          } catch (error) {
            dialog.querySelector('.ib-error').textContent = error?.message || fallback;
            return;
          }
        }
        row.read = action === 'read' ? !row.read : true;
        write();
        if (action === 'visit') return setTimeout(() => { if (dialog.open) render(); }, 0);
        if (action === 'write') return dialog.close();
      }
      if (action !== 'group' && action !== 'unread') render();
    }
    function open(options = {}) {
      hooks = options;
      if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.className = 'ink-inbox';
        dialog.setAttribute('aria-labelledby','ib-title');
        document.body.append(dialog);
        dialog.addEventListener('click', onClick);
        dialog.addEventListener('change', event => {
          if (event.target.dataset.inbox === 'unread') unreadOnly = event.target.checked;
          if (event.target.dataset.inbox === 'group') group = event.target.value;
          limit = 30;
          render();
          dialog.querySelector('.ib-scroll').scrollTop = 0;
        });
      }
      group = '';
      unreadOnly = confirm = false;
      limit = 30;
      render();
      dialog.querySelector('.ib-scroll').scrollTop = 0;
      if (!dialog.open) dialog.showModal();
    }
    globalThis.addEventListener?.('storage', event => {
      if (event.key !== KEY && event.key !== null) return;
      read();
      notify();
      if (dialog?.open) render();
    });
    return { ingest, unread, open, clear };
  }
  globalThis.InkInbox = { create };
})();
