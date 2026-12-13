export const defaults = { address: '', openExact: true };
export const clean = value => (value ?? '').replace(/\s+/gu, ' ').trim();

export function webURL(value) {
  try {
    const u = new URL(value);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u;
  } catch { /* Internal tabs and incomplete addresses don't have a usable URL. */ }
  return null;
}

// Keep placeholders outside the authority and never allow a keyword to change the site.
export function parseSite(value) {
  let address = value.trim();
  if (!address) throw new Error('请先填写新站地址。');
  if (address.length > 2048 || /[\s\\]/u.test(address)) throw new Error('请检查网址，去掉空格和反斜杠。');
  if (!/^https?:\/\//i.test(address)) {
    if (/^[a-z][a-z0-9+.-]*:(?!\d+([/?#]|$))/i.test(address) || address.startsWith('/')) {
      throw new Error('请填写网站域名或 http、https 网址。');
    }
    address = 'https://' + address;
  }
  const [, authority, rest] = address.match(/^https?:\/\/([^/?#]+)(.*)$/i) || [];
  const url = webURL(address);
  if (!url || !authority || url.hostname.includes('*') || /[{}@]/.test(authority) || /%7bq%7d/i.test(authority) ||
      (!url.hostname.includes('.') && url.hostname !== 'localhost' && !url.hostname.startsWith('['))) {
    throw new Error('网址无效，请填写完整域名，不要包含账号或密码。');
  }
  const path = rest.replace(/%7bq%7d|fr123/gi, '{q}');
  const template = path.includes('{q}');
  if (/[{}]/.test(path.replaceAll('{q}', ''))) throw new Error('搜索词占位符应为 {q}。');
  return {
    address: url.origin + path,
    origin: url.origin,
    pattern: url.protocol + '//' + url.hostname + '/*',
    template
  };
}

export function searchURL(site, title) {
  const query = clean(title);
  if (!query || query.length > 512) throw new Error('请输入 1 到 512 个字符的页面标题。');
  const url = webURL(site.address.replaceAll('{q}', encodeURIComponent(query)));
  if (!url || url.origin !== site.origin) throw new Error('请检查新站的搜索网址。');
  return url.href;
}

// Use separator boundaries rather than trimming common characters from post names.
// Keep compact Latin hyphens/underscores (Wi-Fi, 2026-12-13, file_name)
// unless other tabs or a site name confirm they are part of the site wrapper.
const separators = /\s*(?:\|+|｜+|[»›«‹]|::|[—–－]+|[-_]+|[·•◆])\s*/gu;
const siteLike = /(?:论坛|論壇|社区|社區|网站|站点|站名|博客|站点名|网站名|贴吧|网|網|吧|BBS|forums?|\.(?:com|net|org|cn|cc|me|io|tv))$/i;

function splitTitle(value) {
  const raw = clean(value);
  const trimmed = raw.replace(/\s*(?:[-_|｜—–·]+\s*)?powered\s+by\s+(?:discuz|phpwind|xenforo|phpbb|vbulletin|discourse)\b.*$/iu, '').trim() || raw;
  const text = trimmed.replace(/^(?:【([^】]+)】|\[([^\]]+)\])\s*|\s*(?:【([^】]+)】|\[([^\]]+)\])$/gu,
    (part, a, b, c, d) => siteLike.test(a || b || c || d) ? '' : part).trim() || trimmed;
  const cuts = [];
  for (const match of text.matchAll(separators)) {
    const left = text.slice(0, match.index);
    const right = text.slice(match.index + match[0].length);
    if (!left || !right || (/^[-_]$/.test(match[0]) && /\d$/.test(left) && /^\d/.test(right))) continue;
    const strong = /\s|[|｜—–－»›«‹]|::/.test(match[0]) ||
      (/^[-_]$/.test(match[0]) && /\p{Script=Han}$/u.test(left) && /^\p{Script=Han}/u.test(right));
    cuts.push({ left, right, strong });
  }
  return { text, cuts, powered: raw !== trimmed };
}

function removeNamedSite(text, name) {
  const start = text.toLowerCase().lastIndexOf(name.toLowerCase());
  if (start < 0) return '';
  const left = text.slice(0, start).replace(/[\s|｜»›«‹:：—–－_·•◆\-【[(（]+$/u, '');
  const right = text.slice(start + name.length).replace(/^[\s|｜»›«‹:：—–－_·•◆\-】\])）]+/u, '');
  return left || right;
}

// Build once per host, so an unrelated tab or a different category cannot
// disable title cleanup for all other tabs. Only compare distinct titles.
export function titleCleaner(titles = []) {
  const prefixes = new Map();
  const suffixes = new Map();
  const add = (map, part) => map.set(part, (map.get(part) || 0) + 1);
  for (const value of new Set(titles.map(clean))) {
    for (const { left, right } of splitTitle(value).cuts) {
      add(prefixes, left);
      add(suffixes, right);
    }
  }
  return (value, siteName = '') => {
    const { text, cuts, powered } = splitTitle(value);
    const name = clean(siteName);
    if (name) {
      const stripped = removeNamedSite(text, name);
      if (stripped) return stripped;
    }
    if (!cuts.length) {
      const tail = text.slice(text.lastIndexOf(' ') + 1);
      if (tail !== text && tail.length >= 2 && siteLike.test(tail)) return text.slice(0, -tail.length).trim();
      return text;
    }
    const first = cuts[0];
    const last = cuts.at(-1);
    const commonEnd = cuts.find(c => suffixes.get(c.right) > 1);
    const commonStart = cuts.findLast(c => prefixes.get(c.left) > 1);
    // Discuz often ends titles with " - section - site - Powered by Discuz!".
    const strongCuts = cuts.filter(c => c.strong);
    if (powered && strongCuts.length >= 2) return strongCuts.at(-2).left;
    if (siteLike.test(first.left) && !siteLike.test(last.right) && !commonEnd) return first.right;
    for (let i = 0; i < cuts.length - 1; i++) {
      const section = cuts[i + 1].left.slice(text.length - cuts[i].right.length);
      if (siteLike.test(section) || /(?:版块|板块|分区|专版|专区|频道|版面|讨论区|讨论版)$/.test(section)) return cuts[i].left;
    }
    if (commonEnd) return commonEnd.left;
    if (commonStart && !siteLike.test(last.right)) return commonStart.right;
    if (siteLike.test(last.right)) return last.left;
    return strongCuts.at(-1)?.left || text;
  };
}

export const shortTitle = titleCleaner();
