// This test only closes tabs created here, inside a disposable browser profile.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const withBrowser = require('../tools/browser.cjs');
const { startFixtures } = require('../tools/fixtures.cjs');

const titles = ['模拟主帖一', '模拟主帖二', '保留的帖子'];
let oldLoads = 0;
let source, target;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://' + req.headers.host);
  if (url.pathname === '/favicon.ico') return res.writeHead(204).end();
  res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store' });
  if (url.pathname === '/search') {
    const title = url.searchParams.get('q');
    const i = titles.indexOf(title);
    return res.end('<a href="/' + i + '">' + titles[i] + '</a>');
  }
  const i = Number(url.pathname.slice(1));
  const old = url.origin === source;
  if (old) oldLoads++;
  const text = '这是摄影帖子第 ' + i + ' 篇的主帖内容。<a href="/related">更多记录</a>';
  res.end('<title>' + titles[i] + (old ? ' - 旧论坛' : ' - 新论坛') + '</title>' +
    (old ? '<h1 id="thread_subject">' + titles[i] + '</h1><div id="postmessage_1">' + text + '</div><textarea></textarea>'
         : '<article><h1>' + titles[i] + '</h1><div class="post-content">' + text + '</div></article>'));
});

async function main() {
  await fs.mkdir('test-results', {recursive: true});
  [source, target] = await startFixtures(server);
  try {
    await withBrowser(async (context, worker) => {
      context.setDefaultTimeout(7000);
      const old = [context.pages()[0], await context.newPage(), await context.newPage()];
      for (const [i, page] of old.entries()) await page.goto(source + '/' + i);
      const popup = await context.newPage();
      const popupURL = new URL('popup.html', worker.url()).href;
      await popup.goto(popupURL);
      await popup.locator('#batchPick').click();
      await popup.locator('#host').selectOption(new URL(source).host);
      for (const title of titles.slice(0,2)) await popup.locator('.multi-item').filter({hasText:title}).click();
      await popup.locator('#previewBatch').click();
      await popup.locator('#site').fill(target + '/search?q=fr123');
      await popup.locator('#go').click();
      await popup.locator('#verify').waitFor({timeout:30000});
      const state = await worker.evaluate(async () => (await chrome.storage.session.get('batch')).batch);
      assert.equal(state.opened, 2);
      assert.equal(state.cleanup.pairs.length, 2);
      assert.ok(!JSON.stringify(state).includes(titles[0]));
      assert.ok(!JSON.stringify(state).includes(source + '/0'));
      const fresh = [0,1].map(i => context.pages().find(p => p.url() === target + '/' + i));
      assert.ok(fresh.every(Boolean));
      const assertAllOpen = () => {
        assert.ok([...old,...fresh].every(p => !p.isClosed()));
        assert.equal(oldLoads, 3);
      };
      assertAllOpen();
      console.log('PASS  auto-opening all posts does not close anything');
      // Subsequent popup visits must not attain confirmation without verification.
      await popup.reload();
      await popup.locator('#verify').waitFor();
      assert.equal(await popup.locator('#confirmClose').isVisible(), false);
      const rejected = await popup.evaluate(id => chrome.runtime.sendMessage({type:'closeBatch', id, proof:'invalid'}), state.cleanup.id);
      assert.match(rejected.error, /未关闭旧页/);
      assertAllOpen();
      await old[0].locator('textarea').fill('未提交的草稿');
      await popup.locator('#verify').click();
      await popup.locator('#cleanupHint').filter({hasText:'未保存'}).waitFor();
      assertAllOpen();
      await old[0].locator('textarea').fill('');
      const change = async () => fresh[1].locator('.post-content').evaluate(el => {
        el.firstChild.textContent += '改动';
      });
      const restore = async () => fresh[1].locator('.post-content').evaluate(el => {
        el.firstChild.textContent = el.firstChild.textContent.replace('改动','');
      });
      await change();
      await popup.locator('#verify').click();
      await popup.locator('#cleanupHint').filter({hasText:'正文、链接或图片不同'}).waitFor();
      assertAllOpen();
      console.log('PASS  invalid confirmation, an unsaved draft or one changed body blocks the whole batch');
      await restore();
      const mismatch = async reason => {
        await popup.locator('#verify').click();
        await popup.locator('#cleanupHint').filter({hasText:reason}).waitFor();
        assertAllOpen();
      };
      await fresh[1].locator('h1').evaluate(el => { el.textContent += '改名'; });
      await mismatch('标题不同');
      await fresh[1].locator('h1').evaluate((el, t) => { el.textContent = t; }, titles[1]);
      const setLink = href => fresh[0].locator('a').evaluate((a, value) => { a.href = value; }, href);
      await setLink('/changed');
      await mismatch('正文、链接或图片不同');
      await setLink('/related');
      const setImage = (page, color) => page.locator('#postmessage_1,.post-content').evaluate(async (body, color) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 8;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 8, 8);
        const img = body.querySelector('img') || body.appendChild(document.createElement('img'));
        img.src = canvas.toDataURL();
        await img.decode();
      }, color);
      await setImage(old[0], 'red');
      await setImage(fresh[0], 'blue');
      await mismatch('正文、链接或图片不同');
      await setImage(fresh[0], 'red');
      console.log('PASS  different heading, link destination or image pixels block closure');
      await popup.locator('#verify').click();
      await popup.locator('#confirmClose').waitFor();
      assertAllOpen();
      assert.deepEqual(await popup.locator('#closeList li').allTextContents(), titles.slice(0,2));
      await popup.locator('#progressView').screenshot({path:'test-results/cleanup.png'});
      await change();
      await popup.locator('#confirmClose').click();
      await popup.locator('#cleanupHint').filter({hasText:'正文、链接或图片不同'}).waitFor();
      assertAllOpen();
      console.log('PASS  re-check detects a post changed after the preview');
      await restore();
      await popup.locator('#verify').click();
      await popup.locator('#confirmClose').waitFor();
      await setImage(old[0], 'green');
      await setImage(fresh[0], 'green');
      await popup.locator('#confirmClose').click();
      await popup.locator('#cleanupHint').filter({hasText:'核对后帖子发生变化'}).waitFor();
      assertAllOpen();
      console.log('PASS  even identical edits on both sides invalidate a previous preview');
      const stored = () => worker.evaluate(() => chrome.storage.local.get(null));
      const backupKeys = data => Object.keys(data).filter(key => key.startsWith('titleBackup:'));
      const before = await stored();
      assert.deepEqual(backupKeys(before), []);
      // Leave too little space for even a single backup inside this disposable profile.
      await worker.evaluate(async () => {
        const local = chrome.storage.local;
        const free = local.QUOTA_BYTES - await local.getBytesInUse(null);
        await local.set({ filler: 'q'.repeat(free - 32) });
      });
      await popup.locator('#verify').click();
      await popup.locator('#confirmClose').click();
      await popup.locator('#cleanupHint').filter({hasText:'无法确认标题已备份'}).waitFor();
      assertAllOpen();
      await worker.evaluate(() => chrome.storage.local.remove('filler'));
      assert.deepEqual(await stored(), before);
      console.log('PASS  full local storage blocks closure and preserves all original tabs');
      await popup.locator('#verify').click();
      await popup.locator('#confirmClose').click();
      await popup.locator('#progressHint').filter({hasText:'已关闭 2 个旧标签页'}).waitFor();
      assert.ok(old[0].isClosed() && old[1].isClosed());
      assert.ok([old[2],...fresh].every(p => !p.isClosed()));
      assert.equal(oldLoads, 3);
      assert.equal(await popup.locator('#confirmClose').isVisible(),false);
      console.log('PASS  explicit confirmation closed only selected synthetic old tabs, no reloads');
      const result = await stored();
      const keys = backupKeys(result);
      assert.equal(keys.length, 1);
      const record = result[keys[0]];
      assert.deepEqual(Object.keys(record).sort(), ['savedAt', 'titles']);
      assert.deepEqual(record.titles, titles.slice(0,2));
      assert.ok(Number.isFinite(record.savedAt));
      await popup.locator('#viewBackups').click();
      await popup.locator('#backupList .item').first().waitFor();
      assert.deepEqual(await popup.locator('#backupList .item span').allTextContents(), titles.slice(0,2));
      await popup.locator('#backupBack').click();
      await popup.locator('#dismiss').click();
      await popup.locator('#home').waitFor();
      await popup.reload();
      // Simulate earlier local backups to check ordering and scoped removal.
      await worker.evaluate(() => chrome.storage.local.set({
        'titleBackup:older': {savedAt:Date.now()-86400000, titles:['另一批的帖子']},
        'titleBackup:first': {savedAt:Date.now()-172800000, titles:['第一次备份的帖子']}
      }));
      await popup.locator('#openBackups').click();
      await popup.locator('#backupList .item').first().waitFor();
      const allTitles = [...titles.slice(0,2), '另一批的帖子','第一次备份的帖子'];
      assert.deepEqual(await popup.locator('#backupList .item span').allTextContents(), allTitles);
      await popup.locator('#backupView').screenshot({path:'test-results/backups.png'});
      const download = popup.waitForEvent('download');
      await popup.locator('#exportBackups').click();
      const txt = await fs.readFile(await (await download).path(), 'utf8');
      assert.deepEqual(txt.trim().split(/\r?\n/), allTitles);
      // Keep the test's copy operations away from the system clipboard.
      await popup.evaluate(() => Object.defineProperty(navigator,'clipboard', {
        value:{writeText:async text => {window.copied = text;}}
      }));
      await popup.locator('#backupList .item').nth(1).click();
      assert.equal(await popup.evaluate(() => window.copied), titles[1]);
      await popup.locator('#copyBackups').click();
      assert.equal(await popup.evaluate(() => window.copied), allTitles.join('\r\n'));
      console.log('PASS  only old post titles persisted after dismiss and popup reopen, copy and TXT export work');
      await popup.locator('#clearAllBackups').click();
      await popup.locator('#cancelClear').click();
      assert.equal(backupKeys(await stored()).length, 3);
      await popup.locator('#backupList .link').nth(1).click();
      await popup.locator('#confirmClear').click();
      await popup.locator('#backupSummary').filter({hasText:'共 3 个标题'}).waitFor();
      assert.deepEqual(backupKeys(await stored()).sort(), [keys[0],'titleBackup:first'].sort());
      await popup.locator('#clearAllBackups').click();
      await popup.locator('#confirmClear').click();
      await popup.locator('#backupSummary').filter({hasText:'暂无备份'}).waitFor();
      assert.deepEqual(await stored(), before);
      assert.ok([old[2],...fresh].every(p => !p.isClosed()));
      assert.equal(oldLoads, 3);
      await popup.reload();
      await popup.locator('#openBackups').click();
      await popup.locator('#backupSummary').filter({hasText:'暂无备份'}).waitFor();
      console.log('PASS  cancel, clear one batch and clear all preserve settings and leave all remaining tabs untouched');
    }, {fixtures:true});
  } finally { server.close(); }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
