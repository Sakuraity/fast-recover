import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parseSite, searchURL, shortTitle, titleCleaner } from '../extension/core.js';
import { listOpen, titleChoices } from '../extension/source.js';

// Reserved names are generated for URL parsing only. These tests do not access a network.
const host = crypto.randomUUID() + '.invalid';
const origin = 'https://' + host;

test('Bare hosts, full URLs, and Chinese domains', () => {
  assert.deepEqual(parseSite(' ' + host.toUpperCase() + ' '), {
    origin, address: origin, pattern: origin + '/*', template: false
  });
  const withPort = 'http://' + host + ':8080';
  assert.equal(parseSite(withPort + '/forum').origin, withPort);
  assert.equal(parseSite('中文.' + host).origin, 'https://xn--fiq228c.' + host);
});
test('Rejects non-web URLs, credentials and placeholders in the host', () => {
  for (const input of ['javascript:alert(1)', 'file:///file.txt', 'data:text/plain,x', 'edge://settings', 'chrome://settings',
    'abc', '', '*.' + host, 'https://%2a.' + host, '/' + host, 'https://a@' + host,
    '{q}.' + host, origin + '\\@' + host]) {
    assert.throws(() => parseSite(input), input);
  }
});
test('Search template keeps the keyword separate from other parameters', () => {
  for (const placeholder of ['{q}', 'fr123', 'FR123', '%7Bq%7D']) {
    const site = parseSite(origin + '/search?wd=' + placeholder + '&type=post');
    assert.equal(site.template, true);
    const url = new URL(searchURL(site, '中文 + & = ? % # /'));
    assert.equal(url.searchParams.get('wd'), '中文 + & = ? % # /');
    assert.equal(url.searchParams.get('type'), 'post');
  }
  assert.equal(searchURL(parseSite(origin + '/#/search/fr123'), 'C++ 教程'), origin + '/#/search/C%2B%2B%20%E6%95%99%E7%A8%8B');
  assert.throws(() => searchURL(parseSite(host), '   '));
});
test('Suffix removal is conservative', () => {
  assert.equal(shortTitle('Edge 插件 - 交流论坛'), 'Edge 插件');
  assert.equal(shortTitle('01-01 记录 | 社区'), '01-01 记录');
  assert.equal(shortTitle('2026-12-13'), '2026-12-13');
});
test('A single cached title and a mixed batch both lose site branding', () => {
  for (const title of ['拍摄手记｜摄影社', '拍摄手记_摄影交流', '拍摄手记 - 摄影论坛 - 专注分享',
    '拍摄手记 - 交流版块 - 摄影论坛', '拍摄手记 - 风光 - 海边 - Powered by Discuz!',
    '摄影论坛 | 拍摄手记', '拍摄手记【摄影论坛】', '[摄影论坛] 拍摄手记', '拍摄手记 摄影论坛']) {
    assert.equal(shortTitle(title), '拍摄手记', title);
  }
  const clean = titleCleaner(['第一期 - 无人区 - 远方 - 行摄天下','第二期 - 深山 - 远方 - 行摄天下', '首页']);
  assert.equal(clean('第一期 - 无人区 - 远方 - 行摄天下'), '第一期 - 无人区');
  assert.equal(clean('首页'), '首页');
  const prefix = titleCleaner(['小站 | 文章一', '小站 | 文章二', '首页']);
  assert.equal(prefix('小站 | 文章一'), '文章一');
});
test('Manual site names are literal, never patterns, and never empty the query', () => {
  assert.equal(shortTitle('夏日散步云端+驿站', '云端+驿站'), '夏日散步');
  assert.equal(shortTitle('云端+驿站：夏日散步', '云端+驿站'), '夏日散步');
  assert.equal(shortTitle('夏日散步 - 云端+驿站 - 每天分享', '云端+驿站'), '夏日散步');
  assert.equal(shortTitle('云端+驿站', '云端+驿站'), '云端+驿站');
  for (const t of ['Wi-Fi 6', 'file_name', '2026-12-13', '【教程】摄影入门', '图文 [完结]']) {
    assert.equal(shortTitle(t), t);
  }
});
test('Tab picker uses cached titles, skips incognito and never calls a tab method', async () => {
  const tab = { id: 9, title: '  旧论坛标题   -  社区', url: origin + '/9', status: 'complete' };
  const input = [{ ...tab, discarded: true }, { ...tab, incognito: true },
    { ...tab, url: 'edge://newtab' }, { ...tab, url: 'chrome://newtab/' }];
  const list = listOpen(input);
  assert.equal(list.length, 1);
  assert.equal(list[0].tabId, tab.id);
  assert.equal(list[0].host, host);
  assert.equal(list[0].title, '旧论坛标题 - 社区');
  let injections = 0;
  globalThis.chrome = { scripting: { executeScript() { injections++; } } };
  for (const flags of [{ active: true, discarded: true }, { active: true, frozen: true }, { active: false }]) {
    assert.equal((await titleChoices({ ...tab, ...flags }))[0].title, list[0].title);
  }
  assert.equal(injections, 0);
});
test('A loaded active post can supply the exact heading and selected text', async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { result: { heading: '今天下雪了', selected: '下雪', specific: true } }
  ] } };
  const choices = await titleChoices({ id: 1, active: true, status: 'complete',
    url: origin + '/post', title: '今天下雪了 - 网站' });
  assert.deepEqual(choices.map(c => c.title), ['今天下雪了', '今天下雪了 - 网站', '下雪']);
});
test('No history or tab navigation, with a single removal call confined to cleanup', async () => {
  const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.optional_permissions, ['tabs']);
  assert.deepEqual(manifest.permissions, ['activeTab', 'storage', 'scripting']);
  for (const module of ['background', 'popup', 'core', 'source', 'search', 'cleanup', 'backups', 'backup-view']) {
    const code = await readFile('extension/' + module + '.js', 'utf8');
    assert.doesNotMatch(code, /chrome\.history|tabs\.(?:reload|update|duplicate|discard|goBack|goForward|move|replace)\s*\(/);
    assert.equal((code.match(/tabs\.remove\s*\(/g) || []).length, module === 'cleanup' ? 1 : 0);
  }
});

test('Project and standalone manifests point to the same extension files', async () => {
  const standalone = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
  const root = JSON.parse(await readFile('manifest.json', 'utf8'));
  assert.equal(root.version, JSON.parse(await readFile('package.json', 'utf8')).version);
  standalone.action.default_popup = 'extension/' + standalone.action.default_popup;
  standalone.background.service_worker = 'extension/' + standalone.background.service_worker;
  for (const icons of [standalone.icons, standalone.action.default_icon]) {
    for (const size of Object.keys(icons)) icons[size] = 'extension/' + icons[size];
  }
  assert.deepEqual(root, standalone);
});
