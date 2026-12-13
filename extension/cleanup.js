import { webURL } from './core.js';
import { saveTitles } from './backups.js';

async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Retain only the identities needed to re-check this exact batch, never a
// query, a post, or a complete URL. Never select tabs for removal by hostname.
export async function makePair(sourceId, sourceUrl, targetId, targetUrl, title) {
  const old = webURL(sourceUrl);
  const next = webURL(targetUrl);
  if (!old || !next || old.host === next.host) return null;
  return {
    sourceId, targetId, oldHost: old.host, newHost: next.host,
    pattern: old.protocol + '//' + old.hostname + '/*',
    oldKey: await digest(old.href), newKey: await digest(next.href),
    titleKey: await digest(normalTitle(title))
  };
}

export function eligible(state) {
  const pairs = state?.cleanup?.pairs;
  if (!state?.cleanup?.id || !Array.isArray(pairs) || state.running || state.stopped ||
      state.stopping || !state.total || state.done !== state.total || state.opened !== state.total ||
      state.review || state.skipped || state.failures?.length || state.uncertain?.length ||
      pairs.length !== state.total) return false;
  const ids = new Set();
  for (const p of pairs) {
    if (!p || !p.oldKey || !p.newKey || !p.titleKey || !p.oldHost || !p.newHost || p.oldHost === p.newHost ||
        p.oldHost !== pairs[0].oldHost || p.newHost !== pairs[0].newHost) return false;
    for (const id of [p.sourceId, p.targetId]) {
      if (!Number.isInteger(id) || id < 0 || ids.has(id)) return false;
      ids.add(id);
    }
  }
  return true;
}

// Isolated, read-only snapshot of the live document. No fetch, navigation,
// scrolling, focus, or attempts to wake or hydrate a page.
async function readPost(expectedUrl, source) {
  const normalize = value => (value || '').normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (location.href !== expectedUrl || document.readyState !== 'complete') return { error: '页面已变化或尚未加载完成' };
  if (source) {
    const edited = Array.from(document.querySelectorAll('textarea,input,select,[contenteditable]')).some(el => {
      if (el.isContentEditable) return !!normalize(el.innerText);
      if (el.tagName === 'TEXTAREA') return !!el.value.trim() || el.value !== el.defaultValue;
      if (el.tagName === 'SELECT') {
        const options = Array.from(el.options);
        if (!el.multiple && !options.some(opt => opt.defaultSelected)) return el.selectedIndex > 0;
        return options.some(opt => opt.selected !== opt.defaultSelected);
      }
      if (el.tagName !== 'INPUT' || ['hidden','submit','button','reset','image'].includes(el.type)) return false;
      if (['checkbox','radio'].includes(el.type)) return el.checked !== el.defaultChecked;
      return el.value !== el.defaultValue;
    });
    if (edited || document.designMode === 'on') return { error: '旧页可能有未保存的输入' };
  }

  const heading = document.querySelector('#thread_subject, #topic-title h1, h1.p-title-value, h1.post-title, article h1, main h1')
    || document.querySelector('h1, [itemprop="headline"]:not(meta), .topic-title, .post-title');
  const body = document.querySelector('[id^="postmessage_"], [itemprop="articleBody"], .message-body, .post-content, .post-body, .entry-content, .topic-body .cooked')
    || document.querySelector('article') || document.querySelector('main');
  const visible = el => el?.getClientRects().length && getComputedStyle(el).visibility === 'visible' &&
    !el.closest('[hidden],[aria-hidden="true"],[aria-busy="true"]');
  if (!visible(heading) || !visible(body)) return { error: '无法识别主帖标题或正文' };
  const title = normalize(heading.innerText);
  let text = normalize(body.innerText);
  if (body.contains(heading) && text.startsWith(title)) text = text.slice(title.length).trim();
  if (!title || !text || text === title ||
      /^(?:登录|注册|安全验证|访问受限|请先登录|页面不存在|验证码|loading|sign in|log in|access denied|404|403)/i.test(title) ||
      /^(?:请先登录|登录后可见|内容已隐藏|正在加载|加载中|请完成验证|loading\b)/i.test(text) ||
      body.querySelector('input[type=password],[aria-busy="true"],.locked,.paywall')) {
    return { error: '主帖正文为空、加载中或受限' };
  }
  if (body.querySelector('iframe,video,audio,canvas,embed,object,svg')) return { error: '主帖含有无法核对的媒体' };
  const links = [];
  for (const a of body.querySelectorAll('a[href]')) {
    try {
      const u = new URL(a.href);
      links.push(u.origin === location.origin ? u.pathname + u.search + u.hash : u.href);
    } catch { return { error: '正文链接无法核对' }; }
  }
  const images = [];
  for (const img of body.querySelectorAll('img')) {
    const lazySource = img.dataset.src || img.dataset.original;
    if (!img.complete || !img.currentSrc || !img.naturalWidth || !img.naturalHeight || !crypto.subtle ||
        img.naturalWidth * img.naturalHeight > 16000000 ||
        (lazySource && new URL(lazySource, document.baseURI).href !== img.currentSrc)) {
      return { error: '图片尚未加载或无法核对' };
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const hash = await crypto.subtle.digest('SHA-256', pixels);
      images.push([canvas.width, canvas.height, img.alt, ...new Uint8Array(hash)]);
      canvas.width = 0;
    } catch { return { error: '无法核对主帖图片' }; }
  }
  return { title, text, links, images };
}

async function pageFor(id, host, key) {
  const tab = await chrome.tabs.get(id).catch(() => null);
  if (!tab) throw new Error('标签页已关闭或不可用');
  if (tab.discarded || tab.frozen) throw new Error('页面已休眠，无法核对正文');
  const url = webURL(tab.url);
  if (tab.incognito || tab.pendingUrl || tab.status !== 'complete' || url?.host !== host ||
      await digest(url.href) !== key) throw new Error('标签页地址或加载状态已变化');
  return tab;
}

async function inspect(tab, source) {
  let timer;
  try {
    const [frame] = await Promise.race([
      chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: readPost, args: [tab.url, source], injectImmediately: true
      }),
      new Promise((resolve, reject) => { timer = setTimeout(reject, 7000); })
    ]);
    if (frame?.result?.error) throw new Error(frame.result.error);
    if (!frame?.documentId || !frame.result?.title || !frame.result?.text) throw new Error('未读到完整主帖');
    return { documentId: frame.documentId, title: frame.result.title, key: await digest(JSON.stringify(frame.result)) };
  } catch (error) {
    throw new Error(error?.message && /[\u4e00-\u9fff]/.test(error.message) ? error.message : '无法读取已打开的主帖，请检查站点权限');
  } finally { clearTimeout(timer); }
}

async function currentBatch(id) {
  const { batch } = await chrome.storage.session.get('batch');
  if (!eligible(batch) || batch.cleanup.id !== id) throw new Error('本批记录已变化，无法关闭旧页。');
  return batch;
}

function normalTitle(value) {
  return value.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();
}

async function inspectPair(pair, index) {
  try {
    const [old, next] = await Promise.all([
      pageFor(pair.sourceId, pair.oldHost, pair.oldKey),
      pageFor(pair.targetId, pair.newHost, pair.newKey)
    ]);
    const [a, b] = await Promise.all([inspect(old, true), inspect(next, false)]);
    if (a.title !== b.title) throw new Error('新旧帖子标题不同');
    if (await digest(normalTitle(a.title)) !== pair.titleKey) throw new Error('标题与原搜索词不符');
    if (a.key !== b.key) throw new Error('主帖正文、链接或图片不同');
    return { title: a.title, identity: [a.documentId, b.documentId, a.key] };
  } catch (error) { throw new Error('第 ' + (index + 1) + ' 项' + error.message + '，旧页全部保留。'); }
}

// Confirmation re-reads both documents and checks the same session record.
// The popup supplies a proof of its preview, never an arbitrary set of tab IDs.
export async function verifyBatch(id, confirmation = null) {
  const state = await currentBatch(id);
  const { pairs } = state.cleanup;
  const ids = new Set(pairs.flatMap(p => [p.sourceId, p.targetId]));
  let changed = false;
  const removed = tabId => { if (ids.has(tabId)) changed = true; };
  const updated = (tabId, info) => {
    if (info.url || info.status === 'loading' || info.frozen || info.discarded) removed(tabId);
  };
  chrome.tabs.onRemoved.addListener(removed);
  chrome.tabs.onUpdated.addListener(updated);
  try {
    const posts = [];
    for (let i = 0; i < pairs.length; i += 3) {
      posts.push(...await Promise.all(pairs.slice(i, i + 3).map((p, j) => inspectPair(p, i + j))));
    }
    const proof = await digest(JSON.stringify([id, pairs, posts.map(post => post.identity)]));
    await currentBatch(id);
    if (changed) throw new Error('核对时标签页有变化，已取消操作。');
    const titles = posts.map(post => post.title);
    if (confirmation === null) return { proof, titles };
    if (confirmation !== proof) throw new Error('核对后帖子发生变化，未关闭旧页。');
    // Persist the verified old headings before any destructive browser operation.
    // Keep the backup even if the browser closes only part of the batch.
    await saveTitles(id, titles);
    await currentBatch(id);
    if (changed) throw new Error('备份时标签页有变化，已保留标题备份并取消关闭。');
    const sourceIds = pairs.map(pair => pair.sourceId);
    await chrome.tabs.remove(sourceIds);
    const remaining = (await chrome.tabs.query({})).filter(tab => sourceIds.includes(tab.id)).length;
    await chrome.storage.session.set({ batch: { ...state, cleanup: null, closed: sourceIds.length - remaining } });
    return { closed: sourceIds.length - remaining };
  } finally {
    chrome.tabs.onRemoved.removeListener(removed);
    chrome.tabs.onUpdated.removeListener(updated);
  }
}
