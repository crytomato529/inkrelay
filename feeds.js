// Public snapshots only. Requests never include account credentials, drafts or watch terms.
(() => {
  'use strict';
  const sources = [
    { id: 'weibo', name: '微博', color: '#df492c' },
    { id: 'xiaohongshu', name: '小红书', color: '#e5294a' },
    { id: 'douyin', name: '抖音', color: '#202331' },
    { id: 'zhihu', name: '知乎', color: '#1670d6' },
    { id: 'bilibili', name: 'B站', color: '#ce4678' },
    { id: 'baidu', name: '百度', color: '#3f50d2' },
    { id: 'github', name: 'GitHub', color: '#263638' },
    { id: 'toutiao', name: '今日头条', color: '#d73432' },
    { id: '36kr', name: '36氪', color: '#1268ae' },
    { id: 'sspai', name: '少数派', color: '#c3362e' },
    { id: 'juejin', name: '掘金', color: '#1b69de' },
    { id: 'v2ex', name: 'V2EX', color: '#59636d' }
  ];
  const raw = 'https://raw.githubusercontent.com/';
  const live = 'https://solarhell.github.io/hot-search-crawler/latest.json';
  const ranks = raw + 'Atikou/NewsLive/main/data/rankings.json';
  const questions = raw + 'coderyjc/zhihu-hot-hub/main/';
  const baidu = raw + 'chenyuhang77m-eng/top-rank-tracker/main/data/latest.json';
  const github = raw + 'hanishrao/trending-collection/main/api/daily/all.json';
  const hot = raw + 'xhjxhjcn/hot/main/data/hot.json';
  const hosts = {
    weibo: 's.weibo.com',
    xiaohongshu: 'www.xiaohongshu.com',
    douyin: 'www.douyin.com',
    zhihu: 'www.zhihu.com',
    bilibili: 'search.bilibili.com',
    baidu: 'www.baidu.com',
    github: 'github.com',
    toutiao: 'www.toutiao.com',
    '36kr': '36kr.com',
    sspai: 'sspai.com',
    juejin: 'juejin.cn',
    v2ex: 'www.v2ex.com'
  };
  // A title must point to a specific item. Avoid homepages and redirects, and
  // strip per-fetch tracking parameters without converting long IDs to numbers.
  const itemPaths = {
    zhihu: /^\/question\/\d+\/?$/,
    toutiao: /^\/(?:trending|article)\/\d+\/?$/,
    '36kr': /^\/p\/\d+\/?$/,
    sspai: /^\/post\/\d+\/?$/,
    juejin: /^\/post\/\d+\/?$/,
    v2ex: /^\/t\/\d+\/?$/
  };
  const searches = {
    bilibili: ['/all', 'keyword'],
    baidu: ['/s', 'wd']
  };

  // A simultaneous refresh of all boards shares a single request per document.
  const pending = new Map();
  function read(url) {
    if (pending.has(url)) return pending.get(url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const request = fetch(url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: controller.signal
    }).then(response => {
      if (!response.ok) throw new Error('上游服务返回 ' + response.status);
      return url.endsWith('.md') ? response.text() : response.json();
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(url);
    });
    pending.set(url, request);
    return request;
  }

  function heat(value) {
    if (!Number.isFinite(value) || value <= 0) return '';
    return value >= 10000 ? (Math.round(value / 1000) / 10) + '万' : String(value);
  }

  function board(id, stamp, rows, daily = false) {
    // The live provider exposes nanoseconds. Use portable ISO millisecond precision.
    const time = typeof stamp === 'string' ? Date.parse(stamp.replace(/(\.\d{3})\d+/, '$1')) : NaN;
    if (!Number.isFinite(time) || time > Date.now() + 600000) throw new Error('榜单时间无效');
    if (Date.now() - time > 48 * 3600000) throw new Error('上游榜单已超过 48 小时未更新');
    const items = [];
    const seen = new Set();
    const links = new Set();
    for (const row of rows) {
      if (typeof row?.title !== 'string' || !row.title.trim() || row.title.length > 500) continue;
      if (!Number.isSafeInteger(row.rank) || row.rank <= 0 || seen.has(row.rank)) continue;
      let url;
      try { url = new URL(row.url); } catch { continue; }
      if (url.origin !== 'https://' + hosts[id] || url.username || url.password) continue;
      if (itemPaths[id]) {
        if (!itemPaths[id].test(url.pathname)) continue;
        url.search = '';
        url.hash = '';
        if (links.has(url.href)) continue;
        links.add(url.href);
      }
      if (searches[id]) {
        const [path, term] = searches[id];
        const keyword = url.searchParams.get(term);
        if (url.pathname !== path || !keyword?.trim()) continue;
        url.search = '?' + term + '=' + encodeURIComponent(keyword);
        url.hash = '';
      }
      const entry = { title: row.title.trim(), url: url.href, rank: row.rank };
      const label = row.heat ?? heat(row.hot);
      if (typeof label === 'string' && label && label.length < 32) entry.heat = label;
      items.push(entry);
      seen.add(row.rank);
    }
    if (!items.length) throw new Error('暂时没有可用榜单');
    items.sort((a, b) => a.rank - b.rank);
    const local = new Date(time + (daily ? 0 : 8 * 3600000)).toISOString();
    const dateLabel = Number(local.slice(5, 7)) + '月' + Number(local.slice(8, 10)) + '日 ' +
      (daily ? '日榜 (UTC)' : local.slice(11, 16));
    return { items, updatedAt: new Date(time).toISOString(), dateLabel };
  }

  async function snapshot(id) {
    const data = await read(hot);
    // Bilibili has separate video and search charts. Keep the search ranking.
    const key = id === 'bilibili' ? 'bilibili-hot' : id;
    const list = data.sources?.find(s => s.key === key);
    if (data.stale || list?.ok !== true || list.stale || !Array.isArray(list.items)) {
      throw new Error('上游暂未提供该榜单');
    }
    const rows = list.items.map((item, index) => ({
      title: item?.title, url: item?.url, hot: item?.hot, rank: item?.rank ?? index + 1
    }));
    return board(id, data.updated, rows);
  }

  async function load(id) {
    if (!sources.some(source => source.id === id)) throw new Error('未知榜单');
    if (['zhihu', 'baidu', 'bilibili'].includes(id)) {
      // Prefer the half-hour collection. Each board also has its own archive.
      try { return await snapshot(id); } catch { /* try the independent source below */ }
    } else if (itemPaths[id]) return snapshot(id);
    if (id === 'github') {
      const data = await read(github);
      return board(id, data.pubDate, data.items.map((row, index) => ({
        title: row.title?.replace(' / ', '/'), url: row.url, rank: index + 1,
        heat: Number.isSafeInteger(row.stars) && row.stars > 0 ? heat(row.stars) + ' ★' : ''
      })), true);
    }
    if (id === 'baidu') {
      const data = await read(baidu);
      const list = data.lists.find(row => row.sourceName === '百度' && row.category === 'hot-search');
      if (!list) throw new Error('百度榜单暂缺');
      // Some upstream rows link to the whole board. Generate a direct search for each topic.
      return board(id, data.capturedAt, list.items.map(row => ({
        title: row.title, rank: row.rank, heat: row.metric,
        url: 'https://www.baidu.com/s?wd=' + encodeURIComponent(row.title)
      })));
    }
    if (id === 'zhihu') {
      // The index points to the most recent available date, even before today's first run.
      const index = await read(questions + 'README.md');
      const date = /更新时间：(\d{4}-\d{2}-\d{2}) /.exec(index)?.[1];
      if (!date) throw new Error('知乎榜单暂缺');
      const data = await read(questions + 'raw/hot-question-' + date + '.json');
      const stamp = data.updated_at.replace(' ', 'T').replace(' +0800', '+08:00');
      return board(id, stamp, data.items
        .filter(row => row.last_seen === data.updated_at)
        .map(row => ({ title: row.title, url: row.url, rank: row.latest_rank, hot: row.latest_heat_value })));
    }
    if (id !== 'bilibili') {
      try {
        const data = await read(live);
        const list = data.boards.find(row => row.platform === id && row.ok);
        if (!list) throw new Error('上游暂未提供该榜单');
        return board(id, list.fetched_at, list.items);
      } catch (error) {
        if (id === 'xiaohongshu') throw error;
        // NewsLive also carries Weibo and Douyin.
      }
    }
    const data = await read(ranks);
    const list = data.platforms[id];
    if (list?.status !== 'success' || list.stale) throw new Error('上游榜单暂不可用');
    return board(id, list.updatedAt, list.items);
  }

  // The three live boards have public hourly archives. Use these on cold starts only.
  async function archive(hoursBack) {
    if(![1,2,3].includes(hoursBack)) throw Error('未知归档时段')
    const hour = new Date(Date.now()+(8-hoursBack)*3600000).toISOString()
    const url=raw+'solarhell/hot-search-crawler/master/data/'+hour.slice(0,10)+'/'+hour.slice(11,13)+'.json'
    const data=await read(url)
    const out={}
    for(const v of data.boards) {
      if(!v.ok||!['weibo','xiaohongshu','douyin'].includes(v.platform)) continue
      try {out[v.platform]=board(v.platform,v.fetched_at,v.items)} catch {}
    }
    return out
  }
  globalThis.InkFeeds = { sources, load, archive };
})();
