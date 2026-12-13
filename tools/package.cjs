const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const folder = path.join(root, 'extension');
const zip = path.join(root, 'Fast-Recover-Edge.zip');
const files = [
  'manifest.json', 'popup.html', 'popup.css', 'popup.js', 'backup-view.js', 'background.js',
  'core.js', 'source.js', 'search.js', 'cleanup.js', 'backups.js', 'icons/16.png', 'icons/32.png',
  'icons/48.png', 'icons/128.png'
];
const working = fs.mkdtempSync(path.join(root, '.pack-'));
try {
  const temp = path.join(working, 'extension.zip');
  execFileSync('zip', ['-Xq', temp, ...files], {cwd: folder});
  execFileSync('zip', ['-Xq', temp, 'README.md'], {cwd: root});
  for (const file of files) {
    const bytes = execFileSync('unzip', ['-p', temp, file]);
    if (!bytes.equals(fs.readFileSync(path.join(folder, file)))) throw new Error(file);
  }
  fs.renameSync(temp, zip);
  console.log(zip);
} finally {
  fs.rmSync(working, {recursive: true, force: true});
}
