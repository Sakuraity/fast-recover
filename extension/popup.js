import { clean, defaults, parseSite, searchURL, shortTitle, titleCleaner, webURL } from './core.js';
import { listOpen, titleChoices } from './source.js';
import { eligible } from './cleanup.js';
import { setupBackups } from './backup-view.js';

const $ = id => document.getElementById(id);
let activeHost = '';
let sourceTabId;
let options = [];
let baseTitle = '';
let open = [];
let shown = [];
let oldSite;
let statusTimer;
let edited = false;
let multi = false;
const selected = new Set();
let preview = [];
let rule;
let currentHost = '';
const cleaners = new Map();

function cleanerFor(host) {
  return cleaners.get(host) || shortTitle;
}

function siteNameFor(host) {
  if (host === currentHost) return clean($('siteName').value);
  return rule?.host === host ? rule.name : '';
}

function useRule(host) {
  if (host !== currentHost) {
    currentHost = host;
    $('siteName').value = rule?.host === host ? rule.name : '';
  }
  $('siteRule').open = !!$('siteName').value;
}

function postName(title) {
  return cleanerFor(currentHost)(title, siteNameFor(currentHost));
}

function view(id) {
  for (const main of document.querySelectorAll('main')) main.hidden = main.id !== id;
  $('status').hidden = true;
}

function notify(message, error = false) {
  clearTimeout(statusTimer);
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
  $('status').hidden = false;
  statusTimer = setTimeout(() => { $('status').hidden = true; }, error ? 4500 : 1800);
}

async function copy(text, success) {
  if (!text) return notify('请先选择一个标题。', true);
  try {
    await navigator.clipboard.writeText(text);
    notify(success);
  } catch {
    notify('复制失败，请选中标题手动复制，或导出 TXT。', true);
  }
}

function updateEditor() {
  const title = clean($('title').value);
  $('copyTitle').disabled = !title;
  const shortened = title === postName(baseTitle) && title !== baseTitle;
  $('shorten').textContent = shortened ? '还原标题' : '去掉站名';
  $('shorten').hidden = !shortened && postName(title) === title;
  $('source').hidden = !$('from').textContent && $('shorten').hidden;
}

function showTitle(choices, host) {
  useRule(host);
  options = choices;
  $('from').textContent = host;
  $('from').title = host;
  $('variant').replaceChildren(...options.map(({ label, title }, index) => {
    const option = new Option(label, String(index));
    option.title = title;
    return option;
  }));
  $('variant').hidden = choices.length < 2;
  setVariant(0);
}
function setVariant(index) {
  baseTitle = options[index]?.title || '';
  // A real post heading takes priority over any guesses based on punctuation.
  const useTab = index === 0 && options[index]?.label === '标签页标题';
  $('title').value = useTab ? postName(baseTitle) : baseTitle;
  updateEditor();
}
$('variant').onchange = () => setVariant(Number($('variant').value));
$('title').oninput = () => {
  edited = true;
  baseTitle = clean($('title').value);
  updateEditor();
};
$('shorten').onclick = () => {
  const t = clean($('title').value);
  $('title').value = t === baseTitle ? postName(t) : baseTitle;
  updateEditor();
};
$('copyTitle').onclick = () => copy(clean($('title').value), '已复制标题');

function updateMode() {
  $('mode').hidden = true;
  try {
    const site = parseSite($('site').value);
    if (site.template) {
      $('mode').textContent = '已识别搜索网址 · ' + new URL(site.origin).host;
      $('mode').hidden = false;
    }
  } catch { /* Validate incomplete input on submit. */ }
}
$('site').oninput = updateMode;
$('helpButton').onclick = () => {
  $('instructions').hidden = !$('instructions').hidden;
  $('helpButton').setAttribute('aria-expanded', String(!$('instructions').hidden));
};

$('recover').onsubmit = async event => {
  event.preventDefault();
  if ($('go').disabled) return;
  const title = clean($('title').value);
  if (!preview.length && !title) {
    $('title').focus();
    return notify('请输入帖子标题，或从已打开的标签页选择。', true);
  }
  $('go').disabled = true;
  try {
    const site = parseSite($('site').value);
    const items = preview.map(({ tabId, url, input }, i) => {
      const query = clean(input.value);
      if (!query || query.length > 512) {
        input.focus();
        throw new Error('请检查第 ' + (i + 1) + ' 个标题，长度应为 1 到 512 个字符。');
      }
      searchURL(site, query);
      return { sourceTabId: tabId, sourceUrl: url, title: query };
    });
    if (!items.length) searchURL(site, title);
    let openExact = $('openExact').checked;
    if (!site.template || openExact) {
      const allowed = await chrome.permissions.request({ origins: [site.pattern] });
      if (!allowed) {
        if (!site.template) throw new Error('未授权新站。可使用搜索网址，并关闭自动打开。');
        openExact = false;
        $('openExact').checked = false;
        return notify('未授权自动打开，已改为只搜索。再次点击即可继续。', true);
      }
    }
    const settings = { address: site.address, openExact };
    if (currentHost && (siteNameFor(currentHost) || rule?.host === currentHost)) {
      rule = { host: currentHost, name: siteNameFor(currentHost) };
      await chrome.storage.session.set({ titleRule: rule });
    }
    await chrome.storage.local.set({ settings });
    if (oldSite && oldSite.pattern !== site.pattern) {
      await chrome.permissions.remove({ origins: [oldSite.pattern] }).catch(() => {});
    }
    oldSite = site;
    const request = items.length
      ? { type: 'batch', settings, host: $('host').value, items }
      : { type: 'start', settings, title, sourceTabId };
    const response = await chrome.runtime.sendMessage(request);
    if (!response?.ok) throw new Error(response?.error || '无法打开搜索页，请重新尝试。');
    if (!items.length) window.close();
  } catch (error) {
    notify(error.message, true);
  } finally {
    $('go').disabled = false;
  }
};

function drawList() {
  const filter = clean($('filter').value).toLowerCase();
  const host = $('host').value;
  shown = open.filter(item => (host ? host === item.host : !multi) && item.title.toLowerCase().includes(filter));
  $('total').textContent = shown.length + ' 个标题';
  $('copyAll').disabled = $('saveAll').disabled = !shown.length;
  const list = document.createDocumentFragment();
  for (const item of shown) {
    const button = $('item').content.firstElementChild.cloneNode(true);
    button.title = item.title;
    button.querySelector('strong').textContent = item.title;
    button.querySelector('small').textContent = item.host + (item.asleep ? ' · 仅读取标签栏' : '');
    if (multi) {
      const row = document.createElement('label');
      row.className = 'item multi-item';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = selected.has(item.tabId);
      check.onchange = () => {
        if (check.checked) selected.add(item.tabId);
        else selected.delete(item.tabId);
        updateSelection();
      };
      row.append(check, button.querySelector('div'));
      list.append(row);
      continue;
    }
    button.onclick = () => {
      edited = true;
      sourceTabId = item.tabId;
      // Remember the selected group for the next search, never a title or URL.
      void chrome.storage.session.set({ sourceHost: item.host });
      showTitle([{ title: item.title, label: '标签页标题' }], item.host);
      goBack();
      if (!$('site').value) $('site').focus();
    };
    list.append(button);
  }
  if (!shown.length) {
    const empty = document.createElement('p');
    empty.textContent = multi && !host ? '请先在左上方选择旧域名' : '没有符合条件的标签页';
    list.append(empty);
  }
  $('items').replaceChildren(list);
  $('items').scrollTop = 0;
  if (multi) updateSelection();
}

function goBack() {
  preview = [];
  setEditor(false);
  view('home');
  $('pick').focus();
}
$('back').onclick = goBack;
$('host').onchange = () => {
  selected.clear();
  $('filter').value = '';
  drawList();
};
$('filter').oninput = drawList;
$('pick').onclick = () => openPicker(false);
$('batchPick').onclick = () => openPicker(true);
async function openPicker(batchMode, retryIds) {
  try {
    if (!await chrome.permissions.request({ permissions: ['tabs'] })) {
      return notify('未授权读取其他标签页，仍可使用当前页标题。', true);
    }
    const [tabs, { sourceHost }] = await Promise.all([
      chrome.tabs.query({}), chrome.storage.session.get('sourceHost')
    ]);
    open = listOpen(tabs);
    if (retryIds) {
      open = open.filter(item => item.host === sourceHost && retryIds.has(item.tabId));
      if (!open.length) return notify('这些旧标签页已关闭或换了域名。', true);
    }
    const groups = new Map();
    for (const item of open) {
      if (!groups.has(item.host)) groups.set(item.host, []);
      groups.get(item.host).push(item.title);
    }
    cleaners.clear();
    for (const [host, titles] of groups) cleaners.set(host, titleCleaner(titles));
    $('host').replaceChildren(new Option('全部网站', ''),
      ...[...groups].sort((a, b) => b[1].length - a[1].length).map(([host, titles]) => new Option(host + ' (' + titles.length + ')', host)));
    if (groups.has(activeHost) && activeHost !== webURL(oldSite?.origin)?.host) {
      $('host').value = activeHost;
    } else if (groups.has(sourceHost)) {
      $('host').value = sourceHost;
    }
    $('filter').value = '';
    setMulti(batchMode);
    if (retryIds) {
      preview = [];
      for (const item of open) selected.add(item.tabId);
      drawList();
    }
    view('library');
    if (retryIds) await chrome.storage.session.remove('batch');
    $(multi && !$('host').value ? 'host' : 'filter').focus();
  } catch (error) { notify(error.message, true); }
}

function setMulti(enabled) {
  multi = enabled;
  selected.clear();
  $('libraryTitle').textContent = multi ? '选择旧标签页' : '已打开的标签页';
  $('toggleMulti').textContent = multi ? '改为单选' : '批量选择';
  $('host').options[0].textContent = multi ? '选择旧域名' : '全部网站';
  if (multi && !$('host').value && $('host').options.length === 2) $('host').selectedIndex = 1;
  $('selection').hidden = $('previewBatch').hidden = !multi;
  $('exports').hidden = multi;
  drawList();
}
$('toggleMulti').onclick = () => setMulti(!multi);

function updateSelection() {
  const count = shown.filter(item => selected.has(item.tabId)).length;
  $('selectAll').checked = count > 0 && count === shown.length;
  $('selectAll').indeterminate = count > 0 && count !== shown.length;
  $('selectAll').disabled = !shown.length;
  $('previewBatch').disabled = $('clearSelection').disabled = !selected.size;
  $('previewBatch').textContent = selected.size ? '下一步 · 已选 ' + selected.size + ' 个' : '请选择标签页';
}
$('selectAll').onchange = () => {
  for (const item of shown) {
    if ($('selectAll').checked) selected.add(item.tabId);
    else selected.delete(item.tabId);
  }
  drawList();
};
$('clearSelection').onclick = () => { selected.clear(); drawList(); };

function setEditor(review) {
  if (!review) useRule($('from').textContent);
  $('heading').textContent = review ? '批量找回' : '找回页面';
  $('singleEditor').hidden = $('pickers').hidden = review;
  $('bulkEditor').hidden = $('editSelection').hidden = !review;
  $('goText').textContent = review ? '开始逐个搜索 · ' + preview.length + ' 个' : '在新站搜索';
}
$('editSelection').onclick = () => view('library');
$('previewBatch').onclick = () => {
  const chosen = open.filter(item => selected.has(item.tabId));
  const host = $('host').value;
  if (!chosen.length || !host) return;
  useRule(host);
  $('sourceSummary').textContent = host + ' · ' + chosen.length + ' 个标题';
  $('strip').checked = true;
  const prior = new Map(preview.map(item => [item.tabId, item.input]));
  const rows = document.createDocumentFragment();
  preview = chosen.map((item, index) => {
    const label = document.createElement('label');
    const input = prior.get(item.tabId) || document.createElement('input');
    input.ariaLabel = '搜索标题 ' + (index + 1);
    input.title = item.title;
    input.maxLength = 512;
    input.spellcheck = false;
    input.oninput = () => { input.dataset.edited = 'true'; };
    label.append(String(index + 1), input);
    rows.append(label);
    return { ...item, input };
  });
  $('bulkInputs').replaceChildren(rows);
  $('strip').onchange();
  setEditor(true);
  view('home');
  if (!$('site').value) $('site').focus();
};
$('strip').onchange = () => {
  $('stripLabel').hidden = preview.every(item => postName(item.title) === item.title);
  for (const { input, title } of preview) {
    if (!input.dataset.edited) input.value = $('strip').checked ? postName(title) : title;
  }
};
$('siteName').oninput = () => {
  if (preview.length) {
    $('strip').checked = true;
    $('strip').onchange();
  } else {
    $('title').value = postName(baseTitle);
    updateEditor();
  }
};
$('copyAll').onclick = () => copy(shown.map(item =>
  cleanerFor(item.host)(item.title, siteNameFor(item.host))).join('\r\n'), '已复制 ' + shown.length + ' 个帖子标题');
function downloadTitles(titles) {
  const contents = new Blob(['\uFEFF', titles.join('\r\n')], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.download = '帖子标题-' + new Date().toISOString().slice(0, 10) + '.txt';
  link.href = URL.createObjectURL(contents);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
$('saveAll').onclick = () => downloadTitles(shown.map(item => item.title));
setupBackups({ view, notify, copy, downloadTitles });

function setupCleanup(state) {
  const enabled = eligible(state);
  $('backupShortcut').hidden = !enabled && !Number.isInteger(state.closed);
  $('viewBackups').disabled = false;
  $('cleanupPanel').hidden = !enabled;
  $('dismiss').textContent = enabled ? '保留旧页并完成' : '完成';
  $('dismiss').disabled = false;
  $('closeList').replaceChildren();
  $('closePreview').hidden = true;
  $('confirmClose').onclick = null;
  if (!enabled) return;
  const { id, pairs } = state.cleanup;
  const host = pairs[0].oldHost;
  const verify = $('verify');
  const close = $('confirmClose');
  const hint = $('cleanupHint');
  const showVerify = message => {
    hint.textContent = message;
    $('backupShortcut').hidden = false;
    verify.hidden = verify.disabled = $('dismiss').disabled = $('viewBackups').disabled = false;
    $('closePreview').hidden = true;
    $('closeList').replaceChildren();
    close.onclick = null;
  };
  showVerify('允许读取 ' + host + ' 后，将在本机核对主帖标题和正文。核对时不会关闭旧页。');
  verify.onclick = async event => {
    if (!event.isTrusted || verify.disabled) return;
    verify.disabled = $('dismiss').disabled = $('viewBackups').disabled = true;
    hint.textContent = '正在逐一核对新旧主帖…';
    try {
      const origins = [...new Set(pairs.map(pair => pair.pattern))];
      if (!await chrome.permissions.request({ origins })) throw new Error('没有旧站读取权限，保留所有旧页。');
      const response = await chrome.runtime.sendMessage({ type: 'verifyBatch', id });
      if (!response?.ok) throw new Error(response?.error || '无法核对，已保留旧页。');
      const { titles, proof } = response.result;
      $('closeList').replaceChildren(...titles.map(title => {
        const row = document.createElement('li');
        row.textContent = title;
        return row;
      }));
      hint.textContent = '本批 ' + titles.length + ' 对主帖标题和正文一致。仅关闭 ' + host + ' 下列旧页，保留所有新页。';
      verify.hidden = true;
      $('backupShortcut').hidden = true;
      $('closePreview').hidden = close.disabled = $('dismiss').disabled = false;
      close.textContent = '确认关闭 ' + titles.length + ' 个旧标签页';
      close.onclick = async click => {
        if (!click.isTrusted || close.disabled) return;
        close.disabled = $('dismiss').disabled = true;
        hint.textContent = '正在再次核对并备份标题，备份成功后才会关闭旧页。';
        try {
          const result = await chrome.runtime.sendMessage({type:'closeBatch', id, proof});
          if (!result?.ok) throw new Error(result?.error || '请检查标签页状态。');
        } catch (error) { showVerify(error.message); }
      };
    } catch (error) { showVerify(error.message); }
  };
}

function showProgress(state) {
  if (!state) {
    if (!$('progressView').hidden) goBack();
    return;
  }
  view('progressView');
  const { running, stopping, stopped, done, total, failures = [], uncertain = [] } = state;
  $('progressTitle').textContent = running ? '正在批量找回' : stopped ? '已停止批量找回' : '批量找回完成';
  $('count').textContent = done + ' / ' + total;
  $('meter').max = total;
  $('meter').value = done;
  for (const key of ['opened', 'review', 'skipped']) $(key).textContent = state[key];
  $('unsent').textContent = failures.length;
  $('issues').replaceChildren();
  const addIssue = (numbers, reason) => {
    if (!numbers.length) return;
    const line = document.createElement('div');
    line.textContent = '第 ' + numbers.join('、') + ' 项' + reason;
    $('issues').append(line);
  };
  const reasons = {
    field: '未找到搜索框。可改用搜索结果网址。',
    control: '搜索框或按钮未就绪。',
    load: '页面未就绪或无法访问。',
    redirect: '跳转到其他站点。请填写跳转后的新站地址。'
  };
  for (const [code, reason] of Object.entries(reasons)) {
    addIssue(failures.filter(item => item.reason === code).map(item => item.number), reason);
  }
  addIssue(uncertain, '已尝试提交，未确认页面响应。请先查看结果。');
  $('issues').hidden = !$('issues').childElementCount;
  $('retry').hidden = running || !failures.length;
  $('retry').onclick = () => openPicker(true, new Set(failures.map(item => item.sourceTabId)));
  $('stop').hidden = !running;
  $('stop').disabled = stopping;
  $('stop').textContent = stopping ? '正在完成当前项…' : '完成当前项后停止';
  $('dismiss').hidden = running;
  setupCleanup(state);
  if (Number.isInteger(state.closed)) {
    $('progressTitle').textContent = '旧标签页已处理';
    $('progressHint').textContent = '已关闭 ' + state.closed + ' 个旧标签页，保留 ' + total + ' 个新标签页。' +
      '关闭前已在本机备份 ' + total + ' 个标题。' +
      (state.closed < total ? '仍有 ' + (total - state.closed) + ' 个旧页未关闭，请检查。' : '');
    return;
  }
  $('progressHint').textContent = running
    ? '可关闭弹窗，稍后再打开扩展查看进度。'
    : (stopped ? '还有 ' + (total - done) + ' 个未处理。' : '') +
      (state.review ? '待查看的搜索页已留在对应旧页右侧。' : '') +
      (state.skipped ? '已跳过关闭、地址改变或无法打开的标签页。' : '') +
      (failures.length ? '可重新选择未提交项，核对标题后再搜。' : '') +
      (!stopped && !state.skipped && !state.review && !failures.length ? '新帖子都已在对应旧标签页的右侧打开。' : '');
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.batch) showProgress(changes.batch.newValue);
});
$('stop').onclick = async () => {
  $('stop').disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'stopBatch' });
    if (!response?.ok) throw new Error('停止失败，请重试。');
  } catch (error) {
    $('stop').disabled = false;
    notify(error.message, true);
  }
};
$('dismiss').onclick = () => chrome.storage.session.remove('batch');

async function init() {
  updateEditor();
  const [tabs, { settings = defaults }, { batch, titleRule }] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }),
    chrome.storage.local.get('settings'),
    chrome.storage.session.get(['batch', 'titleRule'])
  ]);
  rule = titleRule;
  if (batch) showProgress(batch);
  const tab = tabs[0];
  sourceTabId ??= tab?.id;
  activeHost = webURL(tab?.url)?.host || '';
  if (settings.address) oldSite = parseSite(settings.address);
  $('site').value = settings.address;
  $('openExact').checked = settings.openExact;
  updateMode();
  const choices = await titleChoices(tab);
  if (!edited) showTitle(choices, activeHost);
}
init().catch(error => notify(error.message, true));
