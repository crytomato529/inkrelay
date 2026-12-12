'use strict';
(() => {
  const {matches,dest}=InkCore
  const unique=arr=>[...new Set(arr)]
  function cleanSettings(raw={},sources=[]) {
    const ids=sources.map(s=>s.id)
    const order=Array.isArray(raw?.order)?unique(raw.order.filter(id=>ids.includes(id))):[]
    const hidden=Array.isArray(raw?.hidden)?unique(raw.hidden.filter(id=>ids.includes(id))):[]
    const muted=Array.isArray(raw?.muted)?unique(raw.muted.filter(w=>typeof w==='string'&&w.trim()&&w.length<=50).map(w=>w.trim())).slice(0,100):[]
    return {order:[...order,...ids.filter(id=>!order.includes(id))],hidden:hidden.length<ids.length?hidden:[],muted}
  }
  function digest(rows,topics,grouped) {
    const seen=new Set()
    const byRank=(a,b)=>a.rank-b.rank
    const result=[]
    function add(name,entries,limit) {
      const list=[]
      for(const items of entries) {
        if(items.some(a=>seen.has(a.url))||!items.length) continue
        items.forEach(a=>seen.add(a.url))
        list.push(items)
        if(list.length===limit)break
      }
      if(list.length)result.push({name,list})
    }
    const ranked=rows.slice().sort(byRank)
    add('多平台在榜',grouped.map(g=>g.items.slice().sort(byRank)),5)
    add('关注词命中',ranked.filter(a=>topics.some(t=>matches(a.title,t.words))).map(a=>[a]),8)
    add('上升最快',ranked.filter(a=>!a.stale&&a.delta>0).sort((a,b)=>b.delta-a.delta).map(a=>[a]),6)
    add('新上榜',ranked.filter(a=>!a.stale&&a.isNew).map(a=>[a]),6)
    const top=unique(ranked.map(v=>v.source)).map(s=>[ranked.find(v=>v.source===s&&!seen.has(v.url))]).filter(r=>r[0])
    add('其他热门选题',top,12)
    return result
  }
  function markdown(sections,stamp,sources) {
    return ['# 热点简报 · '+stamp,'按各榜单采集时间汇总。跨平台话题由标题相似度匹配，需打开来源核实。',...sections.flatMap(s=>['## '+s.name,...s.list.map(items=>items.map(v=>{
      const name=sources.find(p=>p.id===v.source)?.name||v.source
      const move=v.stale?'':v.delta>0?' · 上升 '+v.delta+' 位':v.isNew?' · 新上榜':''
      const title=v.title.replace(/[\\<>*_`[\]]/g,'\\$&').replace(/[\r\n]+/g,' ')
      return '- '+name+' · 第 '+v.rank+' 名'+move+' · '+(v.stale?'缓存 ':'')+(v.dateLabel||'')+'　['+title+'](<'+v.url+'>)'
    }).join('\n'))])].join('\n\n')
  }
  const stages=['saved','published','reported','unknown','failed']
  function receiptMap(data) {
    const result={}
    for(const [id,v] of Object.entries(data||{})){
      if(!dest(id)||!v||!stages.includes(v.stage)||!Number.isSafeInteger(v.at)||v.at<=0||v.at>=8e15) continue
      if(typeof v.key!=='string'||!/^[0-9a-f]{16}$/.test(v.key))continue
      result[id]={stage:v.stage,at:v.at,key:v.key}
    }
    return result
  }
  // Compare local edits only. This is not an authentication token or a server-side receipt.
  function fingerprint(v){
    const data=JSON.stringify([v.title.trim(),v.body.trim()])
    let x=2166136261,y=1779033703
    for(let i=0;i<data.length;i++){
      x=Math.imul(x^data.charCodeAt(i),16777619)
      y=Math.imul(y^data.charCodeAt(i),1597334677)
    }
    return [x,y].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('')
  }
  function stage(d,id){
    const v=d.receipts?.[id]
    if(!v)return 'pending'
    return v.key===fingerprint(d.overrides[id]||d)?v.stage:'changed'
  }
  function mark(d,id,state){
    if(!dest(id))return
    d.receipts??={}
    if(state==='pending')delete d.receipts[id]
    else if(stages.includes(state))d.receipts[id]={stage:state,key:fingerprint(d.overrides[id]||d),at:Date.now()}
  }
  function format(text,start,end,style){
    if(style==='bold'){
      if(start>=2&&text.slice(start-2,start)==='**'&&text.slice(end,end+2)==='**')
        return {text:text.slice(0,start-2)+text.slice(start,end)+text.slice(end+2),start:start-2,end:end-2}
      const content=text.slice(start,end)||'重点文字'
      return {text:text.slice(0,start)+'**'+content+'**'+text.slice(end),start:start+2,end:start+2+content.length}
    }
    const left=start?text.lastIndexOf('\n',start-1)+1:0
    const right=text.indexOf('\n',end)
    const last=right<0?text.length:right
    const part=text.slice(left,last)
    const marker=style==='heading'?'## ':'• '
    const strip=part.split('\n').every(line=>line.startsWith(marker))
    const change=part.split('\n').map(line=>strip?line.slice(marker.length):marker+line).join('\n')
    return {text:text.slice(0,left)+change+text.slice(last),start:left,end:left+change.length}
  }

  function reports(d) {
    return d.selected.map(id=>{
      const p=dest(id),v=d.overrides[id]||d
      const title=v.title.trim(),body=v.body.trim()
      const titleCount=Array.from(title).length,bodyCount=Array.from(body).length
      const errors=[],reminders=[]
      if(!title)errors.push({field:'title',message:'请填写标题'})
      if(!body)errors.push({field:'body',message:'请填写正文'})
      if(p.cap&&titleCount>p.cap)errors.push({field:'title',message:'标题超出 '+(titleCount-p.cap)+' 字',offset:v.title.indexOf(title)+Array.from(title).slice(0,p.cap).join('').length})
      if(id==='xiaohongshu'&&bodyCount>10000)errors.push({field:'body',message:'长文正文超出 '+(bodyCount-10000)+' 字',offset:v.body.indexOf(body)+Array.from(body).slice(0,10000).join('').length})
      if(/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(title))errors.push({field:'title',message:'标题含有换行或无效字符'})
      if(/[\p{Cs}\0]/u.test(body))errors.push({field:'body',message:'正文含有无效字符'})
      if(/(^|\n)\s*---\s*(\n|$)/.test(body))reminders.push('发现图卡分隔线，文字版会保留该行。')
      if(/!\[[^\]\n]*\]\(|<img(?:\s|>)/i.test(body))reminders.push('正文含图片标记，请在创作后台补图。')
      if(d.receipts?.[id])reminders.push('该平台有过分发记录，请先核对后台。')
      return {id,titleCount,bodyCount,independent:!!d.overrides[id],stage:stage(d,id),errors,reminders}
    })
  }
  globalThis.InkDesk={reports,cleanSettings,digest,markdown,receiptMap,stage,mark,format}
})()
