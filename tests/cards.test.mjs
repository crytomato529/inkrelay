import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import '../core.js';
import '../export.js';
import '../cards.js';

const { paginate, wrap }=globalThis.InkCards;
const { archive }=globalThis.InkExport;
const measure=(_,px)=>px;
const unit=()=>1;

test('Chinese opening and closing marks stay with the correct phrase',()=>{
  for (const line of ['今年听说，“真的是你吗？”再见。','我读到《春夜喜雨》，非常喜欢！','自然标点（含括号）应该换行。']) {
    const rows=wrap(line,5,unit);
    assert.equal(rows.join(''),line);
    for (const row of rows) {
      assert.ok(row.length<=5);
      assert.doesNotMatch(row,/^[，。？！）》”]|[《（“]$/);
    }
  }
});

test('wrap preserves emoji families, combining marks and words, splitting long tokens only if needed',()=>{
  const emoji='👨‍👩‍👧‍👦';
  assert.deepEqual(wrap(emoji+'a\u0301你',1,unit),[emoji,'a\u0301','你']);
  assert.deepEqual(wrap('今天 OpenAI 技术',6,unit),['今天','OpenAI','技术']);
  const name='VeryLongEnglishWordWithoutSpaces';
  assert.equal(wrap(name,5,unit).join(''),name);
});

test('long articles retain all text in page order, no overlap or clipping at every size',()=>{
  const body='一段中文，保留每一字。'.repeat(320);
  for (const size of [40,46,52]) {
    const pages=paginate({title:'文章标题',body},size,measure);
    assert.ok(pages.length>1);
    assert.equal(pages.flat().map(r=>r.text).join(''),'文章标题'+body);
    for (const page of pages) {
      assert.ok(page.length);
      let y=152;
      for (const row of page) {
        assert.ok(row.y>=y);
        assert.ok(row.text.length*row.px<=904);
        y=row.y+row.height;
        assert.ok(y<=1288);
      }
    }
  }
});

test('heading is kept with the following paragraph, title is optional and line endings are normalized',()=>{
  const body=('一句话。\r\n'.repeat(10)+'## 分节\r\n'+'内容'.repeat(20)+'\r\n**重点**\r\n').repeat(3);
  const pages=paginate({body},46,measure);
  assert.ok(pages.length>1);
  assert.ok(pages.every(p=>p.at(-1).kind!=='head'));
  assert.equal(pages.flat().filter(r=>r.kind==='head').length,3);
  assert.equal(pages.flat().at(-1).text,'重点');
  assert.equal(paginate({title:'只有标题'},46,measure)[0][0].kind,'title');
});

test('blank and excessive content are not silently exported',()=>{
  assert.throws(()=>paginate({body:' \n '},46,measure),/请先/);
  assert.throws(()=>paginate({body:'文'.repeat(30000)},52,measure),/60 页/);
  assert.throws(()=>paginate({body:'文'.repeat(60001)},52,measure),/过长/);
});

test('binary ZIP preserves PNG bytes and rejects traversal, empty or repeated paths',()=>{
  const image=Uint8Array.of(137,80,78,71,13,10,26,10,0,255);
  const data=Buffer.from(archive([['01.png',image],['02.png',image]]));
  assert.equal(data.readUInt32LE(14),crc32(image));
  assert.deepEqual([...data.subarray(36,36+image.length)],[...image]);
  assert.equal(data.readUInt16LE(data.length-12),2);
  for (const path of ['/x','../a','a/../b','a\\b','c:abc','a//b',''])
    assert.throws(()=>archive([[path,image]]));
  assert.throws(()=>archive([['x',image],['x',image]]));
});

test('optional cover keeps title and subtitle separate from body and never duplicates the title',()=>{
  const input={title:'会议结束以后，谁来跟进？',subtitle:'如何做出明确决定',body:'正文中的内容。'};
  const normal=paginate(input,46,measure);
  assert.equal(normal[0][0].kind,'title');
  assert.equal(normal.length,1);
  const [cover,...others]=paginate({...input,cover:true},46,measure);
  assert.equal(cover.filter(r=>r.kind==='cover').map(r=>r.text).join(''),input.title);
  assert.equal(cover.filter(r=>r.kind==='subtitle').map(r=>r.text).join(''),input.subtitle);
  assert.equal(others.flat().map(r=>r.text).join(''),input.body);
  assert.equal(paginate({cover:true,title:'独立标题'},46,measure).length,1);
  assert.throws(()=>paginate({cover:true,body:'无标题'},46,measure),/需要文章标题/);
  assert.throws(()=>paginate({cover:true,title:'字'.repeat(181)},46,measure),/精简/);
});

test('cover sizing fits even long mixed Chinese and Latin text and fails clearly on overfull pages',()=>{
  const title='设计与内容Design2026'.repeat(4),subtitle='专题编辑'.repeat(8);
  const columns=(ch,px)=>/[a-z0-9]/i.test(ch)?px*.63:px;
  const [rows]=paginate({title,subtitle,cover:true},52,columns);
  assert.equal(rows.map(r=>r.text).join(''),title+subtitle);
  let edge=200;
  for(const row of rows) {
    assert.ok(row.y>=edge);
    edge=row.y+row.height;
    assert.ok(edge<1143);
    assert.ok([...row.text].reduce((n,ch)=>n+columns(ch,row.px),0)<=904);
  }
  assert.throws(()=>paginate({cover:true,title:'标题',subtitle:'副'.repeat(400)},52,measure),/文字太多/);
});

test('a standalone separator creates a new page, excluding empty sections and preserving inline dashes',()=>{
  const body='---\r\n甲---乙\r\n  --- \r\n---\r\n第二页\r\n---\r\n';
  const pages=paginate({body},46,measure);
  assert.deepEqual(pages.map(p=>p.map(r=>r.text).join('')),['甲---乙','第二页']);
  const withCover=paginate({title:'标题',body,cover:true},46,measure);
  assert.equal(withCover.length,3);
  assert.throws(()=>paginate({body:'---\n---'},46,measure),/请先/);
  assert.throws(()=>paginate({title:'超限',cover:true,body:'内容\n---\n'.repeat(60)},46,measure),/60 页/);
});

test('an automatically generated one-line tail is rebalanced without crossing a forced break',()=>{
  const lines=Array.from({length:12},(_,i)=>'自然段'+i);
  const pages=paginate({body:lines.join('\n')+'\n---\n单独保留'},46,measure);
  assert.equal(pages.length,3);
  assert.ok(pages[1].length>=3);
  assert.deepEqual(pages.flat().map(r=>r.text),[...lines,'单独保留']);
  assert.equal(pages[2].length,1);
  for(const page of pages) {
    let bottom=152;
    for(const row of page) {
      assert.ok(row.y>=bottom);
      bottom=row.y+row.height;
      assert.ok(bottom<=1288);
    }
  }
});
