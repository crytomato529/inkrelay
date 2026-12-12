import test from 'node:test';
import assert from 'node:assert/strict';
import '../feeds.js';

const { load, sources } = globalThis.InkFeeds;
const now = new Date().toISOString();
const row = { title: '标题', rank: 3, url: 'https://s.weibo.com/weibo?q=demo', hot: 23500 };
const live = (platform, items, stamp = now) => ({ platform, ok: true, fetched_at: stamp, items });

function mockFetch(t, respond) {
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    const payload = respond(url);
    return new Response(typeof payload === 'string' ? payload : JSON.stringify(payload));
  });
}

test('hourly seed archives use UTC+8 and isolate failed platforms', async t => {
  const epoch=Date.parse('2026-12-12T16:05:00Z')
  t.mock.method(Date,'now',()=>epoch)
  mockFetch(t,url=>{
    assert.equal(url,'https://raw.githubusercontent.com/solarhell/hot-search-crawler/master/data/2026-12-12/23.json')
    return {boards:[live('weibo',[row],'2026-12-12T23:24:00+08:00'),live('douyin',[row],'invalid')]}
  })
  const data=await InkFeeds.archive(1)
  assert.deepEqual(Object.keys(data),['weibo'])
  assert.equal(data.weibo.items[0].rank,3)
  await assert.rejects(InkFeeds.archive(0),/未知归档/)
})

test('one shared document, stable rank order, strict source URLs', async t => {
  const request = mockFetch(t, () => ({ boards: [
    live('weibo', [
      row, row, { ...row, rank: 1, title: '第一' },
      { ...row, rank: 2, url: 'javascript:alert(0)' },
      { ...row, rank: 4, url: 'https://s.weibo.com.example.org/' },
      { ...row, rank: 5, url: 'https://user@s.weibo.com/' },
      { ...row, rank: 6, title: ' ' }
    ]),
    live('xiaohongshu', [{ ...row, url: 'https://www.xiaohongshu.com/search_result?keyword=demo' }]),
    live('douyin', [{ ...row, url: 'https://www.douyin.com/search/demo' }])
  ] }));
  const [weibo, xhs, douyin] = await Promise.all(['weibo', 'xiaohongshu', 'douyin'].map(load));
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(weibo.items.map(item => item.rank), [1, 3]);
  assert.equal(weibo.items[1].heat, '2.4万');
  assert.equal(xhs.updatedAt, now);
  assert.equal(douyin.items.length, 1);
  await assert.rejects(load('constructor'), /未知榜单/);
});

test('reject missing, stale and invalid upstream dates instead of substituting fetch time', async t => {
  let stamp = new Date(Date.now() - 49 * 3600000).toISOString();
  mockFetch(t, () => ({ boards: [live('xiaohongshu', [row], stamp)] }));
  await assert.rejects(load('xiaohongshu'), /48 小时/);
  stamp = 'broken';
  await assert.rejects(load('xiaohongshu'), /时间无效/);
  stamp = null;
  await assert.rejects(load('xiaohongshu'), /时间无效/);
});

test('secondary provider preserves original upstream time and rejects stale boards', async t => {
  mockFetch(t, url => url.endsWith('latest.json') ? { boards: [] } : { platforms: {
    weibo: { status: 'success', updatedAt: now, items: [row] },
    bilibili: { status: 'success', stale: true, updatedAt: now, items: [] }
  } });
  assert.equal((await load('weibo')).updatedAt, now);
  await assert.rejects(load('bilibili'), /暂不可用/);
});

test('daily history keeps only latest observations and original Zhihu ranks', async t => {
  const local = new Date(Date.now() + 8 * 3600000).toISOString();
  const date = local.slice(0, 10);
  const time = local.slice(0, 19).replace('T', ' ') + ' +0800';
  const current = {
    title: '问题', latest_rank: 8, url: 'https://www.zhihu.com/question/1234',
    last_seen: time, latest_heat_value: 60000
  };
  mockFetch(t, url => {
    if (url.endsWith('/hot.json')) return { updated: now, sources: [{ key: 'zhihu', ok: false }] };
    if (url.endsWith('README.md')) return '更新时间：' + time;
    assert.ok(url.endsWith('hot-question-' + date + '.json'));
    return { updated_at: time, items: [current, { ...current, last_seen: 'old', latest_rank: 1 }] };
  });
  const board = await load('zhihu');
  assert.deepEqual(board.items.map(item => item.rank), [8]);
  assert.equal(board.items[0].heat, '6万');
  assert.ok(board.dateLabel.endsWith(local.slice(11, 16)));
});

test('one shared snapshot loads eight boards, preserving row identity, exact IDs and search ranking', async t => {
  const topics = [
    ['toutiao', 'www.toutiao.com/trending/9876543210987654321/'],
    ['36kr', '36kr.com/p/9876543210987654321'],
    ['sspai', 'sspai.com/post/1212'],
    ['juejin', 'juejin.cn/post/9876543210987654321'],
    ['v2ex', 'www.v2ex.com/t/3245'],
    ['bilibili-hot', 'search.bilibili.com/all?keyword=sample'],
    ['baidu', 'www.baidu.com/s?wd=sample'],
    ['zhihu', 'www.zhihu.com/question/1212']
  ];
  const request = mockFetch(t, url => {
    assert.equal(url, 'https://raw.githubusercontent.com/xhjxhjcn/hot/main/data/hot.json');
    return { updated: now, sources: [
      { key: 'bilibili', ok: true, items: [{ title: '视频榜', url: 'https://www.bilibili.com/video/123' }] },
      ...topics.map(([key, path]) => ({ key, ok: true, items: [
        { title: '无效项', url: 'javascript:alert(0)' },
        { title: key, hot: 12345, url: 'https://' + path + (path.includes('?') ? '' : '?tracking=123#jump') }
      ] }))
    ] };
  });
  const results = await Promise.all(topics.map(([key]) => load(key.replace('-hot', ''))));
  assert.equal(request.mock.callCount(), 1);
  results.forEach((result, index) => {
    const [key, path] = topics[index];
    assert.equal(result.updatedAt, now);
    assert.deepEqual(result.items, [{ title: key, url: 'https://' + path, rank: 2, heat: '1.2万' }]);
  });
});

test('technology feeds reject wrong paths, missing dates, repeated links and stale entries', async t => {
  let updated = now;
  let stale = false;
  mockFetch(t, () => ({ updated, sources: [{ key: 'sspai', ok: true, stale, items: [
    { title: '主页', url: 'https://sspai.com/' },
    { title: '跳转', url: 'https://sspai.com/redirect?url=https://example.org/' },
    { title: '其他平台', url: 'https://juejin.cn/post/123' },
    { title: '文章', url: 'https://sspai.com/post/123' },
    { title: '重复', url: 'https://sspai.com/post/123?tracking=123' }
  ] }] }));
  const { items } = await load('sspai');
  assert.deepEqual(items, [{ title: '文章', rank: 4, url: 'https://sspai.com/post/123' }]);
  updated = null;
  await assert.rejects(load('sspai'), /时间无效/);
  updated = now;
  stale = true;
  await assert.rejects(load('sspai'), /暂未提供/);
  await assert.rejects(load('toutiao'), /暂未提供/);
});

test('a shared failure still allows independent fallback and later retry', async t => {
  let outage = true;
  const request = mockFetch(t, url => {
    if (url.endsWith('/hot.json')) {
      if (outage) throw new Error('offline');
      return { updated: now, sources: [{ ok: true, key: 'v2ex',
        items: [{ title: 'Recovered', url: 'https://www.v2ex.com/t/1234' }] }] };
    }
    assert.ok(url.endsWith('/rankings.json'));
    return { platforms: { bilibili: { status: 'success', updatedAt: now, items: [
      { title: 'No search', url: 'https://search.bilibili.com/', rank: 1 },
      { title: 'A & B', url: 'https://search.bilibili.com/all?keyword=A+%26+B&other=1', rank: 2 }
    ] } } };
  });
  const [shared, fallback] = await Promise.allSettled([load('v2ex'), load('bilibili')]);
  assert.equal(request.mock.callCount(), 2);
  assert.equal(shared.status, 'rejected');
  assert.equal(fallback.status, 'fulfilled');
  assert.deepEqual(fallback.value.items, [
    { title: 'A & B', url: 'https://search.bilibili.com/all?keyword=A%20%26%20B', rank: 2 }
  ]);
  outage = false;
  assert.equal((await load('v2ex')).items[0].title, 'Recovered');
  assert.equal(request.mock.callCount(), 3);
});

test('Baidu search links are topic-specific and GitHub uses the UTC archive date', async t => {
  const time = new Date(Date.now() - 24 * 3600000);
  mockFetch(t, url => url.endsWith('latest.json') ? {
    capturedAt: now, lists: [{ category: 'hot-search', sourceName: '百度',
      items: [{ title: 'A&B #1', rank: 2, metric: '30万' }] }]
  } : { pubDate: time.toUTCString(), items: [
    { title: 'example / repo', url: 'https://github.com/example/repo', stars: 172 }
  ] });
  const baidu = await load('baidu');
  assert.equal(new URL(baidu.items[0].url).searchParams.get('wd'), 'A&B #1');
  const github = await load('github');
  assert.equal(github.items[0].title, 'example/repo');
  assert.equal(github.items[0].heat, '172 ★');
  assert.equal(github.dateLabel, (time.getUTCMonth()+1) + '月' + time.getUTCDate() + '日 日榜 (UTC)');
});

test('live public feeds support cross-origin reads', { skip: !process.env.INK_FEEDS_LIVE }, async t => {
  const original = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const response = await original(url, { ...options, headers: { Origin: 'https://example.github.io' } });
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    return response;
  });
  await Promise.all(sources.map(async ({ id }) => {
    const result = await load(id);
    assert.ok(result.items.length > 0);
    t.diagnostic([id, result.dateLabel, result.items.length].join(' '));
  }));
});
