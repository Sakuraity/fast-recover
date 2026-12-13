const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const withBrowser = require('../tools/browser.cjs');
const { startFixtures } = require('../tools/fixtures.cjs');

let oldOrigin;
let origin;
const headline = '示例帖一 & 拍摄参数';
const oldTitle = headline + ' - 示例交流区';
let oldLoads = 0;
const requested = [];
const errors = [];

function fixture(url) {
  if (url.origin === oldOrigin) {
    oldLoads++;
    const title = { '/1': headline, '/2': '示例帖二，海边风景？', '/3': '示例三', '/4': '准备关闭' }[url.pathname];
    const suffix = { '/1': ' - 示例交流区', '/2': ' - 示例交流区', '/3': ' - 旅行 - 示例论坛 - Powered by Discuz!', '/4': '｜示例论坛' }[url.pathname];
    return '<title>' + title + suffix + '</title><h1 id="thread_subject">' + title + '</h1><textarea>旧页未保存内容</textarea>';
  }
  requested.push(url.href);
  const result = '<a href="/post/17">' + headline + '</a>';
  switch (url.pathname) {
    case '/batch': return '<form action="/batch-results"><input type="search" name="q"><button>搜索</button></form>';
    case '/batch-results': {
      const q = url.searchParams.get('q');
      if (q === headline) return '<a href="/found/1">' + headline + '</a>';
      if (q === '示例帖二，海边风景？') return '<a href="/found/2">示例帖二，海边风景？</a>';
      if (q === '示例笔记') return '<a href="/found/3">示例笔记</a><a href="/found/4">示例笔记</a>';
      return '没有结果';
    }
    case '/found/1': case '/found/2': return '<h1>新站帖子</h1>';
    case '/': return '<form action="/results" target="_blank"><input name="q" type="search"><button>搜索</button></form>';
    case '/post-search': return '<form action="/post-results" method="post"><input name="srchtxt" type="text"><button>搜索</button></form>';
    case '/post-results': return result;
    case '/results':
      return url.searchParams.get('q') === headline ? result + result : '没有结果';
    case '/multiple': return result + '<a href="/post/25">' + headline + '</a>';
    case '/spa': return '<button aria-label="搜索" onclick="document.querySelector(\'section\').hidden=false">搜索</button>' +
      '<section hidden><div role="search"><input placeholder="输入关键词搜索"><button id="send">搜索</button></div><article></article></section>' +
      '<script>document.querySelector("#send").onclick = () => {if (document.querySelector("input").value === ' + JSON.stringify(headline) + ') setTimeout(()=>document.querySelector("article").innerHTML=' + JSON.stringify(result) + ', 350)}</script>';
    case '/unrelated': return '<form action="/bad"><input name="account"><input type="password"><button>登录</button></form>';
    case '/untrusted': return '<form action="' + oldOrigin + '/search"><input name="q"><button>搜索</button></form>';
    case '/post/17': return '<title>找到了</title><h1>' + headline + '</h1>';
    default: return '<h1>意外地址</h1>';
  }
}
async function check(context, worker) {
  context.setDefaultTimeout(6500);
  context.on('weberror', e => errors.push(e.error().message));
  const ext = new URL(worker.url()).host;
  const popupURL = 'chrome-extension://' + ext + '/popup.html';
  const other = context.pages()[0];
  await other.goto(oldOrigin + '/2');
  const old = await context.newPage();
  await old.goto(oldOrigin + '/1');
  await old.locator('textarea').fill('仍在编辑的正文');
  const discardedId = await worker.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    const discarded = await chrome.tabs.discard(tab.id);
    if (!discarded.discarded) throw new Error('Fixture was not discarded');
    return discarded.id;
  }, oldOrigin + '/2');
  const popup = await context.newPage();
  await popup.goto(popupURL);
  await popup.locator('#home').screenshot({path: 'test-results/empty.png'});
  await old.bringToFront();
  await popup.reload();
  await popup.waitForFunction(() => document.querySelector('#title').value);
  assert.equal(await popup.locator('#title').inputValue(), headline);
  await popup.bringToFront();
  await popup.locator('#home').screenshot({path: 'test-results/active.png'});
  await popup.locator('#variant').selectOption({ label: '标签页标题' });
  assert.equal(await popup.locator('#title').inputValue(), oldTitle);
  await popup.locator('#shorten').click();
  assert.equal(await popup.locator('#title').inputValue(), headline);
  await popup.locator('#pick').click();
  await popup.locator('#library').waitFor();
  await popup.locator('#library').screenshot({path: 'test-results/tabs.png'});
  assert.equal(await popup.locator('.item').count(), 2);
  await popup.locator('.item').filter({hasText:'海边风景'}).click();
  assert.equal(await popup.locator('#title').inputValue(), '示例帖二，海边风景？');
  assert.equal(await worker.evaluate(async id => (await chrome.tabs.get(id)).discarded, discardedId), true);
  await popup.locator('#pick').click();
  const backup = popup.waitForEvent('download');
  await popup.locator('#saveAll').click();
  assert.match(await fs.readFile(await (await backup).path(), 'utf8'), /海边风景/);
  assert.equal(await worker.evaluate(async id => (await chrome.tabs.get(id)).discarded, discardedId), true);
  console.log('PASS  selected and exported a discarded tab without waking it');
  await popup.locator('#filter').fill('拍摄');
  assert.equal(await popup.locator('.item').count(), 1);
  const download = popup.waitForEvent('download');
  await popup.locator('#saveAll').click();
  const txt = await fs.readFile(await (await download).path(), 'utf8');
  assert.equal(txt.replace(/^\uFEFF/, ''), oldTitle);
  await popup.locator('.item').first().click();
  assert.equal(await popup.locator('#title').inputValue(), headline);
  await popup.locator('#shorten').click();
  assert.equal(await popup.locator('#title').inputValue(), oldTitle);
  await popup.locator('#shorten').click();
  await popup.locator('#site').fill(origin);
  await popup.locator('#home').screenshot({path: 'test-results/main.png'});
  await popup.emulateMedia({colorScheme: 'dark'});
  await popup.waitForTimeout(200);
  await popup.locator('#home').screenshot({path: 'test-results/dark.png'});
  console.log('PASS  current heading, open tabs picker, suffix, TXT export');
  const created = context.waitForEvent('page');
  await popup.locator('#go').click();
  const page = await created;
  await page.waitForURL(origin + '/post/17');
  console.log('PASS  form search in a new tab and unique link');
  assert.equal(requested.filter(u => u.includes('/results?')).length, 1);
  const driver = await context.newPage();
  await driver.goto(popupURL);
  await driver.waitForFunction(() => document.querySelector('#site').value);
  assert.equal(await driver.locator('#site').inputValue(), origin);
  // Pick a discarded tab with other tabs to its right, then edit its title.
  const picker = await context.newPage();
  await picker.goto(popupURL);
  await picker.locator('#pick').click();
  await picker.locator('.item').filter({hasText:'海边风景'}).click();
  assert.equal(await picker.locator('#title').inputValue(), '示例帖二，海边风景？');
  await picker.locator('#site').fill(origin + '/results?q=fr123');
  await picker.locator('#openExact').uncheck();
  const nearby = context.waitForEvent('page');
  await picker.locator('#go').click();
  const result = await nearby;
  await result.waitForURL('**/results?*');
  assert.equal(new URL(result.url()).searchParams.get('q'), '示例帖二，海边风景？');
  const neighbor = await worker.evaluate(async id => {
    const source = await chrome.tabs.get(id);
    const [right] = await chrome.tabs.query({windowId: source.windowId, index: source.index + 1});
    return {url: right?.url, asleep: source.discarded};
  }, discardedId);
  assert.deepEqual(neighbor, {url: result.url(), asleep: true});
  console.log('PASS  result immediately right of selected sleeping tab, without waking it');
  async function search(path, openExact = true) {
    const next = context.waitForEvent('page');
    const response = await driver.evaluate(({address, title, openExact}) =>
      chrome.runtime.sendMessage({type: 'start', settings: {address, openExact}, title}),
      {address: origin + path, title: headline, openExact});
    assert.ok(response.ok, response.error);
    return next;
  }
  const spa = await search('/spa');
  await spa.waitForURL(origin + '/post/17');
  console.log('PASS  hidden search field with dynamic SPA results');
  const post = await search('/post-search');
  await post.waitForURL(origin + '/post/17');
  assert.deepEqual(posted, [headline]);
  console.log('PASS  forum POST form');
  const template = await search('/results?q=fr123');
  await template.waitForURL(origin + '/post/17');
  console.log('PASS  URL template and special characters');
  const multiple = await search('/multiple?q={q}');
  const manual = await search('/', false);
  const login = await search('/unrelated');
  const crossSite = await search('/untrusted');
  await manual.waitForURL('**/results?*');
  await multiple.waitForSelector('html > div');
  await login.waitForSelector('html > div', {timeout:16000});
  await crossSite.waitForSelector('html > div', {timeout:16000});
  assert.ok(multiple.url().startsWith(origin + '/multiple?'));
  assert.ok(manual.url().startsWith(origin + '/results?'));
  assert.equal(await login.locator('input').first().inputValue(), '');
  assert.equal(await crossSite.locator('input').first().inputValue(), '');
  console.log('PASS  duplicates, manual choice, login and external form left untouched');
  assert.equal(oldLoads, 2);
  assert.equal(old.url(), oldOrigin + '/1');
  assert.equal(await worker.evaluate(async id => (await chrome.tabs.get(id)).discarded, discardedId), true);
  assert.equal(await old.locator('textarea').inputValue(), '仍在编辑的正文');
  assert.equal(await old.evaluate(() => performance.getEntriesByType('navigation')[0].type), 'navigate');
  assert.deepEqual(errors, []);
  console.log('PASS  old tabs opened once each, unsaved edits retained, no errors');
  await require('./batch.cjs')({context, worker, oldOrigin, origin, popupURL, requested, headline, discardedId});
  assert.equal(oldLoads, 4);
  assert.equal(await old.locator('textarea').inputValue(), '仍在编辑的正文');
  assert.deepEqual(errors, []);
}
const posted = [];
async function withoutOptionalPermissions(context, worker) {
  const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
  assert.equal(manifest.name, '找回页面 · Fast Recover');
  assert.ok(!manifest.permissions.includes('history'));
  const popup = context.pages()[0];
  // Leave a trailing tab so inserting at the end cannot pass this check.
  const sourceId = await worker.evaluate(async () => {
    const source = await chrome.tabs.create({url: 'about:blank', active: true});
    await chrome.tabs.create({url: 'about:blank', active: false});
    return source.id;
  });
  await popup.goto(await worker.evaluate(() => chrome.runtime.getURL(chrome.runtime.getManifest().action.default_popup)));
  await popup.locator('#title').fill(headline);
  await popup.locator('#site').fill(origin + '/results?q=fr123');
  await popup.locator('#openExact').uncheck();
  const next = context.waitForEvent('page', {timeout: 5000});
  await popup.locator('#go').click();
  const page = await next;
  await page.waitForURL('**/results?*');
  assert.equal(new URL(page.url()).searchParams.get('q'), headline);
  const adjacent = await worker.evaluate(async id => {
    const source = await chrome.tabs.get(id);
    const [active] = await chrome.tabs.query({active: true, windowId: source.windowId});
    return active.index === source.index + 1;
  }, sourceId);
  assert.equal(adjacent, true);
  assert.equal(await worker.evaluate(() => chrome.permissions.contains({permissions:['tabs']})), false);
  console.log('PASS  result immediately right of current tab without optional permissions');
}
async function main() {
  await fs.mkdir('test-results', {recursive: true});
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://' + req.headers.host);
    if (![oldOrigin, origin].includes(url.origin)) return res.writeHead(403).end();
    if (url.pathname === '/favicon.ico') return res.writeHead(204).end();
    if (req.method === 'POST') {
      let text = '';
      for await (const chunk of req) text += chunk;
      posted.push(new URLSearchParams(text).get('srchtxt'));
    }
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
    res.end('<!doctype html><meta charset="utf-8">' + fixture(url));
  });
  [oldOrigin, origin] = await startFixtures(server);
  try {
    await withBrowser(withoutOptionalPermissions, {projectRoot: true});
    await withBrowser(withoutOptionalPermissions);
    await withBrowser(withoutOptionalPermissions, {packaged: true});
    requested.length = 0;
    await withBrowser(check, {fixtures: true});
  } finally { server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
