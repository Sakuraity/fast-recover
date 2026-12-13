const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { patterns } = require('./fixtures.cjs');

const browser = process.argv[2] || 'edge';
if (!['chrome', 'edge'].includes(browser)) throw new Error('Choose chrome or edge');
const isChrome = browser === 'chrome';
const label = isChrome ? 'Chrome' : 'Edge';

module.exports = async function withBrowser(run, {fixtures = false, projectRoot = false, packaged = false} = {}) {
  let extension = path.resolve(__dirname, projectRoot ? '..' : '../extension');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'fast-recover-' + browser + '-'));
  let context;
  try {
    if (packaged) {
      const archive = path.resolve(__dirname, '..', 'Fast-Recover-' + label + '.zip');
      extension = path.join(profile, 'unpacked');
      execFileSync('unzip', ['-q', archive, '-d', extension]);
    }
    if (fixtures) {
      // The headless browser has no interactive permissions dialog. In a disposable
      // copy, pre-grant only the synthetic test sites and the tab picker.
      const copy = path.join(profile, 'fixture');
      await fs.cp(extension, copy, { recursive: true });
      extension = copy;
      const file = path.join(copy, 'manifest.json');
      const manifest = JSON.parse(await fs.readFile(file, 'utf8'));
      manifest.permissions.push(...manifest.optional_permissions);
      delete manifest.optional_permissions;
      manifest.host_permissions = patterns;
      await fs.writeFile(file, JSON.stringify(manifest));
    }
    context = await chromium.launchPersistentContext(profile, {
      channel: isChrome ? 'chrome' : 'msedge',
      headless: true, chromiumSandbox: true, ignoreDefaultArgs: ['--disable-extensions'],
      // Use only Playwright's private pipe in this temporary profile.
      args: ['--no-first-run', '--disable-background-networking', '--disable-sync',
        '--enable-unsafe-extension-debugging'],
      viewport: {width: 1050, height: 760}
    });
    const session = await context.browser().newBrowserCDPSession();
    const { id } = await session.send('Extensions.loadUnpacked', { path: extension });
    const expected = w => w.url().startsWith('chrome-extension://' + id + '/');
    const worker = context.serviceWorkers().find(expected) ||
      await context.waitForEvent('serviceworker', { predicate: expected, timeout: 7000 });
    const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
    if (version !== require('../package.json').version) throw new Error('Rebuild the extension with npm run package');
    console.log(label, context.browser().version(), 'Fast Recover', version,
      packaged ? 'ZIP' : projectRoot ? 'project' : fixtures ? 'fixtures' : 'standalone');
    await run(context, worker);
  } finally {
    await context?.close();
    await fs.rm(profile, { recursive: true, force: true });
  }
};
