import { AI_MODELS, BUILTIN_DRAMAS, GENRES, HOT_KEYWORDS } from './catalog.js';
import {
  addCustomDrama,
  clearHistory,
  exportAllData,
  getCustomDramas,
  getFavorites,
  getHistoryList,
  getSettings,
  importAllData,
  isFavorite,
  removeCustomDrama,
  toggleFavorite,
  updateSettings
} from './storage.js';
import {
  buildPlatformLaunchers,
  parseVideoUrl,
  runHybridSearch
} from './search-engine.js';
import { TheaterPlayer } from './player.js';

const state = {
  activeView: 'explore',
  selectedGenre: '全部',
  selectedModel: '全部模型',
  homeQuery: '',
  liveQuery: 'AI短劇',
  searchSourceFilter: 'all',
  searchLocalMatches: [],
  searchOnlineMatches: [],
  libraryTab: 'favorites',
  deferredInstallPrompt: null
};

const dramaRegistry = new Map();
let toastTimer = null;

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function getAllLocalDramas() {
  const merged = [...getCustomDramas(), ...BUILTIN_DRAMAS];
  merged.forEach((d) => dramaRegistry.set(d.id, d));
  return merged;
}

function registerDrama(drama) {
  if (drama && drama.id) dramaRegistry.set(drama.id, drama);
}

const player = new TheaterPlayer({
  onNotify: showToast,
  onStateChanged: () => {
    renderContinueWatching();
    renderLibrary();
  }
});

/* ---------------- NAVIGATION ---------------- */
function navigateTo(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === viewName);
  });

  if (viewName === 'library') {
    renderLibrary();
  } else if (viewName === 'search') {
    renderPlatformLaunchers(state.liveQuery);
    if (state.searchLocalMatches.length === 0 && state.searchOnlineMatches.length === 0) {
      executeLiveSearch(state.liveQuery);
    }
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------------- EXPLORE VIEW ---------------- */
function renderHero() {
  const dramas = getAllLocalDramas();
  const featured = dramas.find((d) => d.featured) || dramas[0];
  if (!featured) return;
  registerDrama(featured);

  const hero = document.getElementById('heroSpotlight');
  hero.innerHTML = '';

  const bg = document.createElement('div');
  bg.className = 'hero-bg-blur';
  bg.style.backgroundImage = `url("${featured.poster}")`;

  const scrim = document.createElement('div');
  scrim.className = 'hero-scrim';

  const body = document.createElement('div');
  body.className = 'hero-body';

  const kicker = document.createElement('div');
  kicker.className = 'hero-kicker';
  const adBadge = document.createElement('span');
  adBadge.className = 'badge-adfree';
  adBadge.textContent = '100% 無廣告直連';
  const modelBadge = document.createElement('span');
  modelBadge.className = 'badge-gold';
  modelBadge.textContent = `精選主打 · ${featured.aiModel}`;
  kicker.append(adBadge, modelBadge);

  const h1 = document.createElement('h1');
  h1.className = 'hero-title';
  h1.textContent = featured.title;

  const meta = document.createElement('div');
  meta.className = 'hero-meta';
  meta.textContent = `${featured.genre} · 全 ${featured.episodes.length} 集 · ${featured.creator}`;

  const desc = document.createElement('p');
  desc.className = 'hero-desc';
  desc.textContent = featured.description;

  const ctaRow = document.createElement('div');
  ctaRow.className = 'hero-cta-row';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'btn-primary';
  playBtn.textContent = '立即全螢幕觀看';
  playBtn.addEventListener('click', () => player.open(featured));

  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = 'btn-secondary';
  favBtn.textContent = isFavorite(featured.id) ? '已加入追劇' : '+ 加入追劇清單';
  favBtn.addEventListener('click', () => {
    const added = toggleFavorite(featured);
    favBtn.textContent = added ? '已加入追劇' : '+ 加入追劇清單';
    showToast(added ? '已加入「我的追劇」' : '已移出追劇清單');
  });

  ctaRow.append(playBtn, favBtn);
  body.append(kicker, h1, meta, desc, ctaRow);

  const posterWrap = document.createElement('div');
  posterWrap.className = 'hero-poster-wrap';
  const img = document.createElement('img');
  img.src = featured.poster;
  img.alt = featured.title;
  img.className = 'hero-poster-img';
  posterWrap.appendChild(img);

  hero.append(bg, scrim, body, posterWrap);
}

function renderContinueWatching() {
  const history = getHistoryList();
  const wrap = document.getElementById('continueWatchingWrap');
  const row = document.getElementById('continueWatchingRow');
  if (history.length === 0) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  row.innerHTML = '';

  history.slice(0, 8).forEach((entry) => {
    const { drama, epIndex, currentTime, duration } = entry;
    registerDrama(drama);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'continue-card';
    btn.addEventListener('click', () => player.open(drama, epIndex));

    const thumb = document.createElement('img');
    thumb.className = 'continue-thumb';
    thumb.src = drama.poster || './assets/posters/cyber-rain.jpg';
    thumb.alt = drama.title;
    thumb.loading = 'lazy';

    const info = document.createElement('div');
    info.className = 'continue-info';

    const title = document.createElement('div');
    title.className = 'continue-title';
    title.textContent = drama.title;

    const epText = document.createElement('div');
    epText.className = 'continue-ep';
    epText.textContent = `續看第 ${(epIndex || 0) + 1} 集`;

    const track = document.createElement('div');
    track.className = 'mini-progress-track';
    const fill = document.createElement('div');
    fill.className = 'mini-progress-fill';
    const pct = duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 25;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    info.append(title, epText, track);
    btn.append(thumb, info);
    row.appendChild(btn);
  });
}

function renderFilterChips() {
  const genreRow = document.getElementById('genreChips');
  genreRow.innerHTML = '';
  GENRES.forEach((g) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip ${state.selectedGenre === g ? 'active' : ''}`;
    btn.textContent = g;
    btn.addEventListener('click', () => {
      state.selectedGenre = g;
      renderFilterChips();
      renderExploreGrid();
    });
    genreRow.appendChild(btn);
  });

  const modelRow = document.getElementById('modelChips');
  modelRow.innerHTML = '';
  AI_MODELS.forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip chip-model ${state.selectedModel === m ? 'active' : ''}`;
    btn.textContent = m;
    btn.addEventListener('click', () => {
      state.selectedModel = m;
      renderFilterChips();
      renderExploreGrid();
    });
    modelRow.appendChild(btn);
  });
}

function createPosterCard(drama, options = {}) {
  registerDrama(drama);
  const card = document.createElement('article');
  card.className = 'drama-card';

  const clickable = document.createElement('button');
  clickable.type = 'button';
  clickable.style.textAlign = 'left';
  clickable.style.width = '100%';
  clickable.addEventListener('click', () => player.open(drama));

  const frame = document.createElement('div');
  frame.className = 'poster-frame';

  const img = document.createElement('img');
  img.className = 'poster-img';
  img.src = drama.poster || './assets/posters/cyber-rain.jpg';
  img.alt = drama.title;
  img.loading = 'lazy';

  const topTags = document.createElement('div');
  topTags.className = 'poster-top-tags';

  const badge = document.createElement('span');
  badge.className = drama.adFree ? 'badge-adfree' : 'badge-embed';
  badge.textContent = drama.adFree ? '無廣告' : '公開嵌入';

  const epBadge = document.createElement('span');
  epBadge.className = 'poster-ep-badge';
  epBadge.textContent = `${drama.episodes?.length || 1} 集`;

  topTags.append(badge, epBadge);

  const bottomFade = document.createElement('div');
  bottomFade.className = 'poster-bottom-fade';
  const modelTag = document.createElement('span');
  modelTag.className = 'poster-model-tag';
  modelTag.textContent = drama.aiModel || 'AI 短劇';
  bottomFade.appendChild(modelTag);

  frame.append(img, topTags, bottomFade);

  const body = document.createElement('div');
  body.className = 'card-body';

  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = drama.title;

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  meta.textContent = `${drama.genre || '精選'} · ${drama.creator || '獨立創作者'}`;

  body.append(title, meta);
  clickable.append(frame, body);
  card.appendChild(clickable);

  if (options.removable) {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-danger-outline btn-sm';
    delBtn.style.margin = '0 12px 12px';
    delBtn.textContent = '移除投稿';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeCustomDrama(drama.id);
      showToast(`已移除《${drama.title}》`);
      renderExploreGrid();
      renderLibrary();
    });
    card.appendChild(delBtn);
  }

  return card;
}

function renderExploreGrid() {
  const all = getAllLocalDramas();
  const q = state.homeQuery.trim().toLowerCase();

  const filtered = all.filter((d) => {
    const matchGenre = state.selectedGenre === '全部' || d.genre === state.selectedGenre;
    const matchModel =
      state.selectedModel === '全部模型' ||
      d.aiModel === state.selectedModel ||
      (d.tags || []).includes(state.selectedModel);
    const matchQuery =
      !q ||
      [d.title, d.creator, d.genre, d.aiModel, d.description, ...(d.tags || [])]
        .join(' ')
        .toLowerCase()
        .includes(q);
    return matchGenre && matchModel && matchQuery;
  });

  const grid = document.getElementById('exploreGrid');
  const count = document.getElementById('exploreCount');
  count.textContent = `共 ${filtered.length} 部`;
  grid.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.style.gridColumn = '1 / -1';
    empty.innerHTML = '<h3>目前篩選條件沒有站內劇集</h3><p>您可以試試「即時搜尋」從公開平台檢索最新 AI 短劇，或自行投稿片源。</p>';
    const goSearchBtn = document.createElement('button');
    goSearchBtn.type = 'button';
    goSearchBtn.className = 'btn-primary btn-sm';
    goSearchBtn.textContent = '前往即時搜尋公開平台';
    goSearchBtn.addEventListener('click', () => {
      state.liveQuery = state.homeQuery || 'AI短劇';
      document.getElementById('liveSearchInput').value = state.liveQuery;
      navigateTo('search');
      executeLiveSearch(state.liveQuery);
    });
    empty.appendChild(goSearchBtn);
    grid.appendChild(empty);
    return;
  }

  filtered.forEach((drama) => grid.appendChild(createPosterCard(drama)));
}

/* ---------------- LIVE SEARCH VIEW ---------------- */
function renderHotKeywords() {
  const row = document.getElementById('hotKeywordsRow');
  row.innerHTML = '';
  HOT_KEYWORDS.forEach((kw) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hot-kw-btn';
    btn.textContent = `# ${kw}`;
    btn.addEventListener('click', () => {
      document.getElementById('liveSearchInput').value = kw;
      executeLiveSearch(kw);
    });
    row.appendChild(btn);
  });
}

function renderPlatformLaunchers(query) {
  const container = document.getElementById('platformLaunchers');
  container.innerHTML = '';
  buildPlatformLaunchers(query).forEach((item) => {
    const a = document.createElement('a');
    a.className = 'platform-card';
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    const name = document.createElement('span');
    name.className = 'platform-name';
    name.textContent = `${item.name} ↗`;
    const sub = document.createElement('span');
    sub.className = 'platform-sub';
    sub.textContent = item.sub;

    a.append(name, sub);
    container.appendChild(a);
  });
}

async function executeLiveSearch(query) {
  const trimmed = (query || '').trim() || 'AI短劇';
  state.liveQuery = trimmed;
  document.getElementById('liveSearchInput').value = trimmed;
  renderPlatformLaunchers(trimmed);

  const loading = document.getElementById('searchLoading');
  loading.classList.remove('hidden');

  const { ytApiKey } = getSettings();
  const { localMatches, onlineMatches } = await runHybridSearch(
    trimmed,
    getAllLocalDramas(),
    ytApiKey
  );

  state.searchLocalMatches = localMatches;
  state.searchOnlineMatches = onlineMatches;
  loading.classList.add('hidden');
  renderSearchResults();
}

function renderSearchResults() {
  const container = document.getElementById('searchResultsContainer');
  const countEl = document.getElementById('searchResultCount');
  container.innerHTML = '';

  let list = [];
  if (state.searchSourceFilter === 'adfree') {
    list = [
      ...state.searchLocalMatches.filter((d) => d.adFree),
      ...state.searchOnlineMatches.filter((d) => d.adFree)
    ];
  } else if (state.searchSourceFilter === 'online') {
    list = [...state.searchOnlineMatches];
  } else {
    list = [...state.searchLocalMatches, ...state.searchOnlineMatches];
  }

  countEl.textContent = `找到 ${list.length} 筆結果`;

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.style.gridColumn = '1 / -1';
    empty.innerHTML =
      '<h3>公開節點暫時無即時結果</h3><p>您可以直接點擊下方「跨平台直達檢索」尋找最新 AI 短劇，再把影片連結貼回上方「無干擾直開」立刻觀看！或在右上角設定填入免費 YouTube API Key。</p>';
    container.appendChild(empty);
    return;
  }

  list.forEach((drama) => {
    registerDrama(drama);
    const card = document.createElement('article');
    card.className = 'search-result-card';

    const img = document.createElement('img');
    img.className = `search-thumb ${drama.isLandscapeThumb ? 'landscape' : ''}`;
    img.src = drama.poster || './assets/posters/cyber-rain.jpg';
    img.alt = drama.title;
    img.loading = 'lazy';

    const body = document.createElement('div');
    body.className = 'search-card-body';

    const top = document.createElement('div');
    const badge = document.createElement('span');
    badge.className = drama.adFree ? 'badge-adfree' : 'badge-embed';
    badge.textContent = drama.sourceLabel || (drama.adFree ? '100% 無廣告直連' : '公開平台嵌入');

    const title = document.createElement('h4');
    title.className = 'search-card-title';
    title.style.marginTop = '6px';
    title.textContent = drama.title;

    const meta = document.createElement('div');
    meta.className = 'search-card-meta';
    meta.textContent = `${drama.creator || '創作者'} · ${drama.aiModel || 'AI'} · ${drama.episodes?.length || 1} 集`;

    top.append(badge, title, meta);

    const actions = document.createElement('div');
    actions.className = 'search-card-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-primary btn-sm';
    playBtn.textContent = '劇院播放';
    playBtn.addEventListener('click', () => player.open(drama));

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'btn-secondary btn-sm';
    favBtn.textContent = isFavorite(drama.id) ? '已收藏' : '加入追劇';
    favBtn.addEventListener('click', () => {
      const saved = toggleFavorite(drama);
      favBtn.textContent = saved ? '已收藏' : '加入追劇';
      showToast(saved ? '已加入「我的追劇」' : '已移出追劇片單');
    });

    actions.append(playBtn, favBtn);
    body.append(top, actions);
    card.append(img, body);
    container.appendChild(card);
  });
}

/* ---------------- LIBRARY VIEW ---------------- */
function renderLibrary() {
  const container = document.getElementById('libraryContent');
  container.innerHTML = '';

  if (state.libraryTab === 'favorites') {
    const favs = getFavorites();
    if (favs.length === 0) {
      container.innerHTML =
        '<div class="empty-state"><h3>還沒有收藏的 AI 短劇</h3><p>點擊任何短劇的「收藏」按鈕，即可離線保存您的追劇清單。</p></div>';
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'poster-grid';
    favs.forEach((drama) => grid.appendChild(createPosterCard(drama)));
    container.appendChild(grid);
    return;
  }

  if (state.libraryTab === 'history') {
    const history = getHistoryList();
    if (history.length === 0) {
      container.innerHTML =
        '<div class="empty-state"><h3>尚無觀看紀錄</h3><p>開始觀看任何 AI 短劇後，系統會自動記住您看到的集數與秒數。</p></div>';
      return;
    }
    const list = document.createElement('div');
    list.className = 'search-results-list';
    history.forEach((entry) => {
      const { drama, epIndex, currentTime } = entry;
      registerDrama(drama);
      const card = document.createElement('article');
      card.className = 'search-result-card';

      const img = document.createElement('img');
      img.className = 'search-thumb';
      img.src = drama.poster || './assets/posters/cyber-rain.jpg';
      img.alt = drama.title;

      const body = document.createElement('div');
      body.className = 'search-card-body';

      const title = document.createElement('h4');
      title.className = 'search-card-title';
      title.textContent = drama.title;

      const mins = Math.floor((currentTime || 0) / 60);
      const secs = (currentTime || 0) % 60;
      const meta = document.createElement('div');
      meta.className = 'search-card-meta';
      meta.textContent = `上次看到：第 ${(epIndex || 0) + 1} 集 ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-primary btn-sm';
      btn.style.alignSelf = 'flex-start';
      btn.textContent = '繼續觀看';
      btn.addEventListener('click', () => player.open(drama, epIndex));

      body.append(title, meta, btn);
      card.append(img, body);
      list.appendChild(card);
    });
    container.appendChild(list);
    return;
  }

  // Custom submitted dramas
  const custom = getCustomDramas();
  if (custom.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><h3>您尚未新增自訂片源</h3><p>點擊下方「投稿」即可加入無廣告直連 MP4/HLS 或 YouTube AI 短劇。</p></div>';
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'poster-grid';
  custom.forEach((drama) => grid.appendChild(createPosterCard(drama, { removable: true })));
  container.appendChild(grid);
}

/* ---------------- SUBMIT / ADD DRAMA FORM ---------------- */
function addEpisodeRow(epTitle = '', epUrl = '') {
  const list = document.getElementById('episodeFieldsList');
  const idx = list.children.length + 1;
  const row = document.createElement('div');
  row.className = 'ep-field-row';

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'field-input ep-title-input';
  titleInput.placeholder = `第 ${idx} 集名稱`;
  titleInput.value = epTitle || `第 ${idx} 集`;
  titleInput.required = true;

  const urlInput = document.createElement('input');
  urlInput.type = 'url';
  urlInput.className = 'field-input ep-url-input';
  urlInput.placeholder = '貼上 .mp4 / .m3u8 或 YouTube 連結 *';
  urlInput.value = epUrl;
  urlInput.required = true;

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn-danger-outline btn-sm';
  delBtn.textContent = '刪除';
  delBtn.addEventListener('click', () => {
    if (list.children.length <= 1) {
      showToast('至少需要保留一集片源');
      return;
    }
    row.remove();
  });

  row.append(titleInput, urlInput, delBtn);
  list.appendChild(row);
}

function initSubmitForm() {
  addEpisodeRow('第 1 集 · 開篇', '');
  document.getElementById('addEpisodeFieldBtn').addEventListener('click', () => addEpisodeRow());

  document.getElementById('submitDramaForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('subTitle').value.trim();
    const creator = document.getElementById('subCreator').value.trim() || '社群收錄';
    const genre = document.getElementById('subGenre').value;
    const aiModel = document.getElementById('subModel').value;
    let poster = document.getElementById('subPoster').value.trim();
    const description = document.getElementById('subDesc').value.trim() || '由使用者自訂收錄的 AI 短劇片源。';

    const rows = Array.from(document.querySelectorAll('#episodeFieldsList .ep-field-row'));
    const episodes = [];
    let allAdFree = true;

    for (let i = 0; i < rows.length; i += 1) {
      const epTitle = rows[i].querySelector('.ep-title-input').value.trim() || `第 ${i + 1} 集`;
      const rawUrl = rows[i].querySelector('.ep-url-input').value.trim();
      const parsed = parseVideoUrl(rawUrl);
      if (!parsed) {
        showToast(`第 ${i + 1} 集的影片網址格式不正確`);
        return;
      }
      if (!parsed.adFree) allAdFree = false;
      if (!poster && parsed.poster) poster = parsed.poster;

      episodes.push({
        ep: i + 1,
        title: epTitle,
        duration: parsed.type === 'youtube' ? 'YT' : '直連',
        type: parsed.type,
        src: parsed.src
      });
    }

    const newDrama = {
      id: `custom-${Date.now()}`,
      title,
      creator,
      genre,
      aiModel,
      tags: [genre, aiModel, '自訂收錄'],
      year: String(new Date().getFullYear()),
      adFree: allAdFree,
      poster: poster || './assets/posters/cyber-rain.jpg',
      description,
      episodes
    };

    addCustomDrama(newDrama);
    renderExploreGrid();
    renderLibrary();
    showToast(`已成功收錄《${title}》！`);

    // Reset form & open theater right away
    e.target.reset();
    document.getElementById('episodeFieldsList').innerHTML = '';
    addEpisodeRow('第 1 集 · 開篇', '');
    player.open(newDrama, 0);
  });
}

/* ---------------- PWA & SETTINGS ---------------- */
function initPwaAndNetwork() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('SW register failed:', err);
      });
    });
  }

  const offlineBadge = document.getElementById('offlineBadge');
  const syncOnline = () => offlineBadge.classList.toggle('hidden', navigator.onLine);
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  const installBtn = document.getElementById('installPwaBtn');
  const modalInstallBtn = document.getElementById('modalInstallBtn');

  const triggerInstall = async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const result = await state.deferredInstallPrompt.userChoice;
    if (result.outcome === 'accepted') {
      showToast('正在將「微影 ReelAI」安裝到主畫面！');
    }
    state.deferredInstallPrompt = null;
    installBtn.classList.add('hidden');
    modalInstallBtn.classList.add('hidden');
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    installBtn.classList.remove('hidden');
    modalInstallBtn.classList.remove('hidden');
  });

  installBtn.addEventListener('click', triggerInstall);
  modalInstallBtn.addEventListener('click', triggerInstall);
}

function initSettingsAndBackup() {
  const modal = document.getElementById('settingsModal');
  const ytInput = document.getElementById('ytApiKeyInput');

  document.getElementById('openSettingsBtn').addEventListener('click', () => {
    ytInput.value = getSettings().ytApiKey || '';
    modal.classList.remove('hidden');
  });

  document.getElementById('closeSettingsBtn').addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });

  document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    updateSettings({ ytApiKey: ytInput.value.trim() });
    showToast('設定已儲存至本機瀏覽器');
    modal.classList.add('hidden');
  });

  document.getElementById('clearHistoryBtn').addEventListener('click', () => {
    clearHistory();
    renderContinueWatching();
    renderLibrary();
    showToast('已清除本機觀看紀錄');
  });

  // Export & Import JSON Backup
  document.getElementById('exportBackupBtn').addEventListener('click', () => {
    const blob = new Blob([exportAllData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reelai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出追劇片單備份檔');
  });

  document.getElementById('importBackupInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importAllData(text);
      renderHero();
      renderContinueWatching();
      renderExploreGrid();
      renderLibrary();
      showToast('已成功匯入追劇片單與片源！');
    } catch {
      showToast('匯入失敗：請確認為正確的 JSON 備份檔');
    }
    e.target.value = '';
  });
}

/* ---------------- BOOTSTRAP ---------------- */
function bindGlobalEvents() {
  // Bottom nav & internal nav buttons
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.nav));
  });

  document.getElementById('brandHomeBtn').addEventListener('click', (e) => {
    e.preventDefault();
    navigateTo('explore');
  });

  // Home Search -> switches to Live Search or filters home
  document.getElementById('homeSearchInput').addEventListener('input', (e) => {
    state.homeQuery = e.target.value;
    renderExploreGrid();
  });

  document.getElementById('homeSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('homeSearchInput').value.trim();
    if (q) {
      navigateTo('search');
      executeLiveSearch(q);
    }
  });

  // Live Search Form
  document.getElementById('liveSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    executeLiveSearch(document.getElementById('liveSearchInput').value);
  });

  // Search Source Tabs
  document.querySelectorAll('[data-source-filter]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.searchSourceFilter = tab.dataset.sourceFilter;
      document.querySelectorAll('[data-source-filter]').forEach((t) => {
        t.classList.toggle('active', t === tab);
        t.setAttribute('aria-selected', String(t === tab));
      });
      renderSearchResults();
    });
  });

  // Instant Quick-Play URL Bar
  document.getElementById('quickPlayForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const rawUrl = document.getElementById('quickPlayInput').value.trim();
    const parsed = parseVideoUrl(rawUrl);
    if (!parsed) {
      showToast('請貼上有效的 .mp4 / .m3u8 或 YouTube 網址');
      return;
    }
    const instantDrama = {
      id: `instant-${Date.now()}`,
      title: parsed.type === 'youtube' ? 'YouTube 即時劇院播放' : '無廣告直連影片播放',
      creator: parsed.adFree ? '直連串流' : 'YouTube',
      genre: '即時播放',
      aiModel: parsed.adFree ? '直連無廣告' : 'YouTube',
      adFree: parsed.adFree,
      poster: parsed.poster || './assets/posters/cyber-rain.jpg',
      description: `來源網址：${rawUrl}`,
      episodes: [
        {
          ep: 1,
          title: '立即播放',
          duration: parsed.adFree ? '直連' : 'YT',
          type: parsed.type,
          src: parsed.src
        }
      ]
    };
    player.open(instantDrama, 0);
  });

  // Library Tabs
  document.querySelectorAll('[data-lib-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.libraryTab = tab.dataset.libTab;
      document.querySelectorAll('[data-lib-tab]').forEach((t) => {
        t.classList.toggle('active', t === tab);
      });
      renderLibrary();
    });
  });
}

function init() {
  renderHero();
  renderContinueWatching();
  renderFilterChips();
  renderExploreGrid();
  renderHotKeywords();
  renderPlatformLaunchers(state.liveQuery);
  bindGlobalEvents();
  initSubmitForm();
  initPwaAndNetwork();
  initSettingsAndBackup();

  // Support PWA shortcut hash routes (#search, #library, #submit)
  const hash = window.location.hash.replace('#', '');
  if (['explore', 'search', 'library', 'submit'].includes(hash)) {
    navigateTo(hash);
  }
}

init();
