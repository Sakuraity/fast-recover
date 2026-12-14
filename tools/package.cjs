const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const folder = path.join(root, 'extension');
const files = [
  'manifest.json', 'popup.html', 'popup.css', 'popup.js', 'backup-view.js', 'background.js',
  'core.js', 'source.js', 'search.js', 'cleanup.js', 'backups.js', 'icons/16.png', 'icons/32.png',
  'icons/48.png', 'icons/128.png'
];
// Keep local language links and illustrations working in the extracted ZIP.
// Only include these reviewed assets. Browser test output stays local.
const docs = ['zh', 'en', 'ja', 'ko', 'es'].flatMap(lang => {
  const guide = lang === 'zh' ? 'README.md' : 'README.' + lang + '.md';
  const images = [
    'docs/images/tabs-' + lang + '.svg',
    'docs/images/folder-' + lang + '.svg',
    'docs/images/batch-' + lang + '.png'
  ];
  const markdown = fs.readFileSync(path.join(root, guide), 'utf8');
  for (const image of images) {
    if (!markdown.includes('](./' + image + ')')) throw new Error(guide + ' must reference ' + image);
  }
  return [guide, ...images];
});
const working = fs.mkdtempSync(path.join(root, '.pack-'));
try {
  const temp = path.join(working, 'extension.zip');
  execFileSync('zip', ['-Xq', temp, ...files], {cwd: folder});
  execFileSync('zip', ['-Xq', temp, ...docs], {cwd: root});
  for (const file of [...files, ...docs]) {
    const bytes = execFileSync('unzip', ['-p', temp, file]);
    const base = docs.includes(file) ? root : folder;
    if (!bytes.equals(fs.readFileSync(path.join(base, file)))) throw new Error(file);
  }
  // One build for both browsers. Preserve the existing Edge download URL.
  for (const browser of ['Chrome', 'Edge']) {
    const name = 'Fast-Recover-' + browser + '.zip';
    const copy = path.join(working, name);
    fs.copyFileSync(temp, copy);
    fs.renameSync(copy, path.join(root, name));
    console.log(name);
  }
} finally {
  fs.rmSync(working, {recursive: true, force: true});
}
