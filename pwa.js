'use strict';
(() => {
  let prompt = null, ready = false
  let installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  const changed = () => window.dispatchEvent(new Event('inkpwa:change'))
  window.InkPWA = {
    get usable() { return !!prompt && !installed },
    get ready() { return ready },
    get installed() { return installed },
    async install() {
      if (!prompt || installed) return 'unavailable'
      const dialog = prompt
      prompt = null
      try {
        await dialog.prompt()
        return (await dialog.userChoice).outcome
      } catch { return 'unavailable' }
      finally { changed() }
    }
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    prompt = event
    changed()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    prompt = null
    changed()
  })
  if (!window.isSecureContext || !('serviceWorker' in navigator) ||
      !/^https?:$/.test(location.protocol)) return
  const worker = new URL('./sw.js', document.baseURI)
  const version = new URL(document.currentScript.src).searchParams.get('v')
  if (version) worker.searchParams.set('v', version)
  navigator.serviceWorker.register(worker, { scope: './', updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(registration => {
      if (registration.scope !== new URL('./', document.baseURI).href) return
      ready = true
      changed()
    }).catch(() => { /* Continue as a normal site when persistent storage is disabled. */ })
})()
