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
