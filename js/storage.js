const KEYS = {
  FAVORITES: 'reelai_favorites_v1',
  HISTORY: 'reelai_history_v1',
  CUSTOM_DRAMAS: 'reelai_custom_dramas_v1',
  SETTINGS: 'reelai_settings_v1',
  DRAMA_CACHE: 'reelai_drama_cache_v1'
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('localStorage write failed:', err);
  }
}

export function getFavorites() {
  const list = readJSON(KEYS.FAVORITES, []);
  return Array.isArray(list) ? list : [];
}

export function isFavorite(dramaId) {
  return getFavorites().some((item) => item.id === dramaId);
}

export function toggleFavorite(drama) {
  const favs = getFavorites();
  const idx = favs.findIndex((item) => item.id === drama.id);
  if (idx >= 0) {
    favs.splice(idx, 1);
    writeJSON(KEYS.FAVORITES, favs);
    return false;
  }
  favs.unshift({
    ...drama,
    savedAt: Date.now()
  });
  writeJSON(KEYS.FAVORITES, favs.slice(0, 120));
  return true;
}

export function getHistory() {
  const map = readJSON(KEYS.HISTORY, {});
  return map && typeof map === 'object' ? map : {};
}

export function getHistoryList() {
  return Object.values(getHistory()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function saveWatchProgress(drama, epIndex, currentTime, duration, lineIndex = 0) {
  if (!drama || !drama.id) return;
  const history = getHistory();
  const prev = history[drama.id];
  const watchedSet = new Set(Array.isArray(prev?.watchedEps) ? prev.watchedEps : []);
  watchedSet.add(epIndex);

  history[drama.id] = {
    drama,
    epIndex,
    lineIndex,
    watchedEps: Array.from(watchedSet),
    currentTime: Math.max(0, Math.floor(currentTime || 0)),
    duration: Math.max(0, Math.floor(duration || 0)),
    updatedAt: Date.now()
  };

  const entries = Object.entries(history)
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
    .slice(0, 60);
  writeJSON(KEYS.HISTORY, Object.fromEntries(entries));
}

export function getDramaProgress(dramaId) {
  return getHistory()[dramaId] || null;
}

export function clearHistory() {
  writeJSON(KEYS.HISTORY, {});
}

export function cacheDramaSnapshot(drama) {
  if (!drama || !drama.id) return;
  const cache = readJSON(KEYS.DRAMA_CACHE, {});
  cache[drama.id] = { drama, cachedAt: Date.now() };
  const trimmed = Object.entries(cache)
    .sort((a, b) => (b[1].cachedAt || 0) - (a[1].cachedAt || 0))
    .slice(0, 40);
  writeJSON(KEYS.DRAMA_CACHE, Object.fromEntries(trimmed));
}

export function getCachedDrama(dramaId) {
  const cache = readJSON(KEYS.DRAMA_CACHE, {});
  return cache[dramaId]?.drama || null;
}

export function getCustomDramas() {
  const list = readJSON(KEYS.CUSTOM_DRAMAS, []);
  return Array.isArray(list) ? list : [];
}

export function addCustomDrama(drama) {
  const list = getCustomDramas();
  const existingIdx = list.findIndex((d) => d.id === drama.id);
  if (existingIdx >= 0) {
    list[existingIdx] = drama;
  } else {
    list.unshift(drama);
  }
  writeJSON(KEYS.CUSTOM_DRAMAS, list.slice(0, 100));
  return drama;
}

export function removeCustomDrama(dramaId) {
  const list = getCustomDramas().filter((d) => d.id !== dramaId);
  writeJSON(KEYS.CUSTOM_DRAMAS, list);
}

export function getSettings() {
  return {
    ytApiKey: '',
    autoNext: true,
    playbackRate: 1,
    fitMode: 'cover',
    ...readJSON(KEYS.SETTINGS, {})
  };
}

export function updateSettings(patch) {
  const next = { ...getSettings(), ...patch };
  writeJSON(KEYS.SETTINGS, next);
  return next;
}

export function exportAllData() {
  return JSON.stringify(
    {
      app: 'reelai-pwa',
      version: 2,
      exportedAt: new Date().toISOString(),
      favorites: getFavorites(),
      history: getHistory(),
      customDramas: getCustomDramas()
    },
    null,
    2
  );
}

export function importAllData(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('無效的備份檔案格式');
  }
  if (Array.isArray(parsed.favorites)) {
    writeJSON(KEYS.FAVORITES, parsed.favorites);
  }
  if (parsed.history && typeof parsed.history === 'object') {
    writeJSON(KEYS.HISTORY, parsed.history);
  }
  if (Array.isArray(parsed.customDramas)) {
    writeJSON(KEYS.CUSTOM_DRAMAS, parsed.customDramas);
  }
}
