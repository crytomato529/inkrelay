import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8')
const source = await read('sw.js')
function worker(base, broken = false) {
  const listeners = {}
  const seen = { deleted: [], ready: false, assets: [] }
  const prefix = 'inkrelay-shell:' + base + ':'
  const env = {
    URL, Request, Response, AbortController, setTimeout, clearTimeout,
    self: {
      registration: { scope: base },
      location: { href: base + 'sw.js?v=9' },
      addEventListener: (name, fn) => { listeners[name] = fn },
      skipWaiting() { seen.ready = true },
      clients: { claim() { seen.claimed = true } }
    },
    caches: {
      async open(name) {
        seen.name = name
        return { async addAll(requests) {
          if (broken) throw Error('incomplete')
          seen.assets = Array.from(requests, req => req.url)
        } }
      },
      async keys() { return [prefix + 'old', seen.name, 'elsewhere', 'inkrelay-shell:https://example.org/blog/:old'] },
      async delete(key) { seen.deleted.push(key) },
      async match(url, options) { assert.equal(options.cacheName, seen.name); return new Response(url) }
    },
    async fetch(req) {
      if (seen.offline) throw Error('offline')
      return new Response('online:' + req.url, {
        status: seen.status || 200, headers: { 'content-type': seen.type || 'text/plain' }
      })
    }
  }
  runInNewContext(source, env)
  const dispatch = (name, request) => {
    let result
    const capture = task => { result = task }
    listeners[name]({ request, waitUntil: capture, respondWith: capture })
    return result
  }
  return { seen, dispatch, load: (path, options) => dispatch('fetch', new Request(new URL(path, base), options)) }
}

for (const base of ['http://127.0.0.1:8174/', 'https://example.org/inkrelay/']) {
  test('offline assets and scope at ' + base, async () => {
    const { seen, dispatch, load } = worker(base)
    await dispatch('install')
    assert.ok(seen.ready && seen.name.endsWith('-9'))
    const html = await read('index.html')
    const manifest = JSON.parse(await read('manifest.webmanifest'))
    assert.equal(new URL(manifest.start_url, base).href, base)
    assert.equal(new URL(manifest.scope, base).href, base)
    const links = [...html.matchAll(/(?:src|href)="(\.\/[^"?]+)/g)].map(m => m[1])
    for (const file of [...links, ...manifest.icons.map(icon => icon.src), 'range.svg', 'index.html']) {
      assert.ok(seen.assets.includes(new URL(file, base).href), file)
    }
    assert.ok(seen.assets.every(url => url.startsWith(base) && !url.includes('?')))
    await dispatch('activate')
    assert.ok(seen.claimed)
    assert.deepEqual(seen.deleted, ['inkrelay-shell:' + base + ':old'])
    assert.equal(await (await load('app.js?v=4')).text(), 'online:' + base + 'app.js?v=4')
    seen.type = 'text/html; charset=utf-8'
    assert.equal(await (await load('app.js?v=4')).text(), base + 'app.js')
    seen.type = ''
    seen.status = 404
    assert.equal(await (await load('app.js?v=4')).text(), base + 'app.js')
    seen.offline = true
    assert.equal(await (await load('?a=1')).text(), base + 'index.html')
    for (const url of seen.assets) assert.equal(await (await load(url + '?v=4')).text(), url)
    for (const path of ['feed.json', 'sw.js', 'https://another.example/inkrelay/app.js', '../blog/index.html']) {
      assert.equal(load(path), undefined)
    }
    assert.equal(load('index.html', { method: 'POST' }), undefined)
    assert.equal(load('app.js', { headers: { Range: 'bytes=1-20' } }), undefined)
  })
}

test('incomplete installs do not activate or delete the last shell', async () => {
  const { dispatch, seen } = worker('https://example.org/inkrelay/', true)
  await assert.rejects(dispatch('install'), /incomplete/)
  assert.equal(seen.ready, false)
  assert.deepEqual(seen.deleted, [])
})

test('browser install prompt is explicit and consumed only once', async () => {
  const window = new EventTarget()
  runInNewContext(await read('pwa.js'), { window, Event, navigator: {}, matchMedia: () => ({ matches: false }) })
  const api = window.InkPWA
  assert.equal(api.ready, false)
  assert.equal(await api.install(), 'unavailable')
  let calls = 0
  const event = new Event('beforeinstallprompt', { cancelable: true })
  event.prompt = () => { calls++ }
  event.userChoice = Promise.resolve({ outcome: 'accepted' })
  window.dispatchEvent(event)
  assert.ok(event.defaultPrevented && api.usable)
  assert.equal(calls, 0)
  assert.equal(await api.install(), 'accepted')
  assert.equal(await api.install(), 'unavailable')
  assert.equal(calls, 1)
  window.dispatchEvent(new Event('appinstalled'))
  assert.ok(api.installed)
})
