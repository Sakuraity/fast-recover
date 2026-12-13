import { clean, webURL } from './core.js';

// Read only a live, active document. Never run scripts on a background or
// discarded tab to recover its heading. Use the browser's cached title instead.
export async function titleChoices(tab) {
  const url = webURL(tab?.url);
  if (!url || tab.incognito) return [];
  const raw = clean(tab.title);
  const choices = [];
  function add(label, text) {
    const title = clean(text);
    if (title && title.length <= 512 && !choices.some(item => item.title === title)) {
      choices.push({ label, title });
    }
  }
  if (tab.active && !tab.discarded && !tab.frozen && tab.status === 'complete') {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [tab.url],
        func: expected => {
          if (location.href !== expected || document.visibilityState === 'hidden') return;
          const specific = document.querySelector('#thread_subject, #topic-title h1, h1.p-title-value, article h1, h1[itemprop="headline"], h1.topic-title, h1.post-title')
            || document.querySelector('[itemprop="headline"]:not(meta), .topic-title, .post-title');
          const heading = specific || document.querySelector('h1');
          const siteName = document.querySelector('meta[property="og:site_name"]')?.content;
          return {
            heading: heading?.textContent?.trim().slice(0, 513),
            socialTitle: document.querySelector('meta[property="og:title"],meta[itemprop="headline"]')?.content?.trim().slice(0, 513),
            siteName: siteName?.trim().slice(0, 128),
            selected: window.getSelection()?.toString().trim().slice(0, 513),
            specific: !!specific
          };
        }
      });
      const h = clean(result?.heading);
      const social = clean(result?.socialTitle);
      const siteName = clean(result?.siteName);
      if (h && h !== siteName && (result?.specific || (raw.includes(h) && h !== raw && h.length >= 2))) add('帖内标题', h);
      if (social && social !== siteName && social !== raw && raw.includes(social)) add('帖子标题', social);
      add('标签页标题', raw);
      add('页内标题', h);
      add('选中文字', result?.selected);
    } catch { /* A restricted or unloaded page still has browser tab metadata. */ }
  }
  add('标签页标题', raw);
  return choices;
}

export function listOpen(tabs) {
  return tabs.flatMap(tab => {
    const url = webURL(tab.url);
    const title = clean(tab.title);
    if (tab.incognito || !url || !title) return [];
    return [{ tabId: tab.id, url: tab.url, title, host: url.host, asleep: tab.discarded || tab.frozen }];
  });
}
