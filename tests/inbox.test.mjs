import test from 'node:test';
import assert from 'node:assert/strict';
import '../core.js';
import '../inbox.js';

const topics = [{name:'科技',words:['AI']},{name:'工作',words:['加班']}];
const at = minutes => new Date(Date.now() - minutes*60000).toISOString();
const item = (title, rank, updatedAt, props={}) => ({
  title, rank, updatedAt, source:'weibo', url:'https://example.org/' + rank, ...props
});
function storage(limit = 300) {
  let raw = null;
  return {
    getItem: () => raw,
    setItem(k, value) {
      assert.equal(k,'inkrelay.inbox.v1');
      if (JSON.parse(value).rows.length > limit) throw Error('quota');
      raw = value;
    },
    list: () => JSON.parse(raw).rows
  };
}

test('first successful snapshot per platform is read, then only new titles count', () => {
  const db = storage(), box = InkInbox.create(db);
  const a=at(8), b=at(4), c=at(2);
  assert.equal(box.ingest([item('ＡＩ 加班',9,a)], topics), 0);
  assert.equal(box.unread(), 0);
  assert.equal(box.ingest([item('AI 加班',4,b),item('AI 编程',1,b),
    item('AI 编程',3,b,{source:'zhihu'})], topics), 1);
  assert.equal(box.ingest([item('AI 加班',5,c),item('AI 编程',2,c)],topics), 0);
  const record = db.list().find(r=>r.title==='AI 加班');
  assert.deepEqual(record.groups,['科技','工作']);
  assert.equal(record.firstSeen,a);
  assert.equal(record.updatedAt,c);
  assert.equal(record.rank,5);
  assert.equal(record.bestRank,4);
  assert.equal(db.list().length,3);
  assert.equal(InkInbox.create(db).unread(),1);
});

test('stale, invalid, failed and out-of-order entries cannot raise alerts', () => {
  const db=storage(), box=InkInbox.create(db);
  box.ingest([item('普通内容',2,at(5))],topics);
  assert.equal(box.ingest([item('AI 内容',3,at(2),{stale:true}),item('AI 历史',3,at(20)),
    item('AI 链接',2,at(1),{url:'javascript:alert(1)'}),item('AI 错误',1,'bad')],topics),0);
  assert.deepEqual(db.list(),[]);
});

test('same snapshot can match newly added topics, but clearing prevents replay', () => {
  const db=storage(), box=InkInbox.create(db), rows=[item('AI 加班',1,at(4))];
  box.ingest(rows,[]);
  assert.equal(box.ingest(rows,topics),0);
  assert.equal(db.list()[0].baseline,true);
  box.clear();
  InkInbox.create(db).ingest(rows,topics);
  assert.deepEqual(db.list(),[]);
});

test('bounded retention, storage pressure, and memory fallback', t => {
  const stamp=at(2);
  const rows=Array.from({length:350},(_,i)=>item('AI 主题'+i, i+1, stamp));
  const db=storage(), small=storage(24);
  for(const store of [db,small,null]) {
    const box=InkInbox.create(store);
    box.ingest(rows,topics);
    assert.equal(box.unread(),0);
    assert.equal(box.ingest([item('AI 最新',1,at(1))],topics),1);
    assert.equal(box.unread(),1);
  }
  assert.equal(db.list().length,300);
  assert.ok(small.list().length<=24);
  const later=Date.now()+8*86400000;
  t.mock.method(Date,'now',()=>later);
  assert.equal(InkInbox.create(db).unread(),0);
});

test('failed save/write actions keep unread filters and dialog; success commits first', t => {
  const handlers={}, warning={}, scroll={scrollTop:0};
  const dialog = {
    setAttribute() {}, addEventListener(name, fn) { handlers[name]=fn; },
    querySelector(selector) {
      return selector==='.ib-error' ? warning : selector==='.ib-scroll' ? scroll : null;
    },
    showModal(){this.open=true;}, close(){this.open=false;}
  };
  const oldDocument = globalThis.document;
  t.after(() => { if (oldDocument) globalThis.document=oldDocument; else delete globalThis.document; });
  globalThis.document={createElement:()=>dialog,body:{append(){}}};
  const filter = (inbox, props) => handlers.change({target:{dataset:{inbox},...props}});
  const click = inbox => {
    const el={dataset:{inbox,ibKey:'weibo:ai 最新'},closest(){return this;}};
    handlers.click({target:el});
  };
  for (const action of ['save','write']) {
    const db=storage(), box=InkInbox.create(db);
    box.ingest([item('AI 基线',2,at(3))],topics);
    box.ingest([item('AI 最新',1,at(1))],topics);
    const callbacks = {};
    box.open(callbacks);
    filter('unread',{checked:true});
    filter('group',{value:'科技'});
    const markup=dialog.innerHTML;
    const callback = action==='save'?'onSave':'onWrite';
    callbacks[callback]=()=>false;
    click(action);
    assert.match(warning.textContent,/失败/);
    assert.equal(box.unread(),1);
    callbacks[callback]=()=>{throw Error('空间不足');};
    click(action);
    assert.equal(warning.textContent,'空间不足');
    assert.equal(dialog.innerHTML,markup);
    assert.equal(dialog.open,true);
    assert.equal(InkInbox.create(db).unread(),1);
    callbacks[callback]=row=>row.read===false && dialog.open;
    click(action);
    assert.equal(InkInbox.create(db).unread(),0);
    assert.equal(dialog.open,action==='save');
  }
});
