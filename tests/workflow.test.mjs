import test from 'node:test'
import assert from 'node:assert/strict'
import '../core.js'
import '../desk.js'
import '../export.js'

const { initial, backup, packet, submit, confirmAccount, problem }=InkCore
const { reports }=InkDesk
const sources=[{id:'weibo',name:'微博'},{id:'zhihu',name:'知乎'}]
function workspace(){
  const data=initial()
  data.drafts.push({
    id:'fixture',at:1,title:'合写的标题',body:'纯正文',source:null,selected:['weixin','zhihu','xiaohongshu'],overrides:{},
    references:sources.map(({id},i)=>({source:id,title:'内部素材',url:'https://example.org/article/'+i,rank:i+1,note:'仅限编辑时参考',at:2}))
  })
  return data
}
test('attached references survive a backup but never ship in platform exports',()=>{
  const a=workspace(),copy=backup(JSON.parse(JSON.stringify(a)),sources)
  assert.deepEqual(copy,a)
  const result=packet(copy.drafts[0])
  const files=new TextDecoder().decode(InkExport.zip(result))
  for(const privateText of ['内部素材','仅限编辑时参考','example.org/article']){
    assert.equal(JSON.stringify(result).includes(privateText),false)
    assert.equal(files.includes(privateText),false)
  }
  assert.ok(files.includes('纯正文'))
})
test('backup validates reference collections and keeps legacy drafts compatible',()=>{
  const m=workspace(),d=m.drafts[0]
  d.references[0].url='javascript:alert(0)'
  assert.throws(()=>backup(m,sources))
  d.references=Array(13).fill(d.references[1])
  assert.throws(()=>backup(m,sources))
  d.source=d.references[0]
  delete d.references
  assert.deepEqual(backup(m,sources),m)
})
test('preflight checks all selected versions and locates UTF-16 selection after emoji',()=>{
  const d=workspace().drafts[0]
  d.overrides.zhihu={title:'',body:' '}
  const ok='猫🐱'.repeat(10)
  d.overrides.xiaohongshu={title:ok+'最后',body:'a'.repeat(10001)}
  const rows=reports(d)
  assert.deepEqual(rows.map(r=>r.errors.length),[0,2,2])
  assert.equal(rows[2].errors[0].offset,ok.length)
  assert.equal(rows[2].titleCount,22)
  assert.equal(rows[2].errors[1].field,'body')
  assert.deepEqual(rows.map(r=>!!r.errors.length),packet(d).targets.map(t=>!!problem(t)))
})
test('same name never overrides an account ID change or an ambiguous target',()=>{
  const a={type:'weixin',uid:'a',title:'作者'}
  const b={...a,uid:'b'}
  assert.equal(confirmAccount([a],a),true)
  assert.equal(confirmAccount([a,b],a),false)
  assert.equal(confirmAccount([b],a),false)
  assert.equal(confirmAccount([{type:a.type}],{type:a.type}),false)
})
test('an explicit account mismatch cannot count as a successful send',async()=>{
  const a={type:'weixin',uid:'a',title:'作者'}
  const target=packet(workspace().drafts[0]).targets[0]
  const api={addTask(t,cb){cb({accounts:[{...a,uid:'b',status:'done'}]})}}
  assert.equal(await submit(api,a,target),'unknown')
})
