const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { patterns } = require('./fixtures.cjs');

module.exports = async function withEdge(run, {fixtures = false, projectRoot = false} = {}) {
  let extension = path.resolve(__dirname, projectRoot ? '..' : '../extension');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'fast-recover-edge-'));
  let context;
  try {
    if (fixtures) {
      // Headless Edge has no interactive permissions dialog. In a disposable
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
      channel: 'msedge',
      headless: true, chromiumSandbox: true, ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--no-first-run', '--disable-background-networking', '--disable-sync',
        '--disable-extensions-except=' + extension, '--load-extension=' + extension],
      viewport: {width: 1050, height: 760}
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 7000 });
    console.log('Edge', context.browser()?.version());
    await run(context, worker);
  } finally {
    await context?.close();
    await fs.rm(profile, { recursive: true, force: true });
  }
};
