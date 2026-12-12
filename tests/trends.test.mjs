import test from 'node:test';
import assert from 'node:assert/strict';
import '../trends.js';

const { next, groups } = globalThis.InkTrend;
const time = hour => new Date(Date.UTC(2026, 10, 1, hour)).toISOString();
const entry = (title, rank) => ({ title, rank, url: 'https://example.org/' + rank });
const board = (hour, ...rows) => ({
  updatedAt: time(hour), dateLabel: '第' + hour + '小时', items: rows.map(([title, rank]) => entry(title, rank))
});

test('first observation creates a baseline, never a new-topic event', () => {
  const raw = board(0, ['测试', 7]);
  const result = next(undefined, raw);
  assert.equal(result.comparedAt, null);
  assert.deepEqual(result.items[0], {
    ...entry('测试', 7), delta: null, isNew: false, firstSeen: time(0),
    history: [{ time: time(0), rank: 7 }]
  });
  assert.deepEqual(raw, board(0, ['测试', 7]));
});

test('legacy cache matches normalized titles across changed URLs and ranks', () => {
  const raw = board(0, ['#ＡＩ 发布#', 9], ['下降', 2], ['持平', 6], ['离开', 4]);
  const result = next(raw, board(1, ['ai发布！', 1], ['下降', 5], ['持平', 6], ['新增', 9]));
  assert.equal(result.comparedAt, time(0));
  assert.deepEqual(result.items.map(i => i.delta), [8, -3, 0, null]);
  assert.deepEqual(result.items.map(i => i.isNew), [false, false, false, true]);
  assert.deepEqual(result.items[0].history, [{ time: time(0), rank: 9 }, { time: time(1), rank: 1 }]);
  assert.equal(result.items[3].firstSeen, time(1));
});

test('repeated and out-of-order reads preserve the last real observation', () => {
  const raw = board(0, ['原题', 5]);
  const newer = board(2, ['原题', 1], ['新增', 4]);
  const result = next(raw, newer);
  assert.deepEqual(next(result, newer), result);
  assert.deepEqual(next(result, board(1, ['迟到的题目', 1])), result);
  assert.deepEqual(next(raw, raw), next(null, raw));
});

test('stale snapshots, invalid cache dates, empty caches and long gaps reset comparisons', () => {
  const raw = board(0, ['原题', 1]);
  const newer = board(1, ['新项', 3]);
  for (const [a, b] of [
    [{ ...raw, stale: true }, newer], [raw, { ...newer, stale: true }],
    [{ ...raw, updatedAt: 'bad' }, newer], [board(0), newer], [raw, board(49, ['刷新', 2])]
  ]) {
    const result = next(a, b);
    assert.equal(result.comparedAt, null);
    assert.equal(result.items[0].delta, null);
    assert.equal(result.items[0].isNew, false);
  }
});

test('history is capped at 12 real observations and retains first seen time', () => {
  let result;
  for (let i = 0; i < 25; i++) result = next(result, board(i, ['跟踪主题', i + 1]));
  const [item] = result.items;
  assert.equal(item.firstSeen, time(0));
  assert.equal(item.history.length, 12);
  assert.deepEqual(item.history[0], { time: time(13), rank: 14 });
  assert.deepEqual(item.history.at(-1), { time: time(24), rank: 25 });
});

test('ambiguous titles do not create an invented comparison', () => {
  const a = board(0, ['同名', 1], ['同名!', 2]);
  const b = board(1, ['同名', 3]);
  assert.equal(next(a, b).items[0].delta, null);
  assert.equal(next(a, b).items[0].isNew, false);
});

test('same-topic groups require separate sources and prioritize recent snapshots', () => {
  const topic = (source, title, rank, hour) => ({ source, ...entry(title, rank), updatedAt: time(hour) });
  const rows = [
    topic('a', '旧话题', 1, 1), topic('b', '旧话题', 2, 1),
    topic('a', 'ＡＩ 新品发布', 11, 2), topic('a', 'AI新品发布', 12, 3),
    { source: 'b', ...entry('#ai新品发布#', 9), history: [{ time: time(4), rank: 9 }] },
    topic('b', '重复', 1, 1), topic('b', '重复', 2, 1),
    topic('a', '比赛 2-1', 5, 2), topic('b', '比赛 1-2', 6, 2),
    topic('a', '新品发布', 7, 2), topic('b', '新品发布推迟', 8, 2),
    topic('a', '跨期', 3, 0), topic('b', '跨期', 3, 50),
    { ...topic('c', '旧话题', 3, 5), stale: true }
  ];
  const found = groups(rows);
  assert.deepEqual(found.map(group => group.title), ['#ai新品发布#', '旧话题']);
  assert.deepEqual(found[0].items.map(item => item.rank), [9, 12]);
  assert.equal(found[1].items.length, 2);
  assert.equal(groups([{ ...entry('同题', 3), source: 'a' }, { ...entry('同题', 8), source: 'b' }]).length, 1);
});

test('cross-source comparisons tolerate extra context but ranking uses exact normalized titles', () => {
  const pair = (a, b) => groups([
    { ...entry(a, 5), source: 'a' }, { ...entry(b, 1), source: 'b' }
  ]);
  const short = '某歌手演唱会取消';
  const long = '某歌手突发不适成都演唱会取消';
  assert.equal(pair(short, long).length, 1);
  assert.equal(pair('小明和小红WTT混双夺冠', '小红和小明混双夺冠').length, 1);
  assert.equal(pair('某公司宣布上线新产品', '某公司宣布下线新产品').length, 0);
  assert.equal(pair('张小明王小红WTT混双夺冠', '王小红张小明混双夺冠').length, 1);
  assert.equal(pair('现场已有12人完成比赛', '现场已有20人完成比赛').length, 0);
  assert.equal(pair('歌手团队确认演唱会取消', '歌手团队否认演唱会取消').length, 0);
  assert.equal(pair('地铁明日恢复正常运营', '地铁明日是否恢复正常运营').length, 0);
  assert.equal(pair('年度大会时间确定', '年度大会圆满落幕').length, 0);
  assert.equal(next(board(0, [short, 5]), board(1, [long, 1])).items[0].delta, null);
});
