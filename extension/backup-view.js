import { backupPrefix, listBackups } from './backups.js';

const $ = id => document.getElementById(id);
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

export function setupBackups({ view, notify, copy, downloadTitles }) {
  const list = $('backupList');
  const clearAll = $('clearAllBackups');
  const back = $('backupBack');
  let invokingButton;
  let entries = [];
  let selection = [];
  let clearing = false;
  let revision = 0;

  function selectForRemoval(records = []) {
    selection = records;
    list.inert = clearAll.disabled = !!records.length;
    $('clearPrompt').hidden = !records.length;
    $('backupActions').hidden = !entries.length || !!records.length;
    if (!records.length) return;
    const count = records.reduce((n, record) => n + record.titles.length, 0);
    const scope = records === entries ? '全部' : '这批';
    $('clearQuestion').textContent = '清除' + scope + ' ' + count + ' 个标题备份？清除后无法恢复，不会关闭任何标签页。';
    $('cancelClear').focus();
  }

  function render(records) {
    entries = records;
    selectForRemoval();
    clearAll.hidden = !entries.length;
    const count = entries.reduce((n, entry) => n + entry.titles.length, 0);
    $('backupSummary').textContent = count
      ? '共 ' + count + ' 个标题，仅保存在本机。点击标题可复制。'
      : '暂无备份。批量关闭旧页前，会自动在本机保存主帖标题。';
    const groups = document.createDocumentFragment();
    for (const entry of entries) {
      const group = $('backupGroup').content.firstElementChild.cloneNode(true);
      group.querySelector('span').textContent = date.format(entry.savedAt) + ' · ' + entry.titles.length + ' 个标题';
      group.querySelector('button').onclick = () => selectForRemoval([entry]);
      for (const title of entry.titles) {
        const row = $('backupItem').content.firstElementChild.cloneNode(true);
        row.querySelector('span').textContent = title;
        row.ariaLabel = '复制标题 ' + title;
        row.onclick = () => copy(title, '已复制标题');
        group.append(row);
      }
      groups.append(group);
    }
    list.replaceChildren(groups);
  }

  async function refresh() {
    const current = ++revision;
    try {
      const records = await listBackups();
      if (current === revision) render(records);
    } catch {
      if (current !== revision) return;
      render([]);
      $('backupSummary').textContent = '暂时无法读取备份，请返回后重试。';
    }
  }

  $('openBackups').onclick = $('viewBackups').onclick = event => {
    invokingButton = event.currentTarget;
    view('backupView');
    $('backupSummary').textContent = '正在读取本机备份…';
    back.focus();
    void refresh();
  };
  back.onclick = () => {
    ++revision;
    render([]);
    view(invokingButton.closest('main').id);
    invokingButton.focus();
  };
  const titles = () => entries.flatMap(record => record.titles);
  $('copyBackups').onclick = () => copy(titles().join('\r\n'), '已复制全部备份标题');
  $('exportBackups').onclick = () => downloadTitles(titles());
  clearAll.onclick = () => selectForRemoval(entries);
  $('cancelClear').onclick = () => selectForRemoval();
  $('confirmClear').onclick = async event => {
    if (!event.isTrusted || clearing || !selection.length) return;
    clearing = back.disabled = $('confirmClear').disabled = $('cancelClear').disabled = true;
    try {
      const keys = selection.map(record => record.key);
      const response = await chrome.runtime.sendMessage({ type: 'clearBackups', keys });
      if (!response?.ok) throw new Error(response?.error || '清除失败，请重试。');
      notify('已清除所选标题备份');
    } catch (error) { notify(error.message, true); }
    finally {
      await refresh();
      clearing = back.disabled = $('confirmClear').disabled = $('cancelClear').disabled = false;
    }
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && !clearing && !$('backupView').hidden &&
        Object.keys(changes).some(key => key.startsWith(backupPrefix))) void refresh();
  });
}
