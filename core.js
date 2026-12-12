'use strict';
(() => {
  const destinations = [
    {id:'weixin',name:'微信公众号',short:'微',url:'https://mp.weixin.qq.com/',cap:64,sync:true},
    {id:'zhihu',name:'知乎',short:'知',url:'https://zhuanlan.zhihu.com/write',cap:100,sync:true},
    {id:'xiaohongshu',name:'小红书',short:'红',url:'https://creator.xiaohongshu.com/publish/publish',cap:20},
    {id:'smzdm',name:'什么值得买',short:'值',url:'https://post.smzdm.com/tougao/'},
    {id:'toutiao',name:'今日头条',short:'头',url:'https://mp.toutiao.com/'}
  ]
  const dest = id => destinations.find(p=>p.id===id)
  const escape = str => String(str??'').replace(/[<>&"']/g, c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
  function link(s) {
    try {
      const u=new URL(s)
      return ['http:','https:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''
    } catch { return '' }
  }
  function matches(title, keys) {
    const t=title.normalize('NFKC').toLowerCase()
    return keys.some(key=>{
      const k=key.normalize('NFKC').toLowerCase().trim()
      if(!k) return false
      if(/^[a-z0-9]{1,4}$/.test(k)) return new RegExp('(^|[^a-z0-9])'+k+'($|[^a-z0-9])').test(t)
      return t.includes(k)
    })
  }
  const id = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2)
  const initial = () => ({
    version:1, bookmarks:[], drafts:[], topics:[
      {id:'tech',name:'人工智能',words:['AI','人工智能','大模型','ChatGPT','DeepSeek','OpenAI']},
      {id:'work',name:'职场观察',words:['职场','加班','裁员','绩效','面试','离职','年终奖','打工人']},
      {id:'gear',name:'数码产品',words:['手机','相机','耳机','笔记本电脑','苹果','小米','显卡','华为']}
    ],interval:0, mode:'cards'
  })
  function backup(data, sources) {
    const valid=(ok)=>{if(!ok) throw Error('备份文件格式不正确或版本不兼容')}
    const str=(s,max=250000)=>{valid(typeof s==='string'&&s.length<=max);return s}
    function ref(s) {valid(/^[A-Za-z0-9_-]{1,64}$/.test(str(s,64)));return s}
    const list=(a,fn,limit=5000)=>{
      valid(Array.isArray(a)&&a.length<=limit)
      return a.map(fn)
    }
    const stamp=n=>{valid(Number.isSafeInteger(n)&&n>=0&&n<8e15);return n}
    function item(v) {
      valid(sources.some(s=>s.id===v.source)&&link(v.url)&&Number.isInteger(v.rank)&&v.rank>0)
      return {title:str(v.title,2000),url:link(v.url),rank:v.rank,source:v.source,at:stamp(v.at),note:str(v.note??'',5000)}
    }
    const copy=v=>({title:str(v.title,2000),body:str(v.body)})
    valid(data?.version===1&&['cards','list'].includes(data.mode)&&[0,15,30,60].includes(data.interval))
    const topics=list(data.topics,t=>({name:str(t.name,20),words:list(t.words,w=>str(w,50),50),id:ref(t.id)}),100)
    const bookmarks=list(data.bookmarks,item)
    const drafts=list(data.drafts,v=>{
      const overrides={}
      for(const key of Object.keys(v.overrides)) {valid(dest(key)); overrides[key]=copy(v.overrides[key])}
      const selected=list(v.selected,k=>{valid(dest(k));return k},5)
      valid(new Set(selected).size===selected.length)
      const draft={...copy(v),id:ref(v.id),at:stamp(v.at),source:v.source?item(v.source):null,selected,overrides}
      if(v.references!==undefined) draft.references=list(v.references,item,12)
      if(v.receipts&&globalThis.InkDesk)draft.receipts=InkDesk.receiptMap(v.receipts)
      return draft
    })
    for(const a of [topics,drafts]) valid(new Set(a.map(v=>v.id)).size===a.length)
    const restored={version:1,bookmarks,drafts,topics,interval:data.interval,mode:data.mode}
    if(data.prefs&&globalThis.InkDesk)restored.prefs=InkDesk.cleanSettings(data.prefs,sources)
    return restored
  }
  function articleHTML(body) {
    // Treat HTML as text. Only a small, non-executable Markdown subset is rendered.
    return body.replace(/\r\n?/g,'\n').replace(/^(#{1,3}[^\S\n]+[^\n]+)$/gm,'\n\n$1\n\n').split(/\n\s*\n/).filter(b=>b.trim()).map(block=>{
      const heading=/^#{1,3}\s+/.test(block)
      const text=escape(block.replace(/^#{1,3}\s+/,'')).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\r?\n/g,'<br>')
      return heading?'<h2>'+text+'</h2>':'<p>'+text+'</p>'
    }).join('')
  }
  function packet(draft, selected=draft.selected) {
    // Do not include the unedited original when only a variant has been selected.
    return {targets:selected.map(id=>{
      const v=draft.overrides[id]||draft
      return {id,title:v.title.trim(),body:v.body.trim()}
    })}
  }
  function problem(target) {
    const p=dest(target.id)
    if(!p) return '未知平台'
    if(!target.title.trim()||!target.body.trim()) return '请填好标题和正文'
    if(/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(target.title)||/[\p{Cs}\0]/u.test(target.body)) return '请删除无效字符'
    if(p.id==='xiaohongshu'&&[...target.body.trim()].length>10000) return '小红书长文请控制在 10000 字以内'
    if(p.cap&&[...target.title.trim()].length>p.cap) return '标题建议控制在 '+p.cap+' 字以内'
    return ''
  }
  function confirmAccount(accounts,expected) {
    const matches=accounts.filter(v=>v?.type===expected.type)
    if(matches.length!==1||!expected.uid&&!expected.title)return false
    return ['uid','title'].every(k=>String(matches[0][k]??'')===String(expected[k]??''))
  }
  function submit(syncer,account,target,timeout=90000) {
    if(!dest(target.id)?.sync||account.type!==target.id||problem(target)) throw Error('请先核对平台与稿件内容')
    return new Promise(resolve=>{
      let finished=false
      function finish(status) {
        if(finished) return
        finished=true
        clearTimeout(timer)
        resolve(status)
      }
      const timer=setTimeout(()=>finish('unknown'),timeout)
      try {
        syncer.addTask({
          accounts:[account],
          post:{title:target.title.trim(),content:articleHTML(target.body)}
        },task=>{
          const rows=Array.isArray(task?.accounts)?task.accounts.filter(a=>a?.type===account.type):[]
          const v=rows[0]
          if(rows.length>1||v&&['uid','title'].some(k=>account[k]&&v[k]&&String(account[k])!==String(v[k])))return finish('unknown')
          if(v && ['done','failed'].includes(v.status)) finish(v.status)
        },()=>{})
      } catch {finish('unknown')}
    })
  }
  globalThis.InkCore={destinations,dest,escape,link,matches,id,initial,backup,articleHTML,packet,problem,submit,confirmAccount}
})()
