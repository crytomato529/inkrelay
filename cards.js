'use strict';
(() => {
  const themes = {
    paper: ['#fbf8f0','#242b29','#aa4a30','#ded7c6'],
    jade: ['#0b3c34','#f3f5e9','#bcdf9a','#37655b'],
    apricot: ['#ffebd9','#42261d','#bc431b','#e6b395']
  };
  const sans = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const serif = '"Songti SC","STSong","SimSun",serif';
  const width = 904, top = 152, bottom = 1288, maxPages = 60;
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN',{ granularity:'grapheme' }) : null;
  const split = text => segmenter ? Array.from(segmenter.segment(text), s=>s.segment) : [...text];
  const left = /[「『“‘《〈（【〔〖［({\[]/;
  const right = /[」』”’》〉）】〕〗］、，。！？；：…,.!?;:%％)\]}]/;
  const word = /[a-zA-Z0-9_]/;
  const pad = n => String(n).padStart(2,'0');

  // Pick the latest legal break, keeping Latin words and Chinese punctuation together.
  function wrap(text, limit, advance) {
    const chars = split(text), lines = [];
    let start = 0;
    while (start < chars.length) {
      let end = start, sum = 0, legal = 0;
      while (end < chars.length) {
        const ch = chars[end], w = advance(ch);
        if (sum+w > limit && end > start) break;
        sum += w;
        const next = chars[++end];
        if (!next || (!left.test(ch) && !right.test(next) && !(word.test(ch) && word.test(next)))) legal = end;
      }
      let stop = end === chars.length ? end : legal || end;
      // Avoid leaving a single trailing Chinese character on its own line.
      if (chars.length-stop === 1 && stop-start >= 4 && !right.test(chars[stop-1])
          && !left.test(chars[stop-2]) && !word.test(chars[stop-1])
          && advance(chars[stop-1])+advance(chars[stop]) <= limit) stop--;
      const line = chars.slice(start,stop).join('').trim();
      if (line) lines.push(line);
      start = stop;
    }
    return lines;
  }

  // The first and last sections on either side of a manual break are independent.
  // Move a few lines back to a short final page without splitting a short paragraph.
  function balance(pages) {
    const last=pages.at(-1), prior=pages.at(-2);
    if (!prior || last.length>=3 || prior.length<6) return;
    const target=Math.min(6,Math.floor((last.length+prior.length)/2));
    let best=0, score=Infinity;
    for(let n=2;n<=target-last.length+1 && prior.length-n>=4;n++) {
      const prev=prior.at(-n-1), first=prior.at(-n);
      if (first.kind==='title' || prev.kind!=='body') continue;
      const splitPara=first.block===prev.block;
      if (splitPara && prior.at(-n-2)?.block!==prev.block) continue;
      if (splitPara && prior.at(1-n).block!==first.block) continue;
      const gap=prior.at(-1).block===last[0].block ? 0 : last[0].kind==='head'?37:23;
      const used=prior.at(-1).y+prior.at(-1).height-first.y;
      if (last.at(-1).y+last.at(-1).height+used+gap>bottom) continue;
      const penalty=Math.abs(target-last.length-n)+(splitPara?1.5:0);
      if (penalty<score) {best=n;score=penalty;}
    }
    if (!best) return;
    const moved=prior.splice(-best);
    const shift=moved[0].y-top;
    for (const row of moved) row.y-=shift;
    const tail=moved.at(-1);
    const gap=tail.block===last[0].block ? 0 : last[0].kind==='head'?37:23;
    for (const row of last) row.y+=tail.y+tail.height+gap-top;
    last.unshift(...moved);
  }

  function coverPage(title,subtitle,measure) {
    if (!title) throw Error('独立封面需要文章标题，请先补充标题。');
    if (split(title).length>180) throw Error('封面标题过长，请精简标题或关闭独立封面。');
    const sub=subtitle?wrap(subtitle,width,ch=>measure(ch,46,'subtitle')):[];
    const extra=sub.length ? 60+sub.length*69 : 0;
    for (const px of [122,110,98,88,78,68,60,54]) {
      const advance=ch=>measure(ch,px,'cover');
      const height=Math.round(px*1.24);
      let lines=wrap(title,width,advance);
      if (lines.length*height+extra>880) continue;
      // Prefer complete phrases and avoid a very short last line on the cover.
      if (lines.length>1) {
        const average=split(title).reduce((n,ch)=>n+advance(ch),0)/lines.length;
        const tokens=segmenter?Array.from(new Intl.Segmenter('zh-CN',{granularity:'word'}).segment(title),s=>s.segment):split(title);
        const groups=[];
        let line='',used=0;
        for(const token of tokens) {
          const w=split(token).reduce((n,ch)=>n+advance(ch),0);
          if (used && !right.test(token[0]) && !left.test(line.at(-1))
              && (used+w>width || (used>=average*.78 && (right.test(line.at(-1)) || used+w>average+px*.5)))) {
            groups.push(line.trim());line='';used=0;
          }
          line+=token;used+=w;
        }
        if (line.trim()) groups.push(line.trim());
        if(groups.length===lines.length && groups.every(s=>s && split(s).reduce((n,ch)=>n+advance(ch),0)<=width)) lines=groups;
      }
      const start=Math.round(684-(lines.length*height+extra)/2);
      return [
        ...lines.map((text,i)=>({text,y:start+i*height,px,height,kind:'cover'})),
        ...sub.map((text,i)=>({text,y:start+lines.length*height+60+i*69,px:46,height:69,kind:'subtitle'}))
      ];
    }
    throw Error('封面文字太多，请精简标题或副标题。');
  }

  function paginate(input, size, measure) {
    const title = (input.title || '').trim().replace(/\s+/g,' ');
    const body = (input.body || '').trim().replace(/\r\n?/g,'\n');
    if (title.length + body.length > 60000) throw Error('文章过长，请分段生成卡片。');
    const sections=body.split(/^[ \t]*---[ \t]*$/m).map(s=>s.trim()).filter(Boolean);
    if (!title && !sections.length) throw Error('请先填写标题或正文，再生成图文卡片。');
    const pages=[];
    if (input.cover) pages.push(coverPage(title,(input.subtitle||'').trim().replace(/\s+/g,' '),measure));
    if (!input.cover && !sections.length) sections.push('');
    for (const [i,section] of sections.entries()) {
      pages.push(...layout(!input.cover && !i ? title : '',section,size,measure));
      if (pages.length>maxPages) throw Error('超过 60 页，请缩小字号或分段生成。');
    }
    return pages;
  }

  function layout(title,body,size,measure) {
    const blocks = [];
    if (title) blocks.push({ text:title, kind:'title', px:title.length > 34 ? 66 : 80 });
    for (const line of body.split('\n')) {
      const heading = /^#{1,3}\s+/.test(line.trim());
      const text = line.trim().replace(/^#{1,3}\s+/,'').replace(/\*\*([^*]+)\*\*/g,'$1').replace(/\t/g,'  ');
      if (text) blocks.push({ text, kind:heading?'head':'body', px:heading?size+10:size });
    }
    for (const block of blocks) {
      const { text, kind, px } = block;
      const advance = ch=>measure(ch,px,kind);
      block.lines = wrap(text,width,advance);
      block.height = Math.round(px * (kind==='body' ? 1.61 : 1.34));
      // Balance short two-line headlines without increasing their line count.
      if (kind==='title' && block.lines.length===2) {
        const letters=split(text);
        const total=letters.reduce((n,ch)=>n+advance(ch),0);
        let score=Infinity;
        const parts=segmenter
          ? new Intl.Segmenter('zh-CN',{granularity:'word'}).segment(text)
          : letters;
        let start='', used=0;
        for (const part of parts) {
          const token=part.segment || part;
          start+=token;
          used+=split(token).reduce((n,ch)=>n+advance(ch),0);
          const tail=text.slice(start.length).trim();
          if(!tail || right.test(tail[0]) || left.test(start.at(-1)) || used>width || total-used>width) continue;
          const delta=Math.abs(used-total/2) - (right.test(start.at(-1))?px*.7:0);
          if (delta<score) {block.lines=[start.trim(),tail];score=delta;}
        }
      }
    }
    const pages = [[]];
    let y = top;
    for (let b=0; b<blocks.length; b++) {
      const { lines, height, kind, px } = blocks[b];
      for (let i=0;i<lines.length;i++) {
        let page = pages.at(-1);
        const prior = page.at(-1);
        const gap = i || !prior ? 0 : prior.kind==='title' ? 48 : kind==='head' ? 37 : 23;
        const remaining = lines.length-i;
        const next = blocks[b+1];
        const after = kind!=='body' && next
          ? (kind==='title'?48:next.kind==='head'?37:23)+next.height*Math.min(2,next.lines.length) : 0;
        const pair = remaining === 1 ? height+after : remaining===2 ? 2*height+after : i===0 ? 2*height : height;
        if (page.length && y+gap+pair>bottom) {
          if (pages.length>=maxPages) throw Error('超过 60 页，请缩小字号或分段生成。');
          page = [];
          pages.push(page);
          y = top;
        } else y += gap;
        page.push({ text:lines[i], y, px, height, kind, block:b });
        y += height;
      }
    }
    balance(pages);
    return pages;
  }

  function font(px,kind,style) {
    const normal=kind==='body' || kind==='subtitle';
    const face = style==='paper' && !normal ? serif : sans;
    return (normal?'400 ':'700 ')+px+'px '+face;
  }
  function coverArt(ctx,style) {
    const [, ,accent,line]=themes[style];
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,1080,232);ctx.clip();
    ctx.strokeStyle=line;ctx.lineWidth=3;
    for(let r=48;r<=286;r+=19) {
      ctx.beginPath();ctx.arc(1020,-64,r,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();ctx.rect(0,1143,1080,183);ctx.clip();
    ctx.fillStyle=accent;
    ctx.beginPath();ctx.arc(812,1255,72,0,2*Math.PI);ctx.fill();
    ctx.fillStyle=themes[style][0];
    for (const [x,y] of [[645,1467],[1046,1429]]) {
      ctx.beginPath();ctx.arc(x,y,211,0,2*Math.PI);ctx.fill();
      ctx.strokeStyle=accent;ctx.lineWidth=3;
      for(let r=211;r>=99;r-=13) {
        ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function draw(ctx,pages,index,style,title,author,label) {
    const [bg,ink,accent,line] = themes[style];
    const rows = pages[index], cover=rows[0].kind==='cover';
    ctx.fillStyle=bg;
    ctx.fillRect(0,0,1080,1440);
    ctx.textBaseline='middle';
    ctx.textAlign='left';
    ctx.fillStyle=line;
    if (!cover) ctx.fillRect(88,103,904,2);
    else coverArt(ctx,style);
    ctx.fillRect(88,1326,904,2);
    ctx.fillStyle=accent;
    if (style==='jade') {
      for(let i=0;i<3;i++) ctx.fillRect(88+i*17,52-i*7,10,24+i*7);
    } else if (style==='apricot') {
      ctx.beginPath();ctx.arc(111,74,23,Math.PI,2*Math.PI);ctx.fill();
      ctx.fillRect(88,80,46,3);
    } else {
      ctx.save();ctx.translate(110,62);ctx.rotate(Math.PI/4);
      ctx.fillRect(-14,-14,28,28);ctx.restore();
    }
    ctx.font='600 '+(cover?34:29)+'px '+sans;
    if (label || (index && title)) {
      const parts=split(label || title);
      ctx.fillStyle=ink;
      ctx.fillText(parts.slice(0,23).join('')+(parts.length>23?'…':''),156,62,777);
    }
    ctx.fillStyle=accent;
    if (!cover) for (let j=0;j<3;j++) ctx.fillRect(935+22*j,58,10,10);
    else ctx.fillRect(88,rows[0].y-54,108,10);
    const solo = rows.every(r=>r.kind==='title') && pages.length===1;
    const offset = solo ? Math.max(0,(bottom-rows.at(-1).y-rows.at(-1).height)/2-45) : 0;
    for (const row of rows) {
      ctx.font=font(row.px,row.kind,style);
      ctx.fillStyle=row.kind==='head'||row.kind==='subtitle'?accent:ink;
      ctx.fillText(row.text,88,row.y+offset+row.height*.46,width);
    }
    if (author) {
      ctx.fillStyle=ink;
      ctx.font='600 '+(cover?38:29)+'px '+sans;
      if (cover) ctx.fillText(author,88,1228,550);
      else {
        ctx.textAlign='right';
        ctx.fillText(author,index<pages.length-1?873:992,1374,580);
        ctx.textAlign='left';
      }
    }
    ctx.fillStyle=accent;
    ctx.fillRect(88,1324,Math.round(width*(index+1)/pages.length),6);
    ctx.font='bold 30px '+sans;
    ctx.fillText(pad(index+1)+'  /  '+pad(pages.length),88,1374);
    if (index<pages.length-1) {
      ctx.fillRect(927,1372,62,4);
      ctx.beginPath();ctx.moveTo(970,1358);ctx.lineTo(992,1374);ctx.lineTo(970,1390);
      ctx.strokeStyle=accent;ctx.lineWidth=4;ctx.stroke();
    }
  }

  const png = canvas=>new Promise((resolve,reject)=>canvas.toBlob(
    blob=>blob?resolve(blob):reject(Error('无法生成图片，请尝试升级浏览器。')),'image/png'));
  function download(blob,name) {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function open(input={}) {
    const title = String(input.title||'').trim().replace(/\s+/g,' ');
    const body = String(input.body||'');
    const dialog=document.createElement('dialog');
    dialog.className='ink-cards';
    dialog.setAttribute('aria-label','生成图文卡片');
    dialog.innerHTML='<div class="ic-bar"><h2>图文卡片</h2><button class="ic-x" aria-label="关闭">×</button></div>'+
      '<div class="ic-layout"><div class="ic-stage"><canvas width="1080" height="1440" aria-label="图文卡片预览"></canvas>'+
      '<div class="ic-nav"><button class="ic-prev" aria-label="上一页">‹</button><output aria-live="polite"></output><button class="ic-next" aria-label="下一页">›</button></div></div>'+
      '<div class="ic-opts"><div><b>配色</b><div class="ic-group">'+
      '<button data-ic-style="paper">素纸</button><button data-ic-style="jade">松绿</button><button data-ic-style="apricot">杏橙</button></div></div>'+
      '<div><b>正文字号</b><div class="ic-group"><button data-ic-size="40">小</button><button data-ic-size="46">中</button><button data-ic-size="52">大</button></div></div>'+
      '<label class="ic-toggle"><input class="ic-cover" type="checkbox">独立封面</label>'+
      '<label class="ic-sub" hidden>副标题<input class="ic-subtitle" maxlength="48" placeholder="可选，最多 48 字"></label>'+
      '<section class="ic-fields"><label>角标<input class="ic-label" maxlength="16" placeholder="栏目名称"></label>'+
      '<label>署名<input class="ic-author" maxlength="16" placeholder="作者名称"></label></section>'+
      '<p class="ic-note" role="status"></p><div class="ic-buttons"><button class="ic-single">下载当前页</button>'+
      '<button class="ic-all primary">全部打包 ZIP</button></div></div></div>';
    document.body.append(dialog);
    const get=sel=>dialog.querySelector(sel);
    const canvas=get('canvas'), ctx=canvas.getContext('2d');
    const note=get('.ic-note'), prev=get('.ic-prev'), next=get('.ic-next');
    const single=get('.ic-single'), all=get('.ic-all');
    const file=[...(title || '图文卡片').replace(/[\\/:*?"<>|\p{Cc}]/gu,'_')].slice(0,48).join('');
    const info='正文单独一行 --- 可手动分页。\n1080 × 1440 px · PNG · 本机生成';
    const cover=get('.ic-cover'), subtitle=get('.ic-subtitle'), author=get('.ic-author'), label=get('.ic-label');
    cover.checked=input.cover===true;
    subtitle.value=String(input.subtitle||'');
    author.value=String(input.author||'');
    label.value=String(input.label||'');
    let style='paper', size=46, pages=[], index=0, busy=false;
    function renderPage(context,n) {
      draw(context,pages,n,style,title,author.value.trim(),label.value.trim());
    }
    function preview() {
      prev.disabled=busy || index===0;
      next.disabled=busy || index>=pages.length-1;
      single.disabled=all.disabled=busy || !pages.length;
      get('output').textContent=pages.length?(index+1)+' / '+pages.length:'无预览';
      if (pages.length) renderPage(ctx,index);
      else ctx.clearRect(0,0,1080,1440);
      for (const field of [cover,subtitle,author,label]) field.disabled=busy;
      for (const btn of dialog.querySelectorAll('.ic-group button')) {
        btn.disabled=busy;
        btn.setAttribute('aria-pressed',String(btn.dataset.icStyle===style || Number(btn.dataset.icSize)===size));
      }
    }
    function reset() {
      const widths=new Map();
      get('.ic-sub').hidden=!cover.checked;
      try {
        pages=paginate({ title, body, cover:cover.checked, subtitle:subtitle.value },size,(ch,px,kind)=>{
          const key=kind+px+ch;
          if(!widths.has(key)) {
            ctx.font=font(px,kind,style);
            widths.set(key,ctx.measureText(ch).width);
          }
          return widths.get(key);
        });
        note.textContent=info;
      } catch(error) { pages=[]; note.textContent=error.message; }
      index=Math.min(index,Math.max(0,pages.length-1));
      preview();
    }
    async function save(batch) {
      if (!pages.length || busy) return;
      busy=true; preview();
      try {
        if (batch) {
          const files=[];
          const buffer=document.createElement('canvas');
          buffer.width=1080;buffer.height=1440;
          const output=buffer.getContext('2d');
          for (let n=0;n<pages.length;n++) {
            if (!dialog.open) return;
            note.textContent='正在生成第 '+(n+1)+' / '+pages.length+' 页…';
            renderPage(output,n);
            const blob=await png(buffer);
            files.push([pad(n+1)+'.png',new Uint8Array(await blob.arrayBuffer())]);
          }
          if (dialog.open) download(new Blob([globalThis.InkExport.archive(files)],{type:'application/zip'}),file+'-图文卡片.zip');
        } else {
          const blob=await png(canvas);
          if (dialog.open) download(blob,file+'-'+pad(index+1)+'.png');
        }
        note.textContent=info;
      } catch { note.textContent='图片生成失败，请尝试逐页下载。'; }
      finally { busy=false; if(dialog.open) preview(); }
    }
    function turn(step) {
      if(busy || index+step<0 || index+step>=pages.length) return;
      index+=step;preview();
    }
    get('.ic-x').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    dialog.onkeydown=ev=>{
      ev.stopPropagation();
      if (ev.target.matches('input:not([type=checkbox])')) return;
      if(ev.key==='ArrowLeft') turn(-1);
      if(ev.key==='ArrowRight') turn(1);
    };
    prev.onclick=()=>turn(-1);next.onclick=()=>turn(1);
    single.onclick=()=>save(false);all.onclick=()=>save(true);
    cover.onchange=subtitle.oninput=()=>{index=0;reset();};
    author.oninput=label.oninput=preview;
    for (const btn of dialog.querySelectorAll('.ic-group button')) btn.onclick=()=>{
      if (btn.dataset.icStyle) style=btn.dataset.icStyle;
      if (btn.dataset.icSize) size=Number(btn.dataset.icSize);
      reset();
    };
    dialog.showModal();
    reset();
  }

  globalThis.InkCards={ open, paginate, wrap };
})();
