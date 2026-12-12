(() => {
  'use strict';

  const MAX_GAP = 48 * 3600000;
  const validRank = rank => Number.isSafeInteger(rank) && rank > 0;
  const iso = time => new Date(time).toISOString();

  // Keep digits, signs, decimals and meaningful separators (C++, A/B, 2-1).
  // Do not infer that two titles about the same person describe the same event.
  function key(title) {
    if (typeof title !== 'string') return '';
    return title.normalize('NFKC').toLowerCase()
      .replace(/[\s\u200b\u200c\u200d\ufeff“”‘’「」『』《》【】"。!?、,，]/gu, '')
      .replace(/^#(.+)#$/u, '$1').replace(/\.$/u, '');
  }

  function index(items) {
    const byTitle = new Map();
    for (const item of items) {
      const id = key(item.title);
      if (id) byTitle.set(id, byTitle.has(id) ? null : item);
    }
    return byTitle;
  }

  // Older clients cached just title, url, rank, heat. The board timestamp gives
  // us one actual observation for those entries, even without a history array.
  function observations(item, time) {
    const points = new Map();
    for (const point of Array.isArray(item.history) ? item.history : []) {
      const stamp = Date.parse(point?.time);
      if (stamp < time && validRank(point.rank)) points.set(stamp, point.rank);
    }
    points.set(time, item.rank);
    const ordered = [...points].sort((a, b) => a[0] - b[0]);
    const first = Date.parse(item.firstSeen);
    return {
      firstSeen: iso(first < ordered[0][0] ? first : ordered[0][0]),
      history: ordered.slice(-12).map(([stamp, rank]) => ({ time: iso(stamp), rank }))
    };
  }

  function next(previous, board) {
    const before = Date.parse(previous?.updatedAt);
    const current = Date.parse(board?.updatedAt);
    if (!Number.isFinite(current) || !Array.isArray(board.items)) throw new Error('缺少榜单或采集时间');
    const hasPrior = Number.isFinite(before) && Array.isArray(previous.items) && previous.items.length > 0;
    if (hasPrior && current <= before) {
      // Ignore retries and out-of-order responses. Do not erase the last observed move.
      if (previous.items.every(row => Array.isArray(row.history) && row.history.length)) return previous;
      return next(null, previous);
    }

    const comparable = hasPrior && !previous.stale && !board.stale && current - before <= MAX_GAP;
    const prior = comparable ? index(previous.items) : new Map();
    const present = index(board.items);
    const updatedAt = iso(current);
    const items = board.items.map(row => {
      const id = key(row.title);
      const unique = Boolean(present.get(id)) && validRank(row.rank);
      const old = unique && prior.get(id);
      const matched = old && validRank(old.rank);
      const points = matched ? observations(old, before) : { history: [], firstSeen: updatedAt };
      return {
        ...row,
        delta: matched ? old.rank - row.rank : null,
        isNew: comparable && unique && !prior.has(id),
        firstSeen: points.firstSeen,
        history: [...points.history.slice(-11), { time: updatedAt, rank: row.rank }]
      };
    });
    return { ...board, updatedAt, items, comparedAt: comparable ? iso(before) : null };
  }

  function lastTime(item) {
    const stamp = item.updatedAt ?? item.history?.at(-1)?.time ?? item.at ?? item.firstSeen;
    const time = typeof stamp === 'number' ? stamp : Date.parse(stamp);
    return Number.isFinite(time) ? time : 0;
  }

  const latest = (a, b) => lastTime(b) - lastTime(a) || a.rank - b.rank;

  // Cross-platform grouping alone allows elaborated headlines. Require a shared
  // ending, compatible numbers and substantial phrase overlap on BOTH sides.
  // A conflicting claim, forecast, denial or a short headline needs an exact match.
  function phrases(id) {
    if (id.length < 8 || id.length > 80 || !/\p{Script=Han}/u.test(id) ||
        /不实|否认|辟谣|没|未|不会|不再|并非|造谣|谣言|吗$|是否|能否|传言|网传|或将|疑似|回应|澄清|反转|禁止|拒绝/.test(id)) return null;
    const pairs = new Set();
    for (let i = 1; i < id.length; i++) pairs.add(id.slice(i - 1, i + 1));
    return { id, pairs, numbers: (id.match(/\d+(?:\.\d+)?/g) || []).join('/') };
  }

  function close(a, b) {
    if (a.numbers !== b.numbers) return false;
    const [shorter, longer] = a.id.length < b.id.length ? [a.id, b.id] : [b.id, a.id];
    if (longer.length > shorter.length * 1.8) return false;
    if (a.id.slice(-4) !== b.id.slice(-4) && a.id.slice(0, 3) !== b.id.slice(0, 3)) return false;
    for (const char of shorter) if (!longer.includes(char)) return false;
    let overlap = 0;
    for (const phrase of a.pairs) if (b.pairs.has(phrase)) overlap++;
    return overlap >= Math.max(6, Math.min(a.pairs.size, b.pairs.size) * 0.75,
      Math.max(a.pairs.size, b.pairs.size) * 0.45);
  }

  function groups(items) {
    const topics = new Map();
    for (const item of items) {
      const id = key(item.title);
      if (!item.source || item.stale || !validRank(item.rank) || !/[\p{L}\p{N}]/u.test(id)) continue;
      if (!topics.has(id)) topics.set(id, new Map());
      const sources = topics.get(id);
      const existing = sources.get(item.source);
      if (!existing || latest(item, existing) < 0) sources.set(item.source, item);
    }
    const buckets = new Map();
    const clusters = [];
    for (const [id, sources] of topics) {
      const info = phrases(id);
      if (!info) { clusters.push({ sources }); continue; }
      // The suffix index keeps typing and filtering cheap. Require all pairs
      // within a cluster to match, so a third headline cannot bridge two events.
      const suffix = id.slice(-3);
      if (!buckets.has(suffix)) buckets.set(suffix, []);
      const bucket = buckets.get(suffix);
      const match = bucket.find(cluster =>
        ![...sources.keys()].some(source => cluster.sources.has(source)) &&
        cluster.members.every(other => close(info, other)));
      if (match) {
        match.members.push(info);
        for (const [source, item] of sources) match.sources.set(source, item);
      } else {
        const cluster = { sources, members: [info] };
        bucket.push(cluster);
        clusters.push(cluster);
      }
    }
    const results = [];
    for (const { sources } of clusters) {
      if (sources.size < 2) continue;
      const rows = [...sources.values()].sort(latest);
      const time = lastTime(rows[0]);
      const recent = rows.filter(row => !lastTime(row) || time - lastTime(row) <= MAX_GAP);
      if (recent.length > 1) results.push({ title: recent[0].title, items: recent });
    }
    return results.sort((a, b) => lastTime(b.items[0]) - lastTime(a.items[0]) ||
      b.items.length - a.items.length || a.items[0].rank - b.items[0].rank);
  }

  globalThis.InkTrend = { next, groups };
})();
