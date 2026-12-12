import test from 'node:test'
import assert from 'node:assert/strict'
import '../revisions.js'

const { create } = globalThis.InkRevisions
function memory() {
  const data = new Map()
  return {
    data, getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key)
  }
}
const draft = (id = 'a') => ({
  id, at: 123, title: '长文', body: '第一段', selected: ['zhihu', 'weixin'],
  overrides: { zhihu: { title: '知乎版', body: '不同正文' } },
  source: { url: 'https://example.org' }
})

test('detached snapshots contain only restorable fields and respect the 2 minute boundary', () => {
  const storage = memory(), history = create(storage), d = draft()
  const now = Date.now
  let time = 10000
  Date.now = () => time
  try {
    assert.equal(history.save(d), true)
    d.body = '第二段'
    d.overrides.zhihu.body = '新版本'
    d.selected.pop()
    time += 119999
    assert.equal(history.save(d), false)
    assert.equal(history.save(draft('b')), true)
    time++
    assert.equal(history.save(d), true)
    const rows = history.list('a')
    const { title, body, selected, overrides } = draft()
    assert.deepEqual(rows[1], { at: 10000, title, body, selected, overrides })
    assert.equal(rows[0].body, d.body)
    rows[0].overrides.zhihu.body = '修改副本'
    rows[0].selected.push('weixin')
    assert.deepEqual(history.list('a')[0], { at: time, title, body: d.body, selected: d.selected, overrides: d.overrides })
    assert.equal(create(storage).list('a').length, 2)
  } finally { Date.now = now }
})

test('forced saves skip duplicates, retain platform-only edits and cap each draft separately', () => {
  const storage = memory(), a = create(storage), b = create(storage), d = draft()
  assert.ok(a.save(d))
  assert.equal(a.save(d, true), false)
  assert.ok(b.save(draft('b')))
  d.overrides.zhihu.body = '新版'
  assert.ok(a.save(d, true))
  d.selected = []
  assert.ok(a.save(d, true))
  assert.equal(a.list('a').length, 3)
  for (let i = 0; i < 10; i++) assert.ok(a.save({ ...d, title: String(i) }, true))
  assert.ok(a.save({ ...d, title: '6' }, true))
  assert.deepEqual(b.list('a').map(v => v.title), ['6','9','8','7','5','4','3','2'])
  storage.setItem('inkrelay.store.v1', '保留')
  assert.ok(b.remove('a'))
  assert.deepEqual(a.list('a'), [])
  assert.equal(a.list('b').length, 1)
  assert.ok(a.clear())
  assert.deepEqual(b.list('b'), [])
  assert.equal(storage.getItem('inkrelay.store.v1'), '保留')
})

test('newest entries survive global pruning and oversized writes leave prior snapshots intact', () => {
  for (const char of ['字', 'x']) {
    const storage = memory(), history = create(storage)
    for (let i = 0; i < 10; i++) {
      assert.ok(history.save({ ...draft(String(i)), body: char.repeat(150000) }))
    }
    const [[key, json]] = storage.data
    assert.ok(Buffer.byteLength(key + json) <= 1000000)
    assert.ok(2 * (key + json).length <= 1000000)
    assert.ok(history.list('9').length)
    assert.deepEqual(history.list('0'), [])
    const huge = { title: '', body: char.repeat(250000) }
    assert.equal(history.save({ ...draft(), ...huge, overrides: { weixin: huge } }), false)
    assert.equal(storage.getItem(key), json)
  }
})

test('storage failure and damaged data never interrupt editing', () => {
  const storage = memory(), history = create(storage)
  history.save(draft())
  const [key] = storage.data.keys()
  storage.setItem(key, '{')
  assert.deepEqual(history.list('a'), [])
  assert.equal(history.save(draft()), false)
  assert.equal(storage.getItem(key), '{')
  assert.ok(history.clear())
  assert.ok(history.save(draft()))
  storage.setItem = () => { throw Error('quota') }
  assert.equal(history.save({ ...draft(), title: '失败' }, true), false)
  assert.equal(history.list('a')[0].title, '长文')
  const missing = create(null)
  assert.equal(missing.save(draft()), false)
  assert.deepEqual(missing.list('a'), [])
  assert.equal(missing.remove('a'), false)
  assert.equal(missing.clear(), false)
})
