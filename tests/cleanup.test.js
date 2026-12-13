import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makePair, eligible, verifyBatch } from '../extension/cleanup.js';
import { clearBackups, listBackups, saveTitles } from '../extension/backups.js';

const source = 'https://' + crypto.randomUUID() + '.invalid/topic?ref=private';
const target = 'https://' + crypto.randomUUID() + '.invalid/post/10';
const pair = await makePair(1, source, 2, target, '帖子');
const state = {
  running: false, stopped: false, stopping: false, total: 1, done: 1,
  opened: 1, review: 0, skipped: 0, failures: [], uncertain: [],
  cleanup: {id:'current', pairs:[pair]}
};

test('Only complete, distinct, successful cross-site pairs qualify', async () => {
  assert.equal(eligible(state), true);
  assert.equal(JSON.stringify(state).includes('private'), false);
  assert.equal(await makePair(1, source, 2, source, '帖子'), null);
  for (const change of [
    {running:true}, {stopping:true}, {stopped:true}, {total:2}, {opened:0}, {review:1},
    {skipped:1}, {failures:[{}]}, {uncertain:[1]}, {cleanup:null},
    {cleanup:{id:'old',pairs:[{...pair, targetId:1}]}},
    {total:2,done:2,opened:2,cleanup:{id:'current',pairs:[pair,pair]}}
  ]) assert.equal(eligible({...state, ...change}), false);
});

test('Never inject into a missing, unloaded or navigated pair or close a stale batch', async () => {
  let reads = 0;
  let removals = 0;
  const event = { addListener() {}, removeListener() {} };
  const tabs = {
    1: {id:1,url:source,status:'complete'},
    2: {id:2,url:target,status:'complete'}
  };
  globalThis.chrome = {
    storage: {session: {get:async () => ({batch:state})}},
    tabs: {get:async id => tabs[id], onUpdated:event, onRemoved:event, remove:async () => { removals++; }},
    scripting: {executeScript:async () => { reads++; }}
  };
  await assert.rejects(verifyBatch('previous','proof'), /本批记录已变化/);
  for (const [id,change] of [[1,{discarded:true}],[1,{frozen:true}],[2,{url:new URL('/other', target).href}],
    [2,{status:'loading'}],[1,{pendingUrl:source}],[1,{url:new URL('/other', source).href}],[2,null]]) {
    const before = tabs[id];
    tabs[id] = change && {...before,...change};
    await assert.rejects(verifyBatch('current','proof'), /旧页全部保留/);
    tabs[id] = before;
  }
  assert.equal(reads,0);
  assert.equal(removals,0);
});

function localStore() {
  const data = {settings: {address:new URL(target).origin}};
  const local = {
    get: async keys => structuredClone(keys === null ? data :
      Object.fromEntries([keys].flat().filter(key => key in data).map(key => [key, data[key]]))),
    set: async values => Object.assign(data, structuredClone(values)),
    remove: async keys => { for (const key of keys) delete data[key]; }
  };
  return { data, local };
}

test('A retry preserves duplicate headings and clearing a snapshot leaves newer records and settings', async () => {
  const {data, local} = localStore();
  globalThis.chrome = {storage: {local}};
  await saveTitles('first', ['同名', '同名']);
  const first = await listBackups();
  await saveTitles('first', ['同名', '同名']);
  assert.deepEqual(await listBackups(), first);
  assert.deepEqual(first[0].titles, ['同名', '同名']);
  await saveTitles('second', ['新的']);
  await assert.rejects(clearBackups(['settings', first[0].key]), /请选择/);
  assert.equal((await listBackups()).length, 2);
  await clearBackups(first.map(record => record.key));
  assert.deepEqual((await listBackups()).map(record => record.titles), [['新的']]);
  assert.deepEqual(data.settings, {address:new URL(target).origin});
});

test('Re-read the saved titles before closing and abort if the tab changed while saving', async () => {
  const {data, local} = localStore();
  const updated = new Set();
  const event = {addListener() {}, removeListener() {}};
  let removals = 0;
  globalThis.chrome = {
    storage: {local, session: {get: async () => ({batch:state})}},
    tabs: {
      get: async id => ({id, url:id === 1 ? source : target, status:'complete'}),
      onUpdated: {addListener:fn => updated.add(fn), removeListener:fn => updated.delete(fn)},
      onRemoved:event, remove:async () => { removals++; }
    },
    scripting: {executeScript:async ({target}) => [{
      documentId: String(target.tabId), result: {title:'帖子',text:'仅用于内容核对'}
    }]}
  };
  const {proof} = await verifyBatch('current');
  assert.deepEqual(await listBackups(), []);
  const store = local.set;
  local.set = async values => {
    for (const record of Object.values(values)) record.titles = ['截断'];
    await store(values);
  };
  await assert.rejects(verifyBatch('current', proof), /无法确认标题已备份/);
  assert.equal(removals, 0);
  await clearBackups((await listBackups()).map(record => record.key));
  local.set = async values => {
    await store(values);
    for (const fn of updated) fn(2,{status:'loading'});
  };
  await assert.rejects(verifyBatch('current', proof), /备份时标签页有变化/);
  assert.equal(removals, 0);
  assert.equal(updated.size, 0);
  assert.deepEqual((await listBackups())[0].titles, ['帖子']);
  assert.ok(!JSON.stringify(data).includes('仅用于内容核对'));
});
