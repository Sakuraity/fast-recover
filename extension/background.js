import { clean, parseSite, searchURL, webURL } from './core.js';
import { searchPage } from './search.js';
import { makePair, verifyBatch } from './cleanup.js';
import { clearBackups } from './backups.js';

// Only newly created result tabs enter this map. A source tab is read-only.
const jobs = new Map();
const popupURL = chrome.runtime.getURL(chrome.runtime.getManifest().action.default_popup);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function finish(id, outcome) {
  const job = jobs.get(id);
  if (!job) return;
  // Only classify a search as unsent while we still know it was not submitted.
  outcome ??= ['open', 'filling'].includes(job.phase) ? 'load' : 'review';
  jobs.delete(id);
  clearTimeout(job.timer);
  clearTimeout(job.probe);
  job.resolve(outcome);
}

function resetDeadline(id, job) {
  clearTimeout(job.timer);
  job.until = Date.now() + 25000;
  job.timer = setTimeout(() => finish(id), 25000);
}

// A tracking pixel or an ad can keep a usable homepage in "loading" indefinitely.
// Check only the document of a newly created tab, without submitting anything.
async function probeDocument(id, job) {
  if (jobs.get(id) !== job) return;
  try {
    if (!['open', 'results'].includes(job.phase)) return;
    const tab = await chrome.tabs.get(id);
    if (tab.status === 'complete' && job.phase === 'open') return void runIfReady(tab);
    if (tab.pendingUrl || webURL(tab.url)?.origin !== job.origin) return;
    const [probe] = await chrome.scripting.executeScript({
      target: { tabId: id }, injectImmediately: true,
      func: (origin, key) => location.origin === origin && document.readyState !== 'loading' &&
        globalThis.__recoverJob !== key,
      args: [job.origin, job.key]
    });
    if (probe?.result && jobs.get(id) === job && ['open','results'].includes(job.phase)) {
      void runIfReady(tab, probe.documentId);
    }
  } catch { /* The document may be between navigations. The next event will retry. */ }
  finally {
    if (jobs.get(id) === job && !['opening', 'manual'].includes(job.phase)) {
      job.probe = setTimeout(() => probeDocument(id, job), 1000);
    }
  }
}

async function runIfReady(tab, documentId) {
  const job = jobs.get(tab.id);
  if (!job || (!documentId && tab.status !== 'complete') || tab.pendingUrl || !tab.url || tab.url === 'about:blank') return;
  if (job.phase === 'manual') return finish(tab.id);
  if (webURL(tab.url)?.origin !== job.origin) return finish(tab.id, job.phase === 'open' ? 'redirect' : 'review');
  if (Date.now() > job.until) return finish(tab.id);
  if (job.phase === 'opening') return finish(tab.id, tab.url === job.href ? 'opened' : 'review');
  if (!['open', 'results'].includes(job.phase)) return;
  const form = job.phase === 'open';
  job.phase = form ? 'filling' : 'matching';
  if (form && !job.started) {
    job.started = true;
    resetDeadline(tab.id, job);
  }
  try {
    const { key, origin, query, openExact, until } = job;
    const [injection] = await chrome.scripting.executeScript({
      target: documentId ? { tabId: tab.id, documentIds: [documentId] } : { tabId: tab.id },
      injectImmediately: true,
      func: searchPage,
      args: [{ key, origin, query, openExact, until, form }]
    });
    if (!form && injection?.result === 'same-document' && job.phase === 'matching') {
      job.phase = 'results';
    }
  } catch (error) {
    // A submitted form can destroy the original document during injection.
    // Its next load handles the results. Never repeat a submitted search.
    if (job.phase === (form ? 'filling' : 'matching') &&
        (documentId || /showing error page|frame.*removed|no frame with/i.test(error.message))) {
      job.phase = form ? 'open' : 'results';
    } else if (job.phase === (form ? 'filling' : 'matching')) {
      finish(tab.id);
    }
  }
}

chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (jobs.has(id) && change.status === 'complete') void runIfReady(tab);
});
chrome.tabs.onRemoved.addListener(id => finish(id, 'skipped'));

async function resultPosition(sourceTabId, sourceUrl) {
  let source;
  if (Number.isInteger(sourceTabId) && sourceTabId >= 0) {
    source = await chrome.tabs.get(sourceTabId).catch(() => null);
  }
  // A batch must never put a stale result beside an unrelated tab.
  if (sourceUrl && (!source || source.incognito || source.url !== sourceUrl || source.pendingUrl)) {
    return null;
  }
  if (!source) {
    [source] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  }
  return source ? { windowId: source.windowId, index: source.index + 1 } : {};
}

async function start({ settings, title, sourceTabId }, sourceUrl) {
  const site = parseSite(settings.address);
  const url = searchURL(site, title);
  const granted = await chrome.permissions.contains({ origins: [site.pattern] });
  if (!granted && !site.template) throw new Error('自动识别需要新站的访问权限。');
  const position = await resultPosition(sourceTabId, sourceUrl);
  if (!position) return 'skipped';
  const tab = await chrome.tabs.create({ url, active: !sourceUrl, ...position });
  const manual = !granted || (site.template && !settings.openExact);
  if (manual && !sourceUrl) return;

  const completed = new Promise(resolve => {
    const job = {
      key: crypto.randomUUID(), origin: site.origin, query: clean(title),
      openExact: !!settings.openExact, phase: manual ? 'manual' : site.template ? 'results' : 'open',
      resolve: outcome => resolve({ outcome, href: job.href })
    };
    jobs.set(tab.id, job);
    resetDeadline(tab.id, job);
    if (!manual) job.probe = setTimeout(() => probeDocument(tab.id, job), 850);
    // A cached page can complete before tabs.create resolves.
    void chrome.tabs.get(tab.id).then(runIfReady).catch(() => finish(tab.id, 'skipped'));
  });
  // Single searches release the popup immediately. Batches await the final
  // navigation, manual hand-off, closure or timeout before starting the next.
  if (sourceUrl) {
    const { outcome, href } = await completed;
    if (outcome === 'opened') {
      const pair = await makePair(sourceTabId, sourceUrl, tab.id, href, title);
      if (pair) batch.pairs.push(pair);
    }
    return outcome;
  }
}

let batch;
// Successful batches also retain tab IDs, host names and digests for verification.
const initialized = chrome.storage.session.get('batch').then(async state => {
  if (!state.batch?.running) return;
  await chrome.storage.session.set({ batch: { ...state.batch, running: false, stopped: true } });
  await chrome.action.setBadgeText({ text: '' });
});

async function publish() {
  const { total, opened, review, skipped, running, stopping, failures, uncertain } = batch;
  const done = opened + review + skipped + failures.length;
  const cleanup = !running && !stopping && opened === total && batch.pairs.length === total
    ? { id: crypto.randomUUID(), pairs: batch.pairs } : null;
  await chrome.storage.session.set({ batch: {
    total, opened, review, skipped, done, failures, uncertain, running, stopping, stopped: !running && done < total, cleanup
  } });
  await chrome.action.setBadgeText({ text: running ? String(total - done) : '' });
}

async function processBatch(items, settings) {
  try {
    for (const [index, { sourceTabId, title, sourceUrl }] of items.entries()) {
      if (batch.stopping) break;
      let outcome;
      try {
        outcome = await start({ settings, sourceTabId, title }, sourceUrl);
      } catch {
        outcome = 'skipped';
      }
      if (['opened', 'skipped', 'review'].includes(outcome)) batch[outcome]++;
      else if (outcome === 'uncertain') {
        batch.review++;
        batch.uncertain.push(index + 1);
      } else {
        batch.failures.push({ number: index + 1, sourceTabId, reason: outcome });
      }
      if (batch.stopping || index === items.length - 1) break;
      await publish();
      await wait(800);
    }
  } finally {
    batch.running = false;
    try { await publish(); } finally { batch = null; }
  }
}

// Serialize backup removal with the full verify, save and close operation.
let cleanupBusy = false;
async function handlePopup(request) {
  await initialized;
  if (cleanupBusy) throw new Error('正在处理旧页或标题备份，请稍候。');
  if (request.type === 'stopBatch') {
    if (batch?.running) {
      batch.stopping = true;
      await publish();
    }
    return;
  }
  if (batch) throw new Error('已有批量任务正在处理。');
  if (['verifyBatch', 'closeBatch', 'clearBackups'].includes(request.type)) {
    const confirm = request.type === 'closeBatch';
    if (confirm && !request.proof) throw new Error('请先核对帖子。');
    cleanupBusy = true;
    try {
      if (request.type === 'clearBackups') return await clearBackups(request.keys);
      return await verifyBatch(request.id, confirm ? request.proof : null);
    } finally { cleanupBusy = false; }
  }
  if (request.type === 'start') return start(request);
  const { items, settings, host } = request;
  if (request.type !== 'batch' || !host || !Array.isArray(items) || !items.length) {
    throw new Error('请选择同一个旧域名下的标签页。');
  }
  const seen = new Set();
  const site = parseSite(settings.address);
  for (const { sourceTabId, title, sourceUrl } of items) {
    if (!Number.isInteger(sourceTabId) || sourceTabId < 0 || seen.has(sourceTabId) ||
        webURL(sourceUrl)?.host !== host) throw new Error('请重新选择旧标签页。');
    seen.add(sourceTabId);
    searchURL(site, title);
  }
  batch = { total: items.length, opened: 0, review: 0, skipped: 0, failures: [], uncertain: [], pairs: [], running: true, stopping: false };
  try {
    await chrome.storage.session.set({ sourceHost: host });
    await publish();
  } catch (error) { batch = null; throw error; }
  void processBatch(items, settings);
}

chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (sender.url === popupURL) {
    handlePopup(request).then(result => reply({ ok: true, result })).catch(error => reply({ error: error.message }));
    return true;
  }
  const id = sender.tab?.id;
  const job = jobs.get(id);
  if (!job || job.key !== request.key || sender.origin !== job.origin || sender.frameId !== 0) return;
  if (request.type === 'submitted' && job.phase === 'filling') {
    job.phase = job.openExact ? 'results' : 'manual';
    resetDeadline(id, job);
  } else if (request.type === 'opening' && job.openExact &&
             ['results', 'matching'].includes(job.phase) && webURL(request.href)?.origin === job.origin) {
    job.phase = 'opening';
    job.href = request.href;
  } else if (request.type === 'done') {
    finish(id, ['field', 'control', 'uncertain'].includes(request.reason) ? request.reason : 'review');
  } else return;
  reply({ ok: true });
});
