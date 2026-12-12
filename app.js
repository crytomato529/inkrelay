(() => {
  'use strict'
  const {destinations,dest,escape:e,link,matches,id,initial,backup,articleHTML,packet,problem,submit}=InkCore
  const {sources}=InkFeeds
  const $=s=>document.querySelector(s)
  const $$=s=>Array.from(document.querySelectorAll(s))
  const names={home:'热点雷达',saved:'选题夹',drafts:'稿件库',edit:'编辑稿件',send:'多平台分发'}
  const paths={
    home:'M21 12a9 9 0 1 1-5-8M17 12a5 5 0 1 1-5-5M12 12l9-9M12 12v.01',
    saved:'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z',
    drafts:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
    send:'M3 10 21 3l-7 18-4-7-7-4zM10 14 21 3',
    search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0zm-2 6 5 5',
    plus:'M12 5v14M5 12h14', close:'M5 5l14 14M19 5 5 19',
    refresh:'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5M4 14a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
    edit:'m15 5 4 4M4 20l5-1L21 7l-4-4L5 15z',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.5 9a2.5 2.5 0 1 1 3.6 2.3Q12 12 12 14M12 17h.01',
    database:'M20 5c0 4-16 4-16 0s16-4 16 0v14c0 4-16 4-16 0V5m0 7c0 4 16 4 16 0',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    list:'M4 5h.1M4 12h.1M4 19h.1M9 5h11M9 12h11M9 19h11',
    cards:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
    down:'m6 9 6 6 6-6',back:'m14 5-7 7 7 7',right:'m9 5 7 7-7 7',
    external:'M14 4h6v6M10 14 20 4M10 5H4v15h15v-6',
    check:'m4 12 5 5L20 6', menu:'M3 5h18M3 12h18M3 19h18',
    copy:'M9 9h11v12H9zM15 6V3H4v12h2', trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    filter:'M3 6h7m4 0h7M3 17h11m4 0h3M10 4h4v4h-4zM14 15h4v4h-4z',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',
    upload:'M12 15V3m-5 5 5-5 5 5M4 15v6h16v-6',
    cal:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2M8 17h2',
    dot:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    panel:'M3 4h18v16H3zM9 4v16',eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
  }
  const icon=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
  const btn=(act,txt,glyph='',cls='',key='')=>`<button type="button" class="${cls}" data-act="${act}" data-key="${e(key)}">${glyph?icon(glyph):''}${e(txt)}</button>`
  const small=(act,glyph,label,key='',cls='')=>`<button type="button" class="mini ${cls}" aria-label="${e(label)}" title="${e(label)}" data-act="${act}" data-key="${e(key)}">${icon(glyph,17)}</button>`
  const anchor=(url,text,cls='')=>`<a class="${cls}" href="${e(link(url))}" target="_blank" rel="noopener noreferrer">${e(text)}${icon('external',14)}</a>`
  const source=id=>sources.find(s=>s.id===id)
  const date=t=>new Date(t).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'})
  const count=t=>Array.from(t.replace(/\s/g,'')).length
  const storageKey='inkrelay.store.v1',cacheKey='inkrelay.feeds.v1'
  const modal=$('#modal')
  let model=initial(),storageOK=true,blocked=false,lastSaved=null, timer,toastTimer,refreshing=false
  let page='home',query='',filter='',topic='',current='',version='',expanded=new Set(),busy=false
  const boards={},loading=new Set(),failed={}
  let isFirst=true,unreadable=false,restoreBase
  function notice(message) {
    clearTimeout(toastTimer)
    $('#toast').textContent=message
    $('#toast').classList.add('show')
    toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3600)
  }
  try {
    lastSaved=localStorage.getItem(storageKey)
    if(lastSaved) model=backup(JSON.parse(lastSaved),sources)
  } catch {storageOK=false;blocked=true;unreadable=lastSaved!==null}
  try {
    const saved=JSON.parse(localStorage.getItem(cacheKey))
    for(const s of sources) if(saved?.[s.id]?.items?.length) boards[s.id]=saved[s.id]
  } catch {}
  function persist() {
    try {
      if(blocked||localStorage.getItem(storageKey)!==lastSaved) {
        blocked=true
        throw Error('其他窗口已改动数据，或本地数据无法读取。请先导出备份再刷新。')
      }
      const next=JSON.stringify(model)
      localStorage.setItem(storageKey,next)
      lastSaved=next
      storageOK=true
    } catch(err) {
      storageOK=false
      notice(blocked?err.message:'本机存储不可用或空间不足，请立即导出备份')
    }
    if($('#local')) $('#local').innerHTML=status()
    if($('#savedState')) $('#savedState').textContent=storageOK?'已保存到本机':'保存失败，请导出'
    return storageOK
  }
  const status=()=>storageOK?icon('lock',14)+'仅保存在本机':'⚠ 未保存，请备份'
  const draft=()=>model.drafts.find(d=>d.id===current)
  const topicFor=()=>model.topics.find(t=>t.id===topic)
  const inTopic=(v,t)=>t?matches(v.title,t.words):model.topics.some(a=>matches(v.title,a.words))
  const all=()=>sources.flatMap(s=>(boards[s.id]?.items||[]).map(v=>({...v,source:s.id})))
  const matchesQuery=(...texts)=>!query||texts.some(t=>t&&t.toLowerCase().includes(query.toLowerCase()))
  function visible() {
    return all().filter(v=>(!filter||v.source===filter)&&(!topic||inTopic(v,topicFor()))&&matchesQuery(v.title,source(v.source).name))
  }
  function sidebar() {
    const items=all()
    $('#rail').innerHTML=`<a class="brand" href="#home"><img src="./mark.svg" alt="">拾讯 <span>InkRelay</span></a>
      <div class="rail-scroll">
      <div class="rail-head">工作台</div>
      <nav>${['home','saved','drafts','send'].map(k=>`<a href="#${k}${k==='send'&&current&&['edit','send'].includes(page)?'/'+current:''}" class="${(page==='edit'?'drafts':page)===k&&!topic?'on':''}">${icon(k,20)}${names[k]}${['saved','drafts'].includes(k)?`<b>${k==='saved'?model.bookmarks.length:model.drafts.length}</b>`:''}</a>`).join('')}</nav>
      <div class="rail-head watch">关注分组${small('topicAdd','plus','添加关注分组')}</div>
      ${model.topics.map((t,i)=>`<div class="topic ${topic===t.id?'on':''}">
      <button data-act="watch" data-key="${t.id}"><span class="tagdot d${i%5}"></span><span>${e(t.name)}</span><b>${items.filter(v=>inTopic(v,t)).length}</b></button>${small('topicEdit','edit','编辑'+t.name,t.id)}</div>`).join('')}
      ${!model.topics.length?btn('topicAdd','添加关键词','plus','quiet'):''}</div>
      <div class="rail-foot">${btn('guide','使用指南','help','quiet')}${btn('backup','数据与备份','database','quiet')}
      <div id="local">${status()}</div></div>`
  }
  function toolbar(){
    const find=['home','saved','drafts'].includes(page)
    $('#toolbar').innerHTML=`${small('menu','menu','打开菜单','','hamburger')}
      ${find?`<label class="search">${icon('search',20)}<input type="search" autocomplete="off" value="${e(query)}" id="search" aria-label="搜索" placeholder="${page==='home'?'搜索热点或平台':page==='saved'?'搜索选题或备注':'搜索标题或正文'}"><kbd>/</kbd></label>`:`<div class="crumb"><a href="#drafts">稿件库</a>${icon('right',15)}${names[page]}</div>`}
      <div class="spacer"></div>
      ${page==='home'?`<button data-act="interval" class="quiet cycle" title="设置刷新频率">${icon('clock',16)}${model.interval?model.interval+' 分钟刷新':'手动刷新'}${icon('down',13)}</button>${small('reload','refresh','刷新全部热榜','',refreshing?'spinning':'')}<i class="divider"></i>`:''}
      ${btn('new','新建稿件','plus','primary write')}`
  }
  function badge(k) {
    const symbol={weibo:'微',xiaohongshu:'小红书',douyin:'♪',zhihu:'知',bilibili:'▣',baidu:'百',github:'</>'}
    return `<span class="badge ${k}" aria-hidden="true">${symbol[k]||dest(k)?.short}</span>`
  }
  function empty(title,sub,actions='',type='search') {
    return `<div class="empty">${icon(type,34)}<h3>${e(title)}</h3><p>${e(sub)}</p>${actions}</div>`
  }
  function hero(){
    const now=new Date().toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).replace('星期',' · 星期')
    const total=all().length
    return `<section class="hero"><div class="date">${icon('cal',15)}${now}</div><h1>${e(topicFor()?.name||names.home)}</h1>
      <div class="meta">${refreshing&&!total?'正在获取公开榜单…':topic?`<strong>${visible().length}</strong> 条匹配${topicFor()?btn('topicEdit','编辑关键词','edit','text',topic):btn('topicAdd','添加分组','plus','text')}`:`已收录 <strong>${Object.keys(boards).length}</strong> 个平台的 <strong>${total}</strong> 条热点`}</div></section>`
  }
  const codeFor=v=>v.source+':'+v.rank
  const isSaved=v=>model.bookmarks.some(b=>b.url===v.url)

  const revisions=InkRevisions.create((()=>{try{return localStorage}catch{return null}})())
  let lens='all',detailItem=null,lastHistory=null
  const ordered=items=>items.slice().sort((a,b)=>a.rank-b.rank)
  const change=v=>v.isNew?'新':v.delta>0?'↑'+v.delta:v.delta<0?'↓'+(-v.delta):''
  const trendClass=v=>v.isNew?'new':v.delta>0?'rise':v.delta<0?'fall':''
  const moving=items=>items.filter(v=>v.delta>0).sort((a,b)=>b.delta-a.delta||a.rank-b.rank)
  function subject(v){
    return {title:v.title,url:v.url,source:v.source,rank:v.rank,at:v.at||Date.now(),note:v.note||''}
  }
  function row(v,list=false) {
    const saved=isSaved(v),key=codeFor(v)
    return `<div class="story ${list?'wide':''}">
      ${list?`<span class="origin">${badge(v.source)}${source(v.source).name}</span>`:''}
      <button class="rank ${v.rank<4?'hot r'+v.rank:''}" data-act="detail" data-key="${key}" title="查看排名记录">${v.rank}</button>
      <button class="headline" data-act="detail" data-key="${key}" title="${e(v.title)}">${e(v.title)}</button>
      ${change(v)?`<button class="movement ${trendClass(v)}" data-act="detail" data-key="${key}" title="查看排名变化">${change(v)}</button>`:''}
      ${list?`<span class="heat">${e(v.heat||'')}</span>`:''}
      <a class="jump" href="${e(link(v.url))}" target="_blank" rel="noopener noreferrer" title="打开来源" aria-label="打开来源">${icon('external',14)}</a>
      ${small('star','saved',saved?'移出选题夹':'加入选题夹',key,saved?'marked':'')}
      ${list?small('compose','edit','以此为题写稿',key):''}
    </div>`
  }
  function chart(v) {
    const points=(v.history||[]).slice(-12)
    if(points.length<2) return '<p class="no-history">目前只有一次排名记录。收到下一份榜单后，这里会显示变化。</p>'
    const max=Math.max(...points.map(p=>p.rank),3)
    const xy=points.map((p,i)=>[26+i*360/(points.length-1),24+(p.rank-1)*78/(max-1)])
    const labels=points.map((p,i)=>{
      const [x,y]=xy[i]
      return `<circle cx="${x}" cy="${y}" r="4" fill="#fff" stroke="#0c7258" stroke-width="2"><title>${date(p.time)} · 第 ${p.rank} 名</title></circle>
        <text x="${x}" y="${y-10}" class="rank-text">${p.rank}</text>
        ${!i||i===points.length-1||points.length<7?`<text x="${x}" y="128">${date(p.time).slice(-5)}</text>`:''}`
    }).join('')
    return `<div class="rank-plot"><svg viewBox="0 0 412 140" role="img" aria-label="排名依次为 ${points.map(p=>p.rank).join('，')}">
      <path d="M26 24H386M26 64H386M26 103H386" stroke="#dbe9e2" stroke-dasharray="3 4"/>
      <path d="M${xy.join(' L')} V108H26Z" fill="#d9f1e6" opacity=".7"/>
      <path d="M${xy.join(' L')}" fill="none" stroke="#147b60" stroke-width="2.4" stroke-linejoin="round"/>${labels}</svg></div>`
  }
  function details(v) {
    if(!v) return
    detailItem=v
    const data=boards[v.source]
    const peers=InkTrend.groups(all()).find(g=>g.items.some(x=>x.url===v.url))?.items.filter(x=>x.source!==v.source)||[]
    const comparison=data.comparedAt&&(v.isNew||v.delta!=null)?`与 ${date(data.comparedAt)} 相比，${v.isNew?'此前未上榜':v.delta?'排名'+(v.delta>0?'上升':'下降')+Math.abs(v.delta)+' 位':'排名不变'}`:'暂无上一期可比记录'
    openBox('热点详情',`<div class="detail-meta">${badge(v.source)} ${source(v.source).name} · 第 ${v.rank} 名 ${v.heat?' · '+e(v.heat):''}</div>
    <h2 class="detail-title">${e(v.title)}</h2>
    <p>${e(data.dateLabel)} ${anchor(v.url,'打开来源')}</p>
    <h3>在榜记录</h3>${chart(v)}
    <p>${comparison}。只显示采集到的在榜时点。</p>
    ${peers.length?`<h3>其他平台</h3>${peers.map(x=>`<p>${source(x.source).name} · 第 ${x.rank} 名　${anchor(x.url,x.title)}</p>`).join('')}`:''}`,
    (isSaved(v)?btn('shelf','查看选题夹','saved'):btn('saveDetail','加入选题夹','saved'))+btn('startDetail','以此写稿','edit','primary'))
  }
  function sourceCard(s,items) {
    const data=boards[s.id],open=expanded.has(s.id)||filter||query||topic
    const issue=failed[s.id],pending=loading.has(s.id)
    const label=data?.dateLabel||''
    return `<section class="board"><div class="board-head">${badge(s.id)}<h3>${s.name}</h3>
      <span class="time ${issue?'warning':''}" title="${e(issue||label)}">${pending?'更新中':issue?(data?'缓存 · '+e(label):'加载失败'):e(label)}</span>
      ${small('one','refresh','刷新'+s.name,s.id,pending?'spinning':'')}</div>
      ${items.length?`<div class="stories">${items.slice(0,open?undefined:8).map(v=>row(v)).join('')}</div>
      ${items.length>8&&!filter&&!topic&&!query?`<button class="expand ${open?'up':''}" data-act="expand" data-key="${s.id}">${open?'收起榜单':'查看全部 '+items.length+' 条'}${icon('down',15)}</button>`:''}`:
      pending?'<div class="skeleton" aria-label="正在加载"></div>':empty('暂时无法更新',issue||'网络不可用',btn('one','重试','refresh','',s.id),'refresh')}</section>`
  }

  function cross(groups) {
    if(!groups.length) return empty('暂时没有找到跨平台同题','标题非常接近且至少出现在两个平台时，才会列在这里。',btn('all','返回全部热点'),'home')
    return `<div class="cross-list">${groups.map(g=>`<section class="panel combo"><div class="combo-top"><strong>${g.items.length} 个平台</strong><h3>${e(g.title)}</h3></div>${ordered(g.items).map(v=>row(v,true)).join('')}</section>`).join('')}</div>`
  }
  function home(){
    const raw=visible()
    const rises=moving(raw),newly=ordered(raw.filter(v=>v.isNew))
    const groups=InkTrend.groups(raw)
    const items=lens==='rise'?rises:lens==='new'?newly:raw
    const special=lens!=='all',list=special||model.mode==='list'||!!filter
    const selected=sources.filter(s=>!filter||filter===s.id)
    const focus=!!topic||!!filter||!!query
    const failures=selected.filter(s=>failed[s.id])
    const choices=[['all','全部热点'],['rise','上升榜',rises.length],['new','新上榜',newly.length],['cross','跨平台',groups.length],['following','我的关注']]
    return `${hero()}
      <div class="controls">
        <div class="tabs">${choices.map(([key,name,n])=>`<button data-act="${key==='new'?'newTrend':key}" class="${key===(topic?'following':lens)?'active':''}">${name}${n?`<span>${n}</span>`:''}</button>`).join('')}</div>
        <div class="spacer"></div>
        ${lens==='cross'?'':`<label class="pick">${icon('filter',16)}<select id="source" aria-label="筛选平台"><option value="">全部平台</option>${sources.map(s=>`<option value="${s.id}" ${filter===s.id?'selected':''}>${s.name}</option>`).join('')}</select>${icon('down',13)}</label>`}
        ${special?'':`<div class="mode">${small('view','cards','看板视图','cards',!list?'active':'')}${small('view','list','列表视图','list',list?'active':'')}</div>`}
      </div>
      ${failures.length&&(list||focus)?`<p class="alert">${failures.map(s=>s.name+(boards[s.id]?'（缓存 '+e(boards[s.id].dateLabel)+'）':'')).join('、')} 暂未更新 ${btn('reload','重试','refresh','text')}</p>`:''}
      ${focus?`<div class="summary">${e([source(filter)?.name,topicFor()?.name|| (topic?'我的关注':''),query].filter(Boolean).join(' · '))} · ${items.length} 条${filter&&boards[filter]?' · '+e(boards[filter].dateLabel):''}${btn('clear','清空筛选','close','text')}</div>`:''}
      ${special?`<p class="hint">${lens==='cross'?'按标题匹配可能的同一话题，点开可核对各平台来源。':lens==='rise'?'按上升位数排序。排名变化与各自上一份可用榜单比较，点击标题查看时间和走势。':'上一份同平台榜单中未出现的标题。各平台的对比时间不同。'}</p>`:''}
      ${lens==='cross'?cross(groups):(focus||list)&&!items.length?empty(refreshing?'正在加载热榜…':special?'暂时没有可比较的变化':'没有符合条件的热点',special?'需要同一平台两次有效排名，数据更新后再看。':focus?'试试其他关键词，或浏览全部平台。':'数据源暂不可用，请稍后刷新。',focus||special?btn('clear','全部热点'):btn('reload','重试','refresh')):
        list?`<section class="panel list">${(special?items:ordered(items)).map(v=>row(v,true)).join('')}</section>`:
        `<div class="grid">${selected.map(s=>{const group=items.filter(v=>v.source===s.id);return group.length||!focus?sourceCard(s,group):''}).join('')}</div>`}
      <footer>热榜来自公开数据源，显示各榜单的采集时间。${btn('sources','查看来源','','text')}</footer>`
  }
  function library(saved) {
    const rows=saved?model.bookmarks.filter(v=>matchesQuery(v.title,v.note,source(v.source).name)):model.drafts.filter(v=>matchesQuery(v.title,v.body)).sort((a,b)=>b.at-a.at)
    return `<div class="heading"><h1>${names[page]}<small>${rows.length}</small></h1>${saved?(rows.length?btn('brief','下载选题简报','download'):''):btn('import','导入文章','upload')}</div>
    ${rows.length?`<section class="panel records">${rows.map(v=>`<article>
      ${saved?badge(v.source):icon('drafts',24)}
      <div class="record">${saved?anchor(v.url,v.title):`<a href="#edit/${v.id}">${e(v.title||'未命名稿件')}</a>`}
        <p>${e(saved?(v.note||''):v.body.slice(0,110))}</p>
        <small>${saved?source(v.source).name+' · 第 '+v.rank+' 名 · 收藏于 ':count(v.body)+' 字 · 编辑于 '}${date(v.at)}</small>
      </div>
      <div class="actions">${saved?small('note','edit','编辑选题备注',v.url):small('toSend','send','多平台分发',v.id)}
      ${small('remove','trash',saved?'移出选题夹':'删除稿件',saved?v.url:v.id)}
      ${btn(saved?'use':'edit',saved?'写稿':'编辑','','',saved?v.url:v.id)}</div></article>`).join('')}</section>`:
      query?empty('没有搜索结果','换个词试试',btn('clear','清空搜索')):saved?
      empty('还没有收藏选题','点击热榜右侧的书签，就能在这里添加备注、开始写稿。',btn('return','去看热榜','home','primary'),'saved'):
      empty('开始写第一篇稿件','可以直接写作，也可以从电脑导入 Markdown 或纯文本。',btn('new','新建稿件','plus','primary'),'drafts')}`
  }

  function histories(d){
    const records=revisions.list(d.id)
    openBox('版本历史',`<p>编辑时自动留存快照，最多保留 8 版。本机空间不足时可能更少。恢复会同时还原各平台版本。</p>
      ${records.map((r,i)=>`<button class="revision" data-act="inspectRev" data-key="${i}"><span>${e(r.title||'未命名稿件')}<small>${date(r.at)} · ${count(r.body)} 字 · ${Object.keys(r.overrides).length} 个独立版本</small></span>${icon('right')}</button>`).join('')||'<p>暂时没有历史版本，可以主动保存当前稿。</p>'}`,
      btn('snapshot','保存当前版本','plus','primary'))
  }
  function checkpoint(d,force=false) {
    if(!d||blocked||(!d.body.trim()&&!Object.keys(d.overrides).length))return false
    return revisions.save(d,force)
  }
  function historyInspect(d,key){
    lastHistory=revisions.list(d.id)[Number(key)]
    if(!lastHistory) return histories(d)
    const h=lastHistory
    openBox('还原前预览',`<p>${date(h.at)} · 将恢复原稿及当时的所有平台版本。</p><div class="preview"><h3>${e(h.title)}</h3>${articleHTML(h.body)}</div>
      ${Object.entries(h.overrides).map(([id,v])=>`<details><summary>${dest(id).name} · ${e(v.title)}</summary><div class="preview">${articleHTML(v.body)}</div></details>`).join('')}`,btn('history','返回版本列表')+btn('bringBack','还原这版','refresh','primary'),true)
  }
  function brief(){
    const selection=model.bookmarks.filter(v=>matchesQuery(v.title,v.note,source(v.source).name))
    if(!selection.length)return notice('请先收藏选题')
    const md=['# 选题简报 · '+date(Date.now()),...selection.map((v,i)=>`## ${i+1}. ${v.title}\n\n${source(v.source).name} · 收藏时第 ${v.rank} 名 · ${date(v.at)}\n\n${v.note?'备注　'+v.note+'\n\n':''}${v.url}`)].join('\n\n')
    download('inkrelay-topics-'+Date.now()+'.md',md,'text/markdown;charset=utf-8')
  }
  async function copyRich(v){
    if(!v.body.trim())throw Error('请先填写正文')
    const html=InkExport.rich(v.body)
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html':new Blob([html],{type:'text/html'}),
        'text/plain':new Blob([v.body],{type:'text/plain'})
      })])
      notice('已复制带排版的正文，可粘贴到创作后台')
    } catch {
      openBox('请手动复制排版',`<p>浏览器未允许自动复制，已为你选中正文。</p><div id="manualCopy">${html}</div>`,btn('dismiss','完成'),true)
      const range=document.createRange();range.selectNodeContents($('#manualCopy'))
      const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range)
    }
  }
  function editor(d) {
    return `<div class="heading"><div class="actions">${btn('library','稿件库','back','quiet')}<small id="savedState">${storageOK?'已保存到本机':'保存失败，请导出'}</small></div>
      <div class="actions">${small('history','clock','版本历史')}${small('copyRich','copy','复制带排版的正文')}${small('exportText','download','下载原稿')}${btn('preview','预览','eye')}${btn('toSend','去分发','send','primary',d.id)}</div></div>
      <div class="panel paper">
      ${d.source?`<div class="reference">选题参考 · ${anchor(d.source.url,d.source.title)}${d.source.note?`<p>${e(d.source.note)}</p>`:''}</div>`:''}
      <input aria-label="标题" id="title" maxlength="2000" value="${e(d.title)}" placeholder="输入文章标题">
      <textarea aria-label="正文" id="body" maxlength="250000" placeholder="写下你的想法，或粘贴已有的文章…">${e(d.body)}</textarea>
      <div class="summary"><span id="words">${count(d.body)} 字</span>支持空行分段、## 小标题和 **加粗**</div>
      </div>`
  }
  function channel(d){
    const p=dest(version),v=d.overrides[version]||d
    const problemMsg=problem({id:version,...{title:v.title,body:v.body}})
    return `<div class="heading"><h1>多平台分发</h1><select id="chooseDraft" aria-label="选择稿件">${model.drafts.map(a=>`<option value="${a.id}" ${a===d?'selected':''}>${e(a.title||'未命名稿件')}</option>`).join('')}</select></div>
      <div class="sendGrid">
        <section class="panel channels"><div class="line"><h3>选择平台</h3><div class="spacer"></div>${btn('selectAll',d.selected.length===destinations.length?'清空选择':'全选','','text')}</div><p>勾选要导出的版本，点击平台名可单独编辑。</p>
        ${destinations.map(t=>`<div class="platform ${t===p?'chosen':''}"><input type="checkbox" data-target="${t.id}" aria-label="选择${t.name}" ${d.selected.includes(t.id)?'checked':''}>
        <button data-act="version" data-key="${t.id}">${badge(t.id)}<span>${t.name}<small>${t.sync?'支持扩展存草稿':'手动粘贴'}</small></span>${icon('right',15)}</button></div>`).join('')}
        <hr>${btn('connect','同步草稿','send','primary')}${btn('zip','打包下载 ZIP','download')}${btn('bundle','导出 JSON','download','quiet')}
        <p>同步需要 Wechatsync 扩展，仅限公众号、知乎。发送前需确认账号。</p>
        </section>
        <section class="panel variant"><div class="line"><h3>${p.name}</h3><span id="fork">${d.overrides[p.id]?'独立版本':'跟随原稿'}</span>
        <div class="spacer"></div>${btn('resetVersion','恢复原稿','refresh','text')}</div>
        <p>修改只影响当前平台，${btn('edit','编辑原稿','','text',d.id)}可更新所有跟随版本。</p>
        <label>标题 <small id="limit">${[...v.title].length}${p.cap?' / '+p.cap:''} 字</small><input id="title" maxlength="2000" value="${e(v.title)}" placeholder="平台标题"></label>
        <label>正文<textarea id="body" maxlength="250000" placeholder="粘贴或输入正文">${e(v.body)}</textarea></label>
        <div class="summary"><span id="words">${count(v.body)} 字</span><span class="warning" id="check">${e(problemMsg)}</span></div>
        <div class="actions wrap">${btn('copyTitle','复制标题','copy')}${btn('copyRich','复制排版','copy')}${btn('copyBody','纯文字','','quiet')}${btn('preview','预览','eye','quiet')}${anchor(p.url,'打开创作后台','button primary')}</div>
        <p>这里只处理文字，配图与封面请在创作后台补充。复制正文后按平台要求检查排版。</p></section>
      </div>`
  }
  function render() {
    const d=draft()
    $('#page').innerHTML=page==='home'?home():page==='saved'||page==='drafts'?library(page==='saved'):!d?
      empty('请先创建稿件','有了原稿，就可以分别准备五个平台的版本。',btn('new','新建稿件','plus','primary'),'drafts'):
      page==='edit'?editor(d):channel(d)
  }
  function full() {
    sidebar()
    toolbar()
    render()
  }
  function route() {
    const [name,key]=location.hash.slice(1).split('/')
    page=Object.hasOwn(names,name)?name:'home'
    current=model.drafts.find(d=>d.id===key)?.id||model.drafts[0]?.id||''
    version='weixin'
    document.title=names[page]+' · 拾讯 InkRelay'
    query=filter=topic='';lens='all'
    document.body.classList.remove('menu')
    if(!busy) modal.close()
    full()
    window.scrollTo(0,0)
  }
  function go(path) {
    if(location.hash!=='#'+path) history.pushState(null,'','#'+path)
    route()
  }
  function schedule(){
    clearInterval(timer)
    if(model.interval) timer=setInterval(()=>refresh(),model.interval*60000)
  }

  function updateBoards() {
    sidebar()
    if(page==='home')render()
  }
  const archiveIds=['weibo','xiaohongshu','douyin']
  async function refresh(key) {
    if(refreshing) return
    refreshing=true
    const targets=key?[source(key)]:sources
    const cold=targets.filter(s=>archiveIds.includes(s.id)&&(!boards[s.id]?.comparedAt||Date.now()-Date.parse(boards[s.id].updatedAt)>48*3600000))
    const archived=isFirst&&cold.length?Promise.all([3,2,1].map(n=>InkFeeds.archive(n).catch(()=>({})))):null
    targets.forEach(s=>{loading.add(s.id);delete failed[s.id]})
    if(page==='home') {$('#toolbar [data-act=reload]').classList.add('spinning');render()}
    const hits=[]
    let frame=0
    await Promise.all(targets.map(async s=>{
      try {
        const data=await InkFeeds.load(s.id)
        const old=boards[s.id]
        boards[s.id]=InkTrend.next(old,data)
        if(old&&Date.parse(data.updatedAt)>Date.parse(old.updatedAt))
          for(const a of boards[s.id].items) if(a.isNew&&inTopic(a))hits.push(a.title)
      } catch (err) {failed[s.id]=err.name==='AbortError'?'加载超时，请稍后刷新。':err.message==='Failed to fetch'?'暂时连不上数据源，请检查网络。':err.message}
      finally{
        loading.delete(s.id)
        if(!frame) frame=requestAnimationFrame(()=>{frame=0;updateBoards()})
      }
    }))
    if(archived) {
      const history=await archived
      for(const s of cold){
        const data=boards[s.id]
        if(!data||failed[s.id])continue
        const snapshots=history.map(h=>h[s.id]).filter(a=>a&&a.updatedAt<data.updatedAt)
        if(snapshots.length) {
          const latest=InkTrend.next(snapshots.reduce(InkTrend.next,null),data)
          if(!data.comparedAt||latest.comparedAt>data.comparedAt)boards[s.id]=latest
        }
      }
    }
    try {localStorage.setItem(cacheKey,JSON.stringify(boards))} catch {}
    refreshing=false
    cancelAnimationFrame(frame)
    if(page==='home') $('#toolbar [data-act=reload]').classList.remove('spinning')
    updateBoards()
    if(hits.length) notice(`新增 ${hits.length} 条关注热点 · ${hits[0]}`)
    else if(!isFirst) notice(targets.some(s=>failed[s.id])?'部分热榜未更新，请查看来源状态':'热榜检查完成')
    isFirst=false
  }
  function openBox(title,contents,actions='',wide=false) {
    modal.className=wide?'large':''
    modal.innerHTML=`<div class="modal-head"><h2 id="mtitle">${e(title)}</h2>${small('dismiss','close','关闭')}</div>
      <div class="content">${contents}</div>${actions?`<div class="actions modal-foot">${actions}</div>`:''}`
    if(!modal.open) modal.showModal()
    modal.scrollTop=0
    modal.querySelector('input:not([type=checkbox]),textarea')?.focus()
  }
  function confirmBox(title,desc,ok,action,key='',danger=false) {
    openBox(title,`<p>${e(desc)}</p>`,btn('dismiss','取消')+btn(action,ok,'',danger?'danger':'primary',key))
  }
  function addDraft(title='',body='',v=null){
    const d={id:id(),at:Date.now(),source:v?subject(v):null,title,body,overrides:{},selected:['weixin','zhihu']}
    model.drafts.unshift(d)
    persist()
    go('edit/'+d.id)
  }
  function download(file,content,type='application/json') {
    const url=URL.createObjectURL(new Blob([content],{type}))
    const a=document.createElement('a')
    a.href=url;a.download=file;a.click()
    setTimeout(()=>URL.revokeObjectURL(url),10000)
  }
  function backupBox(){
    if(unreadable) return openBox('本机数据无法读取','<p>已暂停自动保存，原有数据没有被替换。请先下载原数据留存，再选择可用的备份恢复。</p>',btn('restore','从备份恢复','upload')+btn('raw','下载原数据','download','primary'))
    openBox('数据与备份',`<p>${model.bookmarks.length} 个选题 · ${model.drafts.length} 篇稿件 · ${model.topics.length} 个关注分组</p>
      <p>内容只存在当前浏览器和网址。清理站点数据、使用隐私窗口、切换设备或改用离线版都可能看不到原数据。</p>
      <p>备份包含稿件和关注词，请保管好文件。导入会替换当前数据并清除本机版本历史，操作前会请你确认。</p>${!storageOK?'<p class="warning">本地写入失败，请导出后刷新或换用其他浏览器。</p>':''}`,
      btn('restore','从备份恢复','upload')+btn('download','下载备份','download','primary'))
  }
  function topicBox(key){
    const t=model.topics.find(a=>a.id===key)
    openBox(t?'编辑关注分组':'添加关注分组',`<label>分组名称<input id="groupName" maxlength="20" value="${e(t?.name)}" placeholder="例如，行业动态"></label>
    <label>关键词<textarea id="keywords" placeholder="多个关键词用逗号或换行分隔">${e(t?.words.join('，'))}</textarea></label>
    <p>任意一个词出现在热榜标题中，就会进入此组。每组最多 50 个词，每个词不超过 50 字。</p>`,(t?btn('deleteTopic','删除分组','trash','quiet',key):'')+btn('saveTopic','保存分组','check','primary',key))
  }
  function guide(){
    openBox('使用指南',`<h3>01　发现选题</h3><p>每次打开都会检查公开热榜。点标题看排名走势和原始来源，点书签存入选题夹。上升榜与新上榜比较同一平台两份有效记录。跨平台同题为标题相似度匹配，请核对原文。左侧分组可以编辑，点击「我的关注」查看全部命中。自动刷新只在页面打开时运行，后台标签可能延迟。</p>
    <h3>02　从选题到文章</h3><p>在选题夹添加备注、开始写稿，或在稿件库导入 .md / .txt。原文链接仅作参考，不会自动放入稿件。</p>
    <h3>03　分发自己的作品</h3><p>在「多平台分发」分别调整标题和正文，再复制到各创作后台。桌面浏览器安装 ${anchor('https://github.com/wechatsync/Wechatsync','Wechatsync 扩展')} 后，可在登录账号、核对身份后向公众号和知乎发送文字草稿。发布前请自行核查、补齐图片和封面。</p>
    <h3>04　保管本机数据</h3><p>使用可信的个人浏览器，定期下载备份。稿件没有云端副本。${anchor('https://github.com/crytomato529/inkrelay','查看代码与使用说明')}</p>`,btn('sources','数据来源')+btn('backup','数据与备份','database','primary'))
  }
  function credits(){
    const links=[['微博 / 小红书 / 抖音','solarhell/hot-search-crawler'],['B站 / 微博与抖音备用','Atikou/NewsLive'],['知乎','coderyjc/zhihu-hot-hub'],['百度','chenyuhang77m-eng/top-rank-tracker'],['GitHub','hanishrao/trending-collection']]
    openBox('公开榜单来源',`<p>读取第三方公开快照并保留原排名。榜单有延迟，时间按北京时间展示，GitHub 日榜按 UTC。热度指标只适合同平台参考。</p>
      ${links.map(([name,repo])=>`<p>${name}<br>${anchor('https://github.com/'+repo,repo)}</p>`).join('')}<p>刷新失败时保留上次成功的数据并标注缓存。榜单不含站内完整搜索、评论或私人账号数据。</p>`)
  }

  function bundleOf(d,sync=false) {
    if(!d.selected.length) throw Error('请先勾选平台')
    const pkg=packet(d)
    for(const t of pkg.targets) {
      if(sync&&!dest(t.id).sync) throw Error('同步草稿请仅勾选公众号和知乎，其他版本可导出或手动粘贴。')
      if(problem(t)) {
        version=t.id
        render()
        const field=$(!t.title||t.title.length>dest(t.id).cap?'#title':'#body')
        field.focus()
        throw Error(dest(t.id).name+' · '+problem(t))
      }
    }
    return pkg
  }
  let pending=null,restore=null,connectSession=0
  async function connect(d){
    const pkg=bundleOf(d,true)
    const api=window.$syncer
    if(typeof api?.getAccounts!=='function'||typeof api.addTask!=='function') {
      openBox('需要连接文章同步助手',`<p>请在桌面版 Chrome 或 Edge 安装 ${anchor('https://github.com/wechatsync/Wechatsync','Wechatsync 扩展')}，登录目标平台，刷新页面后重试。扩展需要网页访问权限，请先核对来源。</p><p>也可以直接复制文字，或导出分发包后使用 ${anchor('https://github.com/crytomato529/inkrelay/blob/main/docs/sync.md','本地工具')}。</p>`,btn('dismiss','返回')+btn('bundle','导出所选版本','download','primary'))
      return
    }
    const session=++connectSession
    openBox('正在检查登录状态','<p>等待浏览器扩展返回已登录账号，尚未提交稿件。</p>',btn('dismiss','取消'))
    const accounts=await new Promise(resolve=>{
      const timeout=setTimeout(()=>resolve([]),25000)
      try { api.getAccounts(a=>{clearTimeout(timeout);resolve(Array.isArray(a)?a:[])}) } catch {clearTimeout(timeout);resolve([])}
    })
    if(!modal.open||session!==connectSession) return
    const jobs=pkg.targets.map(t=>({t,account:accounts.find(a=>a.type===t.id)}))
    const missing=jobs.filter(j=>!j.account)
    if(missing.length) return openBox('需要登录目标平台',`<p>未检测到 ${missing.map(j=>dest(j.t.id).name).join('、')} 的登录状态。请在同一浏览器登录后重试。本次未提交。</p>`,btn('dismiss','知道了'))
    pending={jobs,api}
    openBox('确认文字草稿',jobs.map(({account,t})=>`<h3>${dest(t.id).name} · ${e(account.title||'请在平台核实账号')}</h3><p>${e(t.title)} · ${count(t.body)} 字</p>`).join('')+'<p>请核对账号与各版本内容。确认后会通过扩展分别发送文字到草稿箱，重复操作可能创建多份草稿。</p>',btn('dismiss','取消')+btn('submit','确认存草稿','send','primary'))
  }
  async function runSync(){
    if(!pending||busy) return
    const {jobs,api}=pending
    pending=null
    busy=true
    const labels={waiting:'等待',running:'发送中',done:'扩展报告已保存',failed:'扩展报告失败',unknown:'结果未知',skip:'未提交'}
    function update(){
      openBox(busy?'正在存草稿':'草稿同步结果',jobs.map(j=>`<p>${dest(j.t.id).name} · ${labels[j.state||'waiting']}</p>`).join('')+`<p>${busy?'请勿关闭或刷新页面。':'请打开平台后台核对。遇到失败或结果未知，请勿直接重发。'}</p>`,busy?'':btn('dismiss','完成'))
      modal.querySelector('[data-act=dismiss]').disabled=busy
    }
    try {
      for(const job of jobs) {
        job.state='running';update()
        job.state=await submit(api,job.account,job.t)
        if(job.state!=='done') break
        await new Promise(done=>setTimeout(done,700))
      }
    } finally {
      busy=false
      jobs.forEach(j=>{if(!j.state)j.state='skip';if(j.state==='running')j.state='unknown'})
      update()
    }
  }
  async function action(act,key) {
    const d=draft()
    const story=()=>all().find(v=>codeFor(v)===key)
    const picked=()=>model.bookmarks.find(v=>v.url===key)
    switch(act) {
      case 'detail':details(story());break
      case 'saveDetail':
        if(detailItem&&!isSaved(detailItem))model.bookmarks.unshift(subject(detailItem))
        persist();modal.close();sidebar();render();notice('已加入选题夹');break
      case 'startDetail':
        if(detailItem)addDraft(detailItem.title,'',model.bookmarks.find(v=>v.url===detailItem.url)||detailItem)
        break
      case 'shelf':go('saved');break
      case 'brief':brief();break
      case 'history':histories(d);break
      case 'inspectRev':historyInspect(d,key);break
      case 'snapshot':{
        const saved=checkpoint(d,true)
        histories(d)
        const p=document.createElement('p')
        p.textContent=saved?'已留存当前版本。':'没有添加版本。请检查内容是否为空、与上版相同或超出本机容量。'
        modal.querySelector('.content').prepend(p)
        break
      }
      case 'bringBack':{
        if(!lastHistory||blocked)throw Error('当前数据有变更，请备份并刷新后重试')
        const before={...d}
        checkpoint(d,true)
        Object.assign(d,lastHistory,{at:Date.now()})
        if(!persist()){Object.assign(d,before);throw Error('保存失败，保留原稿')}
        lastHistory=null;modal.close();render();notice('已还原稿件和平台版本')
        break
      }
      case 'copyRich':await copyRich(page==='edit'?d:d.overrides[version]||d);break
      case 'zip':download('inkrelay-'+Date.now()+'.zip',InkExport.zip(bundleOf(d)),'application/zip');break
      case 'selectAll':
        d.selected=d.selected.length===destinations.length?[]:destinations.map(p=>p.id)
        persist();render();break
      case 'menu':document.body.classList.toggle('menu');break
      case 'return':go('home');break
      case 'library':go('drafts');break
      case 'dismiss':modal.close();break
      case 'new':addDraft();break
      case 'edit':go('edit/'+key);break
      case 'toSend':checkpoint(model.drafts.find(a=>a.id===key),true);go('send/'+key);break
      case 'version':version=key;render();break
      case 'guide':guide();break
      case 'sources':credits();break
      case 'backup':backupBox();break
      case 'restore':$('#restore').click();break
      case 'import':$('#import').click();break
      case 'download':download('inkrelay-backup-'+Date.now()+'.json',JSON.stringify(model,null,2));break
      case 'raw':download('inkrelay-unreadable-'+Date.now()+'.json',lastSaved);break
      case 'restoreNow':
        if(!restore) return
        if(restoreBase!==localStorage.getItem(storageKey)) throw Error('其他窗口刚刚修改了数据，已取消恢复。请备份后重试。')
        try {localStorage.setItem(storageKey,JSON.stringify(restore))} catch {throw Error('无法写入本地存储，未导入数据')}
        lastSaved=JSON.stringify(restore)
        revisions.clear();model=restore;restore=null;storageOK=true;blocked=false;unreadable=false
        schedule();go('home');notice('备份已恢复');break
      case 'reload':await refresh();break
      case 'one':await refresh(key);break
      case 'view':model.mode=key;if(key==='cards') filter='';persist();render();break
      case 'interval':
        openBox('热榜刷新频率','<p>打开页面时自动检查一次。下列间隔仅在页面打开期间生效，更新后有新的关键词命中时会在页内提示。</p>'+[0,15,30,60].map(n=>btn('freq',n?'每 '+n+' 分钟':'仅手动刷新',model.interval===n?'check':'','choice',n)).join(''));break
      case 'freq':model.interval=Number(key);persist();schedule();modal.close();toolbar();break
      case 'expand':
        if(expanded.has(key))expanded.delete(key);else expanded.add(key)
        render();break
      case 'all':case 'rise':case 'newTrend':case 'cross':
        lens=act==='newTrend'?'new':act;topic='';if(lens==='cross')filter='';sidebar();render();break
      case 'following':lens='all';topic='*';sidebar();render();break
      case 'clear':lens='all';query=filter=topic='';full();break
      case 'watch':
        if(location.hash!=='#home') history.pushState(null,'','#home')
        route();topic=key;full();break
      case 'topicAdd':case 'topicEdit':topicBox(key);break
      case 'deleteTopic':confirmBox('删除分组','收藏和稿件会保留。','删除','deleteGroup',key,true);break
      case 'deleteGroup':
        model.topics=model.topics.filter(t=>t.id!==key)
        if(topic===key) topic=''
        persist();modal.close();sidebar();if(page==='home')render();break
      case 'saveTopic':{
        const name=$('#groupName').value.trim(),words=Array.from(new Set($('#keywords').value.split(/[,，、\n；;]/).map(a=>a.trim()).filter(Boolean)))
        if(!name||!words.length||words.length>50||words.some(w=>w.length>50)) throw Error('请填写组名和 1–50 个关键词，每个词不超过 50 字。')
        if(key) Object.assign(model.topics.find(t=>t.id===key),{name,words})
        else if(model.topics.length>=100) throw Error('最多可保存 100 个分组')
        else model.topics.push({name,words,id:id()})
        persist();modal.close();sidebar();if(page==='home')render();notice('已保存关注分组');break
      }
      case 'star':{
        const v=story()
        if(!v) return
        if(isSaved(v)) {
          if(model.bookmarks.find(a=>a.url===v.url).note) return confirmBox('移出选题夹','这条选题的备注也将移除。','移除','unstar',v.url,true)
          model.bookmarks=model.bookmarks.filter(a=>a.url!==v.url)
          notice('已移出选题夹')
        } else {
          model.bookmarks.unshift(subject(v))
          notice('已加入选题夹')
        }
        persist();sidebar();render();break
      }
      case 'note':
        openBox('选题备注',`<p>${e(picked().title)}</p><textarea id="note" aria-label="备注" maxlength="5000" placeholder="记下选题角度或需要核对的事实">${e(picked().note)}</textarea>`,btn('saveNote','保存','check','primary',key));break
      case 'saveNote':picked().note=$('#note').value.trim();persist();modal.close();render();break
      case 'remove':confirmBox(page==='saved'?'移出选题夹':'删除稿件',page==='saved'?'将一同移除备注，已有稿件不受影响。':'此稿件及各平台版本都会删除，无法撤销。','确认移除',page==='saved'?'unstar':'erase',key,true);break
      case 'unstar':case 'erase':
        if(act==='unstar')model.bookmarks=model.bookmarks.filter(v=>v.url!==key)
        else {model.drafts=model.drafts.filter(a=>a.id!==key);revisions.remove(key)}
        persist();modal.close();full();break
      case 'compose':case 'use':{
        const v=act==='compose'?story():picked()
        addDraft(v.title,'',v);break
      }
      case 'resetVersion':
        if(!d.overrides[version]) return notice('正在使用原稿')
        confirmBox('恢复原稿','当前平台单独修改的内容将被替换。','确认恢复','reset');break
      case 'reset':checkpoint(d,true);delete d.overrides[version];persist();modal.close();render();break
      case 'preview':{
        const v=page==='send'?d.overrides[version]||d:d
        openBox(v.title||'未命名稿件',`<div class="preview">${articleHTML(v.body)||'暂无正文'}</div>`,btn('dismiss','返回编辑'),true);break
      }
      case 'exportText':download('inkrelay-'+Date.now()+'.md','# '+d.title+'\n\n'+d.body,'text/markdown;charset=utf-8');break
      case 'copyBody':case 'copyTitle':{
        const v=d.overrides[version]||d
        const content=act==='copyTitle'?v.title:v.body
        if(!content.trim()) throw Error('请先填写要复制的内容')
        try {await navigator.clipboard.writeText(content);notice('已复制到剪贴板')}
        catch {openBox('请手动复制',`<textarea readonly>${e(content)}</textarea>`);modal.querySelector('textarea').select()}
        break
      }
      case 'bundle':download('inkrelay-post-'+Date.now()+'.json',JSON.stringify(bundleOf(d),null,2));modal.close();break
      case 'connect':await connect(d);break
      case 'submit':await runSync();break
    }
  }
  document.addEventListener('click',ev=>{
    const el=ev.target.closest('[data-act]')
    if(el&&!busy) action(el.dataset.act,el.dataset.key||'').catch(err=>{if(modal.open){let p=modal.querySelector('.problem');if(!p){p=document.createElement('p');p.className='problem';modal.querySelector('.content').append(p)}p.textContent=err.message}else notice(err.message)})
    else if(!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&!ev.shiftKey){
      const a=ev.target.closest('a[href^="#"]')
      if(a){ev.preventDefault();go(a.hash.slice(1))}
    }
  })
  document.addEventListener('input',ev=>{
    const el=ev.target
    if(el.id==='search'){query=el.value.trim();render();return}
    if(!['title','body'].includes(el.id))return
    const d=draft()
    checkpoint(d)
    const v=page==='edit'?d:(d.overrides[version]||={title:d.title,body:d.body})
    v[el.id]=el.value
    d.at=Date.now()
    $('#words').textContent=count(v.body)+' 字'
    if(page==='send'){
      $('#limit').textContent=[...v.title].length+(dest(version).cap?' / '+dest(version).cap:'')+' 字'
      $('#fork').textContent='独立版本'
      $('#check').textContent=problem({id:version,title:v.title,body:v.body})
    }
    persist()
  })
  document.addEventListener('change',async ev=>{
    const el=ev.target
    if(el.id==='source'){filter=el.value;render()}
    if(el.id==='chooseDraft') go('send/'+el.value)
    if(el.dataset.target){draft().selected=$$('[data-target]:checked').map(n=>n.dataset.target);persist();$('[data-act=selectAll]').textContent=draft().selected.length===destinations.length?'清空选择':'全选'}
    if(el.type!=='file'||!el.files.length) return
    const file=el.files[0]
    el.value=''
    try {
      if(file.size>10000000) throw Error('文件过大')
      const data=await file.text()
      if(el.id==='restore'){
        restore=backup(JSON.parse(data),sources)
        restoreBase=localStorage.getItem(storageKey)
        confirmBox('确认替换本机内容',`备份中有 ${restore.drafts.length} 篇稿件和 ${restore.bookmarks.length} 个选题。当前数据将被替换并清空版本历史，请确认已经备份。`,'替换并恢复','restoreNow','',true)
      } else {
        const heading=data.match(/^#\s+([^\r\n]+)\r?\n/)
        const body=data.slice(heading?.[0].length||0).trim()
        const title=heading?.[1]||file.name.replace(/\.(txt|md)$/i,'')
        if(body.length>250000||title.length>2000||data.includes('\0'))throw Error('请导入不超过 25 万字的 UTF-8 文本')
        addDraft(title,body)
      }
    } catch(err){openBox('导入失败',`<p>${err instanceof SyntaxError?'请使用拾讯导出的备份文件。':e(err.message)}</p>`)}
  })
  document.addEventListener('keydown',ev=>{
    if(modal.open)return
    if(ev.key==='Escape')document.body.classList.remove('menu')
    if(ev.key==='/'&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey&&$('#search')&&!ev.target.matches('input,textarea,select')){ev.preventDefault();$('#search').focus()}
  })
  modal.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()})
  modal.addEventListener('close',()=>{connectSession++;pending=restore=null})
  window.addEventListener('beforeunload',ev=>{if(busy||!storageOK){ev.preventDefault();ev.returnValue=true}})
  window.addEventListener('hashchange',route)
  window.addEventListener('storage',ev=>{if(ev.key===storageKey||ev.key===null){if(storageOK&&!busy&&!modal.open&&page!=='edit'&&page!=='send'){try{const data=localStorage.getItem(storageKey);model=data?backup(JSON.parse(data),sources):initial();lastSaved=data;schedule();full();return}catch{}}blocked=true;storageOK=false;notice('其他窗口已更改本机数据，请导出后刷新')}})
  route()
  refresh()
  schedule()
  if(!storageOK)backupBox()

})()
