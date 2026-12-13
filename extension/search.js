// Runs in the extension's isolated world, and only in a newly created tab.
// This function is passed to scripting.executeScript, so all helpers live inside.
export async function searchPage({ key, origin, query, form, openExact, until }) {
  if (location.origin !== origin || Date.now() > until) return;
  if (globalThis.__recoverJob === key) return 'same-document';
  globalThis.__recoverJob = key;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const message = (type, data) => chrome.runtime.sendMessage({ type, key, ...data }).catch(() => null);
  const norm = text => (text || '').normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();
  const visible = el => !!el?.getClientRects().length && getComputedStyle(el).visibility === 'visible' &&
    !el.closest('[hidden],[inert],[aria-hidden="true"]');
  const sameSite = href => {
    try {
      const url = new URL(href, location.href);
      return url.origin === origin && !url.username && !url.password && /^https?:$/.test(url.protocol);
    } catch { return false; }
  };
  let cancelled = false;
  const controller = new AbortController();
  const stop = reason => {
    cancelled = true;
    controller.abort();
    void message('done', { reason });
  };
  for (const type of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(type, event => { if (event.isTrusted) stop(); },
      { capture: true, signal: controller.signal, passive: true });
  }
  const expired = () => cancelled || Date.now() > until || location.origin !== origin;

  function notice(text, reason) {
    if (expired()) return;
    stop(reason);
    const host = document.createElement('div');
    host.style.cssText = 'all:initial!important;position:fixed!important;right:16px!important;bottom:18px!important;z-index:2147483647!important';
    const shadow = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');
    box.style.cssText = 'padding:14px 16px;background:#fff;color:#163834;font:14px/1.55 system-ui,sans-serif;box-shadow:0 5px 32px #122c2b32;border-radius:14px;border:1px solid #dce8e5;max-width:min(315px,75vw);overflow-wrap:anywhere';
    const label = document.createElement('strong');
    label.textContent = text;
    const detail = document.createElement('div');
    detail.style.cssText = 'color:#55706b;margin:6px 0 10px;max-height:68px;overflow:auto;user-select:all';
    detail.textContent = query;
    const copy = document.createElement('button');
    const close = document.createElement('button');
    copy.textContent = '复制标题';
    close.textContent = '关闭';
    for (const b of [copy, close]) {
      b.style.cssText = 'cursor:pointer;background:#e4f4ee;color:#006752;font:600 13px system-ui;border:0;padding:6px 10px;border-radius:7px;margin-right:8px';
    }
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(query); copy.textContent = '已复制'; }
      catch { copy.textContent = '请手动复制上方标题'; }
    };
    close.onclick = () => host.remove();
    box.append(label, detail, copy, close);
    shadow.append(box);
    document.documentElement.append(host);
  }

  const attributes = el => ['id', 'name', 'class', 'aria-label', 'title', 'placeholder', 'role', 'data-testid']
    .map(attr => el?.getAttribute(attr) || '').join(' ');
  const searchHint = /搜[索尋寻]|检索|查[找詢询]|search|(?:^|\W)(?:q|kw|wd|keyword[s]?|query|s|srchtxt)(?:$|\W)/i;
  const controlHint = /^(?:搜[索尋寻]?|检索|查[找詢询]|search|🔍|🔎)$/i;
  const controlText = el => norm(el.innerText || el.value || el.title || el.getAttribute('aria-label')).replace(/\s/g, '');
  const safeForm = f => !f || (sameSite(f.action) && !f.querySelector('input[type=password],input[type=file]') &&
    ['', '_self', '_blank'].includes(f.target.toLowerCase()) && ['get', 'post'].includes(f.method));
  function findField() {
    const fields = document.querySelectorAll('input:not([type]), input[type="text"], input[type="search"], input[type="searchbox"]');
    for (const el of fields) {
      if (!visible(el) || el.disabled || el.readOnly || !safeForm(el.form)) continue;
      const fieldHint = searchHint.test(attributes(el)) || el.type === 'search';
      const formHint = el.form && (searchHint.test(attributes(el.form)) || /search/i.test(el.form.action) ||
        [...el.form.querySelectorAll('button, input[type=submit]')].some(b => controlHint.test(controlText(b))));
      if (fieldHint || el.closest('[role="search"]')) return el;
      if (formHint && el.form.querySelectorAll('input:not([type]),input[type=text],input[type=search]').length === 1) return el;
    }
  }

  function revealSearch() {
    for (const el of document.querySelectorAll('button,[role="button"],a[href],[aria-label],[title],.search-icon,.search-toggle,.search-btn')) {
      if (!visible(el) || el.form || el.matches('input,textarea,select') || el.closest('form')) continue;
      const anchor = el.closest('a');
      if (anchor && (!['', '#'].includes(anchor.getAttribute('href')) || anchor.target)) continue;
      if (controlHint.test(controlText(el)) ||
          /search[-_ ]?(icon|toggle|btn|button|open|trigger)|(?:toggle|open)[-_ ]?search/i.test(attributes(el))) {
        el.click();
        return true;
      }
    }
  }

  function submitControl(input) {
    // Search widgets often use a nested input and a sibling button. Starting
    // closest() on the input itself yields no children for .search-input.
    const controls = 'button,input[type=submit],input[type=button],[role="button"],.search-btn,.search-submit,.search-button';
    let scope = input.form || input.parentElement;
    for (let level = 0; scope && level < 4; level++, scope = scope.parentElement) {
      if (level && (input.form || scope === document.body || scope === document.documentElement)) break;
      if (level && [...scope.querySelectorAll('input')].some(other =>
          other !== input && ['text','search','password'].includes(other.type) && visible(other))) break;
      for (const b of scope.querySelectorAll(controls)) {
        if (!visible(b) || b === input || (b.form && b.form !== input.form) || b.closest('a')) continue;
        const text = controlText(b);
        const searchButton = controlHint.test(text) ||
          /^(?:站内搜索|搜索帖子|搜索本站|搜一下|查找帖子|searchposts|submitsearch)$/i.test(text) ||
          (!text && (/search|搜索/i.test(attributes(b)) || (input.form && b.type === 'submit')));
        if (!searchButton || b.type === 'reset') continue;
        if ((b.hasAttribute('formaction') && !sameSite(b.formAction)) ||
            (b.formTarget && !['_self', '_blank'].includes(b.formTarget.toLowerCase()))) return { unsafe: true };
        return { button: b };
      }
    }
    return {};
  }

  // Reacquire controls after a framework replaces them. Only re-fill an empty
  // or replaced field, and do not retry the actual submission.
  async function prepareSearch() {
    const started = Date.now();
    const deadline = Math.min(until - 1000, started + 12000);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    let revealed = false;
    let previous;
    let filledAt = 0;
    let fills = 0;
    while (Date.now() < deadline && !expired()) {
      const input = findField();
      if (!input) {
        if (!revealed && !previous && Date.now() - started >= 500) {
          revealed = revealSearch();
        }
        await wait(200);
        continue;
      }
      if (input !== previous || !input.value) {
        if (fills >= 3) break;
        previous = input;
        input.focus({preventScroll:true});
        if (!input.isConnected) { await wait(180); continue; }
        if (input.value !== query || !fills) {
          setter.call(input, query);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        fills++;
        filledAt = Date.now();
        await wait(350);
        continue;
      }
      if (input.value !== query) break;
      const { button, unsafe } = submitControl(input);
      if (unsafe) break;
      if (button && (button.disabled || button.matches(':disabled,[aria-disabled="true"]'))) {
        await wait(180);
        continue;
      }
      if (!button && Date.now() - filledAt < 900) {
        await wait(180);
        continue;
      }
      return { input, button };
    }
    if (expired()) return;
    if (!previous) notice('未识别到搜索框。可复制标题后手动搜索。', 'field');
    else notice('搜索框或按钮尚未就绪，请检查后手动搜索。', 'control');
  }

  // Only exact, visible same-origin links count. Repeated links to the same
  // destination (image + text) are a single result. Ignore navigation and ads.
  function matches() {
    const found = new Set();
    const expected = norm(query);
    for (const a of document.querySelectorAll('a[href]')) {
      if (!a.href || a.hasAttribute('download') || a.closest('nav,footer,[role="navigation"],[rel~="sponsored"]')) continue;
      const text = norm(a.textContent);
      if ((text || norm(a.getAttribute('title') || a.getAttribute('aria-label') || a.querySelector('img')?.alt)) !== expected) continue;
      if (!sameSite(a.href) || !visible(a) || a.href === location.href || a.getAttribute('href').startsWith('#')) continue;
      found.add(a.href);
    }
    return found;
  }

  const before = form ? matches() : new Set();
  const initialUrl = location.href;
  let submittedField;
  if (form) {
    const prepared = await prepareSearch();
    if (!prepared || expired()) return;
    const { input, button } = prepared;
    // Enable the next full-page load before submitting. SPA results are handled below.
    const armed = await message('submitted');
    if (expired() || !armed?.ok) return;
    if (!input.isConnected || input.value !== query || !safeForm(input.form) ||
        (button && (!button.isConnected || button.disabled || submitControl(input).button !== button))) {
      return notice('搜索控件发生变化，请手动确认后搜索。', 'control');
    }
    // Keep sites that normally open a separate results window in our new tab.
    if (input.form) input.form.target = '_self';
    if (button?.hasAttribute('formtarget')) button.formTarget = '_self';
    submittedField = input;
    if (button) button.click();
    else if (input.form) HTMLFormElement.prototype.requestSubmit.call(input.form);
    else {
      const event = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
      input.dispatchEvent(new KeyboardEvent('keydown', event));
      input.dispatchEvent(new KeyboardEvent('keyup', event));
    }
    if (!openExact) {
      // A full navigation is tracked by the worker. Give in-page searches
      // time to render before releasing the next item.
      await wait(1200);
      return stop();
    }
  }

  let previous = '';
  let stableSince = 0;
  const deadline = Date.now() + 6500;
  while (Date.now() < deadline && !expired()) {
    await wait(250);
    if (expired()) return;
    const items = matches();
    if (items.size > 1) return notice('找到多个同名链接，请在结果中选择。');
    const [href] = items;
    if (!href || before.has(href) || document.querySelector('[aria-busy="true"]')) {
      previous = '';
      continue;
    }
    if (href !== previous) stableSince = Date.now();
    previous = href;
    if (Date.now() - stableSince >= 750) {
      const armed = await message('opening', { href });
      if (expired() || !armed?.ok) return;
      controller.abort();
      location.assign(href);
      return;
    }
  }
  if (form && location.href === initialUrl && submittedField?.isConnected &&
      submittedField.value === query && !document.querySelector('[role="listbox"],[role="status"],[class*="search-result" i]')) {
    return notice('已尝试提交，未能确认页面响应。请查看搜索框或手动搜索。', 'uncertain');
  }
  notice('没有找到唯一同名链接，请查看搜索结果。');
}
