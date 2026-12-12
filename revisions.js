'use strict';
(() => {
  const KEY = 'inkrelay.revisions.v1'
  const LIMIT = 1000000
  const INTERVAL = 120000
  const platforms = new Set(['weixin', 'zhihu', 'xiaohongshu', 'smzdm', 'toutiao'])
  const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)
  function textPair(v) {
    if (typeof v.title !== 'string' || v.title.length > 2000 ||
        typeof v.body !== 'string' || v.body.length > 250000) throw Error()
    return { title: v.title, body: v.body }
  }
  function snapshot(draft, at) {
    const { selected = [], overrides = {} } = draft
    if (!Number.isSafeInteger(at) || at < 0 || !Array.isArray(selected) ||
        selected.some(id => !platforms.has(id)) || new Set(selected).size !== selected.length ||
        typeof overrides !== 'object' || Array.isArray(overrides)) throw Error()
    const copies = {}
    for (const id of Object.keys(overrides).sort()) {
      if (!platforms.has(id)) throw Error()
      copies[id] = textPair(overrides[id])
    }
    return { at, ...textPair(draft), overrides: copies, selected: [...selected] }
  }

  // Keep the newest complete entries, counting both UTF-8 and UTF-16 storage costs.
  function encode(entries) {
    const codec = new TextEncoder()
    const rows = []
    let units = KEY.length + 2
    let bytes = units
    for (const row of entries) {
      const json = JSON.stringify(row)
      const separator = rows.length ? 1 : 0
      units += json.length + separator
      bytes += codec.encode(json).byteLength + separator
      if (units * 2 > LIMIT || bytes > LIMIT) break
      rows.push(json)
    }
    if (!rows.length && entries.length) throw Error()
    return '[' + rows.join(',') + ']'
  }

  function create(storage) {
    let cache = [], previous = null
    function read() {
      const raw = storage.getItem(KEY) ?? null
      if (raw !== previous) {
        const entries = raw === null ? [] : JSON.parse(raw)
        cache = entries.map(({ id, at, ...fields }) => {
          if (!validId(id)) throw Error()
          return { id, ...snapshot(fields, at) }
        })
        previous = raw
      }
      return cache
    }
    function save(draft, force = false) {
      try {
        const { id } = draft
        if (!validId(id)) return false
        const entries = read()
        const latest = entries.find(row => row.id === id)
        const now = Date.now()
        if (latest && !force && now - latest.at < INTERVAL) return false
        const next = snapshot(draft, Math.max(now, latest ? latest.at + 1 : 0))
        const content = JSON.stringify(next)
        const same = row => content === JSON.stringify(snapshot(row, next.at))
        if (latest && same(latest)) return false
        let retained = 0
        const keep = entries.filter(row => row.id !== id || (!same(row) && ++retained < 8))
        storage.setItem(KEY, encode([{ id, ...next }, ...keep]))
        return true
      } catch { return false }
    }
    function list(id) {
      try { return read().filter(row => row.id === id).map(row => snapshot(row, row.at)) }
      catch { return [] }
    }
    function remove(id) {
      try {
        if (!validId(id)) return false
        const entries = read()
        const keep = entries.filter(row => row.id !== id)
        if (keep.length === entries.length) return true
        if (keep.length) storage.setItem(KEY, encode(keep))
        else storage.removeItem(KEY)
        return true
      } catch { return false }
    }
    function clear() {
      try {
        storage.removeItem(KEY)
        cache = []
        previous = null
        return true
      } catch { return false }
    }
    return { save, list, remove, clear }
  }
  globalThis.InkRevisions = { create }
})()
