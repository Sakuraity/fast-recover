// One local key per batch. Retrying an interrupted close reuses its backup.
export const backupPrefix = 'titleBackup:';

function matches(record, titles) {
  return Number.isFinite(record?.savedAt) && Array.isArray(record?.titles) &&
    record.titles.length === titles.length && titles.every((title, i) => title === record.titles[i]);
}

export async function saveTitles(id, titles) {
  const key = backupPrefix + id;
  try {
    const existing = (await chrome.storage.local.get(key))[key];
    if (matches(existing, titles)) return;
    if (existing !== undefined) throw new Error('Inconsistent backup');
    await chrome.storage.local.set({ [key]: { savedAt: Date.now(), titles } });
    const saved = (await chrome.storage.local.get(key))[key];
    if (!matches(saved, titles)) throw new Error('Incomplete backup');
  } catch {
    throw new Error('无法确认标题已备份，旧页全部保留。请检查本机存储空间后重新核对。');
  }
}

export async function listBackups() {
  const local = await chrome.storage.local.get(null);
  return Object.entries(local)
    .filter(([key]) => key.startsWith(backupPrefix))
    .map(([key, record]) => ({ key, savedAt: record.savedAt, titles: record.titles }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

// Only delete keys present in the user's confirmation, never newer batches or settings.
export async function clearBackups(keys) {
  if (!Array.isArray(keys) || !keys.length ||
      !keys.every(key => typeof key === 'string' && key.startsWith(backupPrefix))) {
    throw new Error('请选择要清除的标题备份。');
  }
  try {
    await chrome.storage.local.remove(keys);
    const remaining = await chrome.storage.local.get(keys);
    if (keys.some(key => Object.hasOwn(remaining, key))) throw new Error('Incomplete removal');
  } catch {
    throw new Error('无法确认备份已清除，请重新查看标题备份。');
  }
}
