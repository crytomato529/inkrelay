import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const files = new Map([
  ['index.html','text/html'], ['style.css','text/css'],
  ['app.js','text/javascript'], ['core.js','text/javascript'], ['feeds.js','text/javascript'],
  ['trends.js','text/javascript'], ['export.js','text/javascript'], ['revisions.js','text/javascript'],
  ['sw.js','text/javascript'], ['pwa.js','text/javascript'], ['manifest.webmanifest','application/manifest+json'],
  ['icon-192.png','image/png'], ['icon-512.png','image/png'],
  ['desk.js','text/javascript'], ['desk.css','text/css'], ['cards.js','text/javascript'], ['cards.css','text/css'],
  ['inbox.js','text/javascript'], ['inbox.css','text/css'],
  ['mark.svg','image/svg+xml'], ['range.svg','image/svg+xml']
])
const address = '127.0.0.1:8174'
const server = createServer(async (req,res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  if(req.headers.host !== address || !['GET','HEAD'].includes(req.method) || !files.has(file)){
    res.writeHead(404).end()
    return
  }
  try{
    const bytes = await readFile(new URL('../'+file,import.meta.url))
    res.writeHead(200,{
      'Content-Type':files.get(file)+'; charset=utf-8',
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cache-Control':'no-cache'
    })
    res.end(bytes)
  }catch{
    res.writeHead(500).end()
  }
})
server.on('error',error=>{console.error('服务启动失败',error.code);process.exitCode=1})
server.listen(8174,'127.0.0.1',()=>console.log('拾讯 InkRelay  http://'+address+'/   Ctrl+C 停止服务'))
