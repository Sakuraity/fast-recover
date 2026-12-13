// Local fixtures for pages that used to remain on the homepage.
const assert = require('node:assert/strict');
const http = require('node:http');
const withBrowser = require('../tools/browser.cjs');
const { startFixtures } = require('../tools/fixtures.cjs');

const term = '动态搜索示例 & 35mm';
const form = '<form action="/results"><input type="search" name="q"><button type="submit">搜索</button></form>';
const submit = 'location.href="/results?q="+encodeURIComponent(document.querySelector("input").value)';
const homes = {
  nested: '<div class="search-bar"><div class="search-field"><input class="search-input" placeholder="搜索"></div>' +
    '<button aria-label="搜索" onclick=\'' + submit + '\'><svg></svg></button></div>',
  replace: form + '<script>document.querySelector("input").oninput = function(){ this.outerHTML = this.outerHTML; }</script>',
  delayed: '<main></main><script>setTimeout(()=>document.querySelector("main").innerHTML=' + JSON.stringify(form) + ', 5100)</script>',
  slow: form + '<img src="/slow-image">',
  disabled: '<div role="search"><input type="search"><button disabled onclick=\'' + submit + '\'>搜索</button></div>' +
    '<script>document.querySelector("input").oninput=()=>setTimeout(()=>document.querySelector("button").disabled=false,700)</script>',
  cancelled: '<div role="search"><input type="search"><button disabled onclick=\'' + submit + '\'>搜索</button></div>',
  login: '<form action="/login"><input name="q"><input type="password" autocomplete="current-password"><button>登录</button></form>',
};
const hits = [];
let oldLoads = 0;
let batchLoads = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://' + req.headers.host);
  const path = url.pathname.slice(1);
  if (path === 'slow-image') {
    const timer = setTimeout(() => res.writeHead(204).end(), 16000);
    res.on('close', () => clearTimeout(timer));
    return;
  }
  if (path === 'favicon.ico') return res.writeHead(204).end();
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8','Cache-Control':'no-store'});
  if (path.startsWith('old/')) {
    oldLoads++;
    return res.end('<title>' + term + ' - 示例交流区</title>');
  }
  if (path === 'mixed') {
    const cases = [homes.replace, '<div role="search"><input type="search" oninput="this.value = this.value.slice(0,2)"><button>搜索</button></div>',
      homes.nested, '<div role="search"><input type="search"><button>搜索</button></div>', homes.disabled];
    return res.end(cases[batchLoads++]);
  }
  if (path === 'results') {
    const q = url.searchParams.get('q');
    hits.push(q);
    return res.end('<a href="/post">' + term + '</a>');
  }
  res.end(homes[path] ?? '<h1>文章</h1>');
});

async function main() {
  const [source, origin] = await startFixtures(server);
  try {
    await withBrowser(async (context, worker) => {
      const driver = context.pages()[0];
      await driver.goto(new URL('popup.html', worker.url()).href);
      const cases = [];
      for (const name of Object.keys(homes)) {
        const next = context.waitForEvent('page',{timeout: 5000});
        const response = await driver.evaluate(({address,title}) => chrome.runtime.sendMessage({
          type:'start', settings:{address,openExact:true}, title
        }), { address:origin + '/' + name, title: term });
        assert.ok(response.ok, response.error);
        const page = await next;
        await page.waitForLoadState('domcontentloaded');
        cases.push([name,page]);
        if (name === 'cancelled') {
          await page.locator('input').click();
          await page.locator('input').fill('手动输入');
          await page.locator('button').evaluate(el => {el.disabled = false});
        }
      }
      const state = await Promise.all(cases.map(async ([name, page]) => {
        if (!['cancelled','login'].includes(name)) {
          await page.waitForURL(origin+'/post',{timeout:10500}).catch(()=>{});
        }
        return [name,new URL(page.url()).pathname];
      }));
      for (const [name,path] of state) {
        assert.equal(path, ['cancelled','login'].includes(name) ? '/' + name : '/post', name);
      }
      assert.deepEqual(hits,Array(5).fill(term));
      const pages = Object.fromEntries(cases);
      assert.equal(await pages.cancelled.locator('input').inputValue(), '手动输入');
      assert.equal(await pages.login.locator('input').first().inputValue(), '');
      // One replacement, one field that rejects the query, one nested button
      // and one inert button. Only the unsubmitted item should be reselected.
      for (let i = 0; i < 4; i++) await (await context.newPage()).goto(source + '/old/' + i);
      await driver.bringToFront();
      await driver.locator('#batchPick').click();
      await driver.locator('#host').selectOption(new URL(source).host);
      await driver.locator('#selectAll').check();
      await driver.locator('#previewBatch').click();
      await driver.locator('#site').fill(origin + '/mixed');
      await driver.locator('#go').click();
      await driver.locator('#dismiss').waitFor({ timeout:65000 });
      const summary = await worker.evaluate(async () => (await chrome.storage.session.get('batch')).batch);
      assert.equal(summary.opened, 2);
      assert.equal(summary.review, 1);
      assert.deepEqual(summary.uncertain, [4]);
      assert.deepEqual(summary.failures.map(item => [item.number,item.reason]), [[2,'control']]);
      assert.equal(summary.done, 4);
      await driver.locator('#progressView').screenshot({path:'test-results/unsent.png'});
      await driver.locator('#retry').click();
      await driver.locator('#library').waitFor();
      assert.equal(await driver.locator('.multi-item input:checked').count(), 1);
      await driver.locator('#previewBatch').click();
      await driver.locator('#go').click();
      await driver.locator('#dismiss').waitFor({timeout:20000});
      assert.equal(await driver.locator('#opened').innerText(),'1');
      assert.equal(await driver.locator('#unsent').innerText(),'0');
      assert.equal(oldLoads,4);
      assert.deepEqual(hits,Array(8).fill(term));
      console.log('PASS  homepage failures separated from unconfirmed submissions, only unsent item retried, no old tab reloaded');
    }, {fixtures:true});
  } finally { server.close(); }
}
main().catch(error => {console.error(error); process.exitCode=1;});
