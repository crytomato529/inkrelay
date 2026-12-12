import test from 'node:test'
import assert from 'node:assert/strict'
import '../core.js'
import '../desk.js'
const {initial,backup}=InkCore
const {digest,markdown,cleanSettings,mark,stage,format}=InkDesk
const sources=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}]
const item=(source,rank,title,other={})=>({source,rank,title,url:'https://example.org/'+source+rank,dateLabel:'12:00',...other})
test('settings migrate old data, remove duplicates and keep a board enabled',()=>{
  const workspace=initial()
  assert.deepEqual(backup(workspace,sources),workspace)
  const prefs={order:['a','a','z','c'],hidden:['b'],muted:[' 演出 ','演出','']}
  assert.deepEqual(backup({...workspace,prefs},sources).prefs,{order:['a','c','b'],hidden:['b'],muted:['演出']})
  assert.deepEqual(cleanSettings({hidden:['b','a','c']},sources).hidden,[])
})
test('digest mirrors filtered topics, de-duplicates links, and rejects cached movements',()=>{
  const first=item('a',1,'AI 文章',{delta:3})
  const second=item('b',2,'AI 文章',{isNew:true})
  const third=item('c',2,'新事件',{delta:8})
  const old=item('b',8,'旧热点',{delta:77,stale:true,isNew:true})
  const sections=digest([first,second,third,old],initial().topics,[{items:[first,second]}])
  const urls=sections.flatMap(s=>s.list.flat().map(v=>v.url))
  assert.equal(new Set(urls).size,4)
  assert.equal(urls.length,4)
  assert.equal(sections.find(s=>s.name==='上升最快').list.length,1)
  const body=markdown(sections,'本机',sources)
  assert.match(body,/缓存 12:00/)
  assert.doesNotMatch(body,/上升 77/)
  assert.match(body,/上升 8/)
})
test('receipt status is local to a platform and never contains accounts or draft URLs',()=>{
  const d={id:'abc',title:'标题',body:'正文',at:Date.now(),overrides:{},selected:['zhihu']}
  mark(d,'zhihu','reported')
  assert.equal(stage(d,'zhihu'),'reported')
  assert.equal(stage(d,'weixin'),'pending')
  d.receipts.zhihu.account='private'
  d.receipts.zhihu.url='https://example.org/private'
  d.overrides.zhihu={title:d.title,body:'新版本'}
  const restored=backup({...initial(),drafts:[d]},sources).drafts[0]
  assert.equal(stage(restored,'zhihu'),'changed')
  assert.doesNotMatch(JSON.stringify(restored),/private/)
  delete restored.overrides.zhihu
  assert.equal(stage(restored,'zhihu'),'reported')
  mark(restored,'zhihu','pending')
  assert.equal(stage(restored,'zhihu'),'pending')
})
test('editor applies and removes emphasis and line formatting without rewriting the rest',()=>{
  const s='标题\n保留内容'
  const bold=format(s,0,2,'bold')
  assert.equal(bold.text,'**标题**\n保留内容')
  assert.equal(format(bold.text,bold.start,bold.end,'bold').text,s)
  assert.equal(format(s,0,2,'heading').text,'## 标题\n保留内容')
  assert.equal(format(s,0,s.length,'list').text,'• 标题\n• 保留内容')
})
