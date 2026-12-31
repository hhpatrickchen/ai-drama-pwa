import { AI_MODELS, BUILTIN_DRAMAS, GENRES, HOT_KEYWORDS } from './catalog.js';
import {
  addCustomDrama,
  cacheDramaSnapshot,
  clearHistory,
  exportAllData,
  getCachedDrama,
  getCustomDramas,
  getDramaProgress,
  getFavorites,
  getHistoryList,
  getSettings,
  importAllData,
  isFavorite,
  removeCustomDrama,
  saveWatchProgress,
  toggleFavorite,
  updateSettings
} from './storage.js';
import {
  buildPlatformLaunchers,
  expandArchiveItem,
  expandDailymotionSeries,
  parseBatchEpisodes,
  parseVideoUrl,
  runHybridSearch
} from './search-engine.js';
import {
  TheaterPlayer,
  attachNativeVideoSource,
  resolvePlayableEpisode
} from './player.js';

const EP_RANGE_SIZE = 24;
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

const state = {
  activeView: 'explore',
  previousView: 'explore',
  selectedGenre: '全部',
  selectedModel: '全部模型',
  homeQuery: '',
  liveQuery: 'AI短剧',
  searchSourceFilter: 'all',
  searchResults: {
    localMatches: [],
    dailymotionMatches: [],
    peertubeMatches: [],
    archiveMatches: [],
    youtubeMatches: [],
    allMatches: []
  },
  libraryTab: 'favorites',
  submitMode: 'batch',
  deferredInstallPrompt: null,
  // Dedicated Play Page (#/play/<dramaId>/<epNum>) state
  play: {
    drama: null,
    lineIndex: 0,
    epIndex: 0,
    epReversed: false,
    rangePage: 0,
    hlsRef: { current: null },
    autoNextTimer: null,
    lastSavedSec: 0
  }
};

const dramaRegistry = new Map();
let toastTimer = null;

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 2800);
}

function getAllLocalDramas() {
  const merged = [...getCustomDramas(), ...BUILTIN_DRAMAS];
  merged.forEach((d) => dramaRegistry.set(d.id, d));
  return merged;
}

function registerDrama(drama) {
  if (drama && drama.id) dramaRegistry.set(drama.id, drama);
}

function getDramaLines(drama) {
  if (!drama) return [];
  if (Array.isArray(drama.lines) && drama.lines.length > 0) return drama.lines;
  return [
    {
      id: 'default',
      name: drama.adFree ? '無廣告直連主線路' : '預設播放線路',
      adFree: Boolean(drama.adFree),
      episodes: drama.episodes || []
    }
  ];
}

function getActivePlayEpisodes() {
  const lines = getDramaLines(state.play.drama);
  const line = lines[state.play.lineIndex] || lines[0];
  return line?.episodes || [];
}

const theaterPlayer = new TheaterPlayer({
  onNotify: showToast,
  onStateChanged: (closedEpIndex) => {
    renderContinueWatching();
    renderLibrary();
    // Sync play page if user switched episodes inside fullscreen vertical theater
    if (state.activeView === 'play' && state.play.drama && typeof closedEpIndex === 'number') {
      playPageLoadEpisode(closedEpIndex, false);
    }
  }
});

/* ---------------- NAVIGATION & HASH ROUTER ---------------- */
function stopPagePlayerMedia() {
  clearPageAutoNext();
  if (state.play.hlsRef.current) {
    state.play.hlsRef.current.destroy();
    state.play.hlsRef.current = null;
  }
  const vid = document.getElementById('pageVideoPlayer');
  if (vid) {
    vid.pause();
    vid.removeAttribute('src');
    vid.load();
  }
  const embed = document.getElementById('pageEmbedContainer');
  if (embed) embed.innerHTML = '';
}

function navigateTo(viewName, { updateHash = true } = {}) {
  if (state.activeView === 'play' && viewName !== 'play') {
    stopPagePlayerMedia();
  }
  if (viewName !== 'play') {
    state.previousView = viewName;
  }
  state.activeView = viewName;

  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === viewName);
  });

  if (updateHash && viewName !== 'play') {
    const nextHash = `#${viewName}`;
    if (window.location.hash !== nextHash) {
      history.replaceState(null, '', nextHash);
    }
  }

  if (viewName === 'library') {
    renderLibrary();
  } else if (viewName === 'search') {
    renderPlatformLaunchers(state.liveQuery);
    if (state.searchResults.allMatches.length === 0) {
      executeLiveSearch(state.liveQuery);
    }
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------------- FULL DRAMA PLAY PAGE (#/play/<id>/<ep>) ---------------- */
async function openDramaPlayPage(drama, startEpIndex = null, lineIndex = null) {
  if (!drama) return;
  registerDrama(drama);
  cacheDramaSnapshot(drama);

  const saved = getDramaProgress(drama.id);
  const lines = getDramaLines(drama);
  const resolvedLine =
    typeof lineIndex === 'number'
      ? Math.max(0, Math.min(lineIndex, lines.length - 1))
      : saved && typeof saved.lineIndex === 'number' && saved.lineIndex < lines.length
        ? saved.lineIndex
        : 0;

  state.play.drama = drama;
  state.play.lineIndex = resolvedLine;
  state.play.epReversed = false;

  const episodes = getActivePlayEpisodes();
  const resolvedEp =
    typeof startEpIndex === 'number'
      ? Math.max(0, Math.min(startEpIndex, Math.max(0, episodes.length - 1)))
      : saved && saved.epIndex < episodes.length
        ? saved.epIndex
        : 0;
  state.play.epIndex = resolvedEp;
  state.play.rangePage = Math.floor(resolvedEp / EP_RANGE_SIZE);

  navigateTo('play', { updateHash: false });
  renderPlayPageChrome();
  renderPlayLinesTabs();
  renderPlayEpisodeGrid();
  playPageLoadEpisode(resolvedEp, startEpIndex === null);

  // Auto-expand multi-episode series for Dailymotion or multi-file Archive items!
  const needsDmExpand = drama.dmMeta && !drama.dmMeta.expanded;
  const needsArchiveExpand = drama.archiveMeta && !drama.archiveMeta.expanded;
  if (needsDmExpand || needsArchiveExpand) {
    const expandLoader = document.getElementById('playExpandLoading');
    expandLoader.classList.remove('hidden');
    const prevVideoId = getActivePlayEpisodes()[state.play.epIndex]?.videoId;

    if (needsDmExpand) {
      await expandDailymotionSeries(drama);
    } else if (needsArchiveExpand) {
      await expandArchiveItem(drama);
    }

    expandLoader.classList.add('hidden');
    if (state.play.drama?.id !== drama.id) return;

    cacheDramaSnapshot(drama);
    const updatedEps = getActivePlayEpisodes();
    if (prevVideoId) {
      const matchIdx = updatedEps.findIndex((e) => e.videoId === prevVideoId);
      if (matchIdx >= 0) {
        state.play.epIndex = matchIdx;
        state.play.rangePage = Math.floor(matchIdx / EP_RANGE_SIZE);
      }
    }
    renderPlayPageChrome();
    renderPlayLinesTabs();
    renderPlayEpisodeGrid();
    updatePlayHash();
    if (updatedEps.length > 1) {
      showToast(`已展開完整分集：共 ${updatedEps.length} 集可自由選擇！`);
    }
  }
}

function updatePlayHash() {
  if (!state.play.drama) return;
  const epNum = state.play.epIndex + 1;
  const target = `#/play/${encodeURIComponent(state.play.drama.id)}/${epNum}`;
  if (window.location.hash !== target) {
    history.replaceState(null, '', target);
  }
}

function renderPlayPageChrome() {
  const drama = state.play.drama;
  if (!drama) return;
  const episodes = getActivePlayEpisodes();
  const ep = episodes[state.play.epIndex] || episodes[0];

  document.getElementById('playCrumbGenre').textContent = drama.genre || 'AI 短劇';
  document.getElementById('playCrumbTitle').textContent = drama.title;
  document.getElementById('playCrumbEp').textContent = ep?.shortLabel || `第 ${state.play.epIndex + 1} 集`;

  document.getElementById('playMainTitle').textContent = drama.title;
  document.getElementById('playEpisodeSubtitle').textContent = ep
    ? `現正播放：${ep.title}（第 ${state.play.epIndex + 1} / ${episodes.length} 集）`
    : '';

  document.getElementById('playModelBadge').textContent = drama.aiModel || 'AI 短劇';
  document.getElementById('playStatusText').textContent = drama.statusText || `共 ${episodes.length} 集`;

  // Detail card
  document.getElementById('playDetailPoster').src = drama.poster || './assets/posters/cyber-rain.jpg';
  document.getElementById('playDetailPoster').alt = drama.title;
  document.getElementById('playDetailMeta').textContent =
    `${drama.year || '2026'} · ${drama.genre || '精選'} · ${drama.creator || '獨立創作者'} · ${drama.sourceLabel || '站內片庫'}`;
  document.getElementById('playDetailDesc').textContent = drama.description || '暫無簡介';

  const tagsEl = document.getElementById('playDetailTags');
  tagsEl.innerHTML = '';
  (drama.tags || [drama.genre, drama.aiModel].filter(Boolean)).forEach((t) => {
    const span = document.createElement('span');
    span.className = 'detail-tag';
    span.textContent = `# ${t}`;
    tagsEl.appendChild(span);
  });

  // Fav button
  const favBtn = document.getElementById('pageFavBtn');
  const saved = isFavorite(drama.id);
  favBtn.textContent = saved ? '♥ 已收藏追劇' : '♡ 收藏追劇';
  favBtn.classList.toggle('is-favorited', saved);

  // Sync speed & auto-next toolbar labels
  const settings = getSettings();
  const rate = SPEED_OPTIONS.includes(settings.playbackRate) ? settings.playbackRate : 1;
  document.getElementById('pageSpeedBtn').textContent = `倍速 ${rate}x`;
  document.getElementById('pageAutoNextBtn').textContent =
    settings.autoNext !== false ? '自動連播：開' : '自動連播：關';

  // Related recommendations
  const relatedGrid = document.getElementById('playRelatedGrid');
  relatedGrid.innerHTML = '';
  getAllLocalDramas()
    .filter((d) => d.id !== drama.id)
    .slice(0, 4)
    .forEach((d) => relatedGrid.appendChild(createPosterCard(d)));
}

function renderPlayLinesTabs() {
  const container = document.getElementById('playLinesTabs');
  container.innerHTML = '';
  const lines = getDramaLines(state.play.drama);

  lines.forEach((line, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `line-tab ${idx === state.play.lineIndex ? 'active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(idx === state.play.lineIndex));
    btn.textContent = line.name;
    btn.addEventListener('click', () => {
      if (idx === state.play.lineIndex) return;
      state.play.lineIndex = idx;
      const eps = getActivePlayEpisodes();
      const clampedEp = Math.min(state.play.epIndex, Math.max(0, eps.length - 1));
      renderPlayLinesTabs();
      renderPlayEpisodeGrid();
      playPageLoadEpisode(clampedEp, false);
      showToast(`已切換至：${line.name}`);
    });
    container.appendChild(btn);
  });
}

function renderPlayEpisodeGrid() {
  const episodes = getActivePlayEpisodes();
  const total = episodes.length;
  const countEl = document.getElementById('playEpCountText');
  countEl.textContent = `共 ${total} 集 · 目前第 ${state.play.epIndex + 1} 集`;

  const orderBtn = document.getElementById('toggleEpOrderBtn');
  orderBtn.textContent = state.play.epReversed ? '倒序 ↓↑' : '正序 ↑↓';

  // Range pagination tabs (every 24 episodes)
  const rangeTabsEl = document.getElementById('playEpRangeTabs');
  const totalPages = Math.ceil(total / EP_RANGE_SIZE);
  rangeTabsEl.innerHTML = '';

  if (totalPages > 1) {
    rangeTabsEl.classList.remove('hidden');
    for (let p = 0; p < totalPages; p += 1) {
      const startNum = p * EP_RANGE_SIZE + 1;
      const endNum = Math.min(total, (p + 1) * EP_RANGE_SIZE);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ep-range-btn ${p === state.play.rangePage ? 'active' : ''}`;
      btn.textContent = `${startNum}-${endNum}`;
      btn.addEventListener('click', () => {
        state.play.rangePage = p;
        renderPlayEpisodeGrid();
      });
      rangeTabsEl.appendChild(btn);
    }
  } else {
    rangeTabsEl.classList.add('hidden');
    state.play.rangePage = 0;
  }

  // Compute slice indices
  let indices = episodes.map((_, i) => i);
  if (state.play.epReversed) {
    indices.reverse();
  }
  const pageStart = state.play.rangePage * EP_RANGE_SIZE;
  const visibleIndices =
    totalPages > 1 ? indices.slice(pageStart, pageStart + EP_RANGE_SIZE) : indices;

  const progress = getDramaProgress(state.play.drama?.id);
  const watchedSet = new Set(progress?.watchedEps || []);

  const gridEl = document.getElementById('playEpGrid');
  gridEl.innerHTML = '';

  visibleIndices.forEach((epIdx) => {
    const ep = episodes[epIdx];
    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = epIdx === state.play.epIndex;
    const isWatched = watchedSet.has(epIdx);
    btn.className = `ep-cell ${isActive ? 'active' : ''} ${isWatched ? 'watched' : ''}`;
    btn.title = ep.title;
    btn.textContent = ep.shortLabel || `第 ${epIdx + 1} 集`;

    btn.addEventListener('click', () => {
      playPageLoadEpisode(epIdx, false);
    });
    gridEl.appendChild(btn);
  });
}

function clearPageAutoNext() {
  if (state.play.autoNextTimer) {
    clearInterval(state.play.autoNextTimer);
    state.play.autoNextTimer = null;
  }
  document.getElementById('pageAutoNextBanner')?.classList.add('hidden');
}

async function playPageLoadEpisode(epIndex, allowResume = false) {
  const drama = state.play.drama;
  const episodes = getActivePlayEpisodes();
  if (!drama || !episodes.length) return;
  if (epIndex < 0) {
    showToast('已經是第 1 集了');
    return;
  }
  if (epIndex >= episodes.length) {
    showToast('已是最後一集');
    return;
  }

  stopPagePlayerMedia();
  state.play.epIndex = epIndex;
  state.play.lastSavedSec = 0;

  // Keep range page synced with current episode when not reversed
  if (!state.play.epReversed) {
    state.play.rangePage = Math.floor(epIndex / EP_RANGE_SIZE);
  }

  updatePlayHash();
  renderPlayPageChrome();
  renderPlayEpisodeGrid();

  const ep = episodes[epIndex];
  const vid = document.getElementById('pageVideoPlayer');
  const embedWrap = document.getElementById('pageEmbedContainer');
  const loadingOverlay = document.getElementById('pageStreamLoading');
  const loadingText = document.getElementById('pageStreamLoadingText');
  const sourceBadge = document.getElementById('playSourceBadge');

  const needsResolve = ep.type === 'peertube' || ep.type === 'archive';
  if (needsResolve) {
    loadingText.textContent =
      ep.type === 'peertube'
        ? '正在解析 PeerTube 100% 無廣告直連 HLS/MP4...'
        : '正在解析 Archive 100% 無廣告直連 MP4...';
    loadingOverlay.classList.remove('hidden');
  }

  let resolved;
  try {
    resolved = await resolvePlayableEpisode(ep);
  } catch (err) {
    loadingOverlay.classList.add('hidden');
    showToast(err.message || '此集串流暫時無法載入，請切換線路或下一集');
    return;
  }
  loadingOverlay.classList.add('hidden');

  if (state.activeView !== 'play' || state.play.drama?.id !== drama.id || state.play.epIndex !== epIndex) {
    return;
  }

  sourceBadge.textContent = resolved.adFree ? '100% 無廣告直連' : '公開平台分集嵌入';
  sourceBadge.className = resolved.adFree ? 'badge-adfree' : 'badge-embed';

  const saved = getDramaProgress(drama.id);
  const resumeTime =
    allowResume && saved && saved.epIndex === epIndex && saved.currentTime > 3 ? saved.currentTime : 0;
  const settings = getSettings();

  if (resolved.mode === 'iframe') {
    vid.classList.add('hidden');
    embedWrap.classList.remove('hidden');
    embedWrap.innerHTML = '';

    const iframe = document.createElement('iframe');
    iframe.src = resolved.src;
    iframe.title = ep.title;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    embedWrap.appendChild(iframe);

    saveWatchProgress(drama, epIndex, 0, 0, state.play.lineIndex);
    renderContinueWatching();
    return;
  }

  embedWrap.classList.add('hidden');
  vid.classList.remove('hidden');

  attachNativeVideoSource(vid, state.play.hlsRef, resolved.mode, resolved.src, {
    resumeTime,
    playbackRate: settings.playbackRate || 1,
    autoPlay: true
  });

  saveWatchProgress(drama, epIndex, resumeTime, 0, state.play.lineIndex);
  renderContinueWatching();
}

function initPlayPageControls() {
  const vid = document.getElementById('pageVideoPlayer');

  vid.addEventListener('timeupdate', () => {
    if (!state.play.drama || state.activeView !== 'play') return;
    const cur = vid.currentTime;
    const dur = vid.duration;
    if (Math.abs(cur - state.play.lastSavedSec) >= 3) {
      state.play.lastSavedSec = cur;
      saveWatchProgress(state.play.drama, state.play.epIndex, cur, dur, state.play.lineIndex);
    }
  });

  vid.addEventListener('ended', () => {
    if (!state.play.drama) return;
    saveWatchProgress(state.play.drama, state.play.epIndex, vid.currentTime, vid.duration, state.play.lineIndex);
    const episodes = getActivePlayEpisodes();
    const hasNext = state.play.epIndex + 1 < episodes.length;
    if (!hasNext) {
      showToast('全劇已播放完畢！');
      return;
    }
    if (getSettings().autoNext === false) return;

    let seconds = 3;
    const banner = document.getElementById('pageAutoNextBanner');
    const txt = document.getElementById('pageAutoNextText');
    txt.textContent = `${seconds} 秒後自動連播第 ${state.play.epIndex + 2} 集`;
    banner.classList.remove('hidden');

    state.play.autoNextTimer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        clearPageAutoNext();
        playPageLoadEpisode(state.play.epIndex + 1, false);
      } else {
        txt.textContent = `${seconds} 秒後自動連播第 ${state.play.epIndex + 2} 集`;
      }
    }, 1000);
  });

  document.getElementById('pageCancelAutoNextBtn').addEventListener('click', clearPageAutoNext);
  document.getElementById('pagePlayNextNowBtn').addEventListener('click', () => {
    clearPageAutoNext();
    playPageLoadEpisode(state.play.epIndex + 1, false);
  });

  document.getElementById('playBackBtn').addEventListener('click', () => {
    navigateTo(state.previousView || 'explore');
  });

  document.getElementById('pagePrevEpBtn').addEventListener('click', () => {
    playPageLoadEpisode(state.play.epIndex - 1, false);
  });

  document.getElementById('pageNextEpBtn').addEventListener('click', () => {
    playPageLoadEpisode(state.play.epIndex + 1, false);
  });

  document.getElementById('pageSpeedBtn').addEventListener('click', () => {
    const cur = getSettings().playbackRate || 1;
    const idx = SPEED_OPTIONS.indexOf(cur);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    updateSettings({ playbackRate: next });
    vid.playbackRate = next;
    document.getElementById('pageSpeedBtn').textContent = `倍速 ${next}x`;
    showToast(`播放速度已設為 ${next}x`);
  });

  document.getElementById('pageAutoNextBtn').addEventListener('click', () => {
    const next = getSettings().autoNext === false;
    updateSettings({ autoNext: next });
    document.getElementById('pageAutoNextBtn').textContent = next ? '自動連播：開' : '自動連播：關';
    showToast(next ? '已開啟自動連播下一集' : '已關閉自動連播');
  });

  document.getElementById('openVerticalTheaterBtn').addEventListener('click', () => {
    if (!state.play.drama) return;
    stopPagePlayerMedia();
    theaterPlayer.open(state.play.drama, state.play.epIndex, state.play.lineIndex);
  });

  document.getElementById('pageFavBtn').addEventListener('click', () => {
    if (!state.play.drama) return;
    const saved = toggleFavorite(state.play.drama);
    renderPlayPageChrome();
    showToast(saved ? '已加入「我的追劇」' : '已移出追劇片單');
  });

  document.getElementById('toggleEpOrderBtn').addEventListener('click', () => {
    state.play.epReversed = !state.play.epReversed;
    state.play.rangePage = 0;
    renderPlayEpisodeGrid();
  });

  document.getElementById('copyEpisodeLinkBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('已複製本集專屬播放網址！');
    } catch {
      showToast(`目前本集連結：${window.location.hash}`);
    }
  });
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
  adBadge.textContent = '100% 無廣告 · 雙線路直連';
  const modelBadge = document.createElement('span');
  modelBadge.className = 'badge-gold';
  modelBadge.textContent = `${featured.statusText || `全 ${featured.episodes.length} 集`} · ${featured.aiModel}`;
  kicker.append(adBadge, modelBadge);

  const h1 = document.createElement('h1');
  h1.className = 'hero-title';
  h1.textContent = featured.title;

  const meta = document.createElement('div');
  meta.className = 'hero-meta';
  meta.textContent = `${featured.genre} · 全 ${featured.episodes.length} 集可選 · ${featured.creator}`;

  const desc = document.createElement('p');
  desc.className = 'hero-desc';
  desc.textContent = featured.description;

  const ctaRow = document.createElement('div');
  ctaRow.className = 'hero-cta-row';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'btn-primary';
  playBtn.textContent = '進入分集播放頁';
  playBtn.addEventListener('click', () => openDramaPlayPage(featured));

  const verticalBtn = document.createElement('button');
  verticalBtn.type = 'button';
  verticalBtn.className = 'btn-secondary';
  verticalBtn.textContent = '直式滑動劇院';
  verticalBtn.addEventListener('click', () => theaterPlayer.open(featured));

  ctaRow.append(playBtn, verticalBtn);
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
    btn.addEventListener('click', () => openDramaPlayPage(drama, epIndex));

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
  clickable.addEventListener('click', () => openDramaPlayPage(drama));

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
  badge.textContent = drama.adFree ? '無廣告' : drama.sourceLabel || '公開分集';

  const epBadge = document.createElement('span');
  epBadge.className = 'poster-ep-badge';
  epBadge.textContent = `全 ${drama.episodes?.length || 1} 集`;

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
    delBtn.textContent = '移除片源';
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
    empty.innerHTML =
      '<h3>站內篩選無符合劇集</h3><p>立即使用「多源搜尋」同步檢索 Dailymotion 分集庫、PeerTube 無廣告與 Archive 開源片庫。</p>';
    const goSearchBtn = document.createElement('button');
    goSearchBtn.type = 'button';
    goSearchBtn.className = 'btn-primary btn-sm';
    goSearchBtn.textContent = '前往多源即時搜尋';
    goSearchBtn.addEventListener('click', () => {
      state.liveQuery = state.homeQuery || 'AI短剧';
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

/* ---------------- MULTI-SOURCE LIVE SEARCH VIEW ---------------- */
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
  const trimmed = (query || '').trim() || 'AI短剧';
  state.liveQuery = trimmed;
  document.getElementById('liveSearchInput').value = trimmed;
  renderPlatformLaunchers(trimmed);

  const loading = document.getElementById('searchLoading');
  loading.classList.remove('hidden');

  const { ytApiKey } = getSettings();
  state.searchResults = await runHybridSearch(trimmed, getAllLocalDramas(), ytApiKey);
  loading.classList.add('hidden');
  renderSearchResults();
}

function renderSearchResults() {
  const container = document.getElementById('searchResultsContainer');
  const countEl = document.getElementById('searchResultCount');
  container.innerHTML = '';

  const r = state.searchResults;
  let list = [];
  if (state.searchSourceFilter === 'adfree') {
    list = r.allMatches.filter((d) => d.adFree);
  } else if (state.searchSourceFilter === 'dailymotion') {
    list = r.dailymotionMatches;
  } else if (state.searchSourceFilter === 'peertube') {
    list = r.peertubeMatches;
  } else if (state.searchSourceFilter === 'archive') {
    list = r.archiveMatches;
  } else if (state.searchSourceFilter === 'youtube') {
    list = r.youtubeMatches;
  } else {
    list = r.allMatches;
  }

  countEl.textContent = `找到 ${list.length} 筆（DM ${r.dailymotionMatches.length} · PeerTube ${r.peertubeMatches.length} · Archive ${r.archiveMatches.length} · YT ${r.youtubeMatches.length}）`;

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.style.gridColumn = '1 / -1';
    empty.innerHTML =
      '<h3>此來源目前沒有對應結果</h3><p>建議切換「全部來源」，或改用簡體／英文關鍵字（如 <code>AI短剧</code>、<code>AI short film</code>）以獲得更多非 YouTube 片源！</p>';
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
    const badgeRow = document.createElement('div');
    badgeRow.style.display = 'flex';
    badgeRow.style.gap = '6px';
    badgeRow.style.flexWrap = 'wrap';

    const badge = document.createElement('span');
    badge.className = drama.adFree ? 'badge-adfree' : 'badge-gold';
    badge.textContent = drama.sourceLabel || (drama.adFree ? '100% 無廣告直連' : '公開分集');
    badgeRow.appendChild(badge);

    if (drama.statusText) {
      const st = document.createElement('span');
      st.className = 'badge-embed';
      st.textContent = drama.statusText;
      badgeRow.appendChild(st);
    }

    const title = document.createElement('h4');
    title.className = 'search-card-title';
    title.style.marginTop = '6px';
    title.textContent = drama.title;

    const meta = document.createElement('div');
    meta.className = 'search-card-meta';
    meta.textContent = `${drama.creator || '創作者'} · ${drama.aiModel || 'AI'}`;

    top.append(badgeRow, title, meta);

    const actions = document.createElement('div');
    actions.className = 'search-card-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-primary btn-sm';
    playBtn.textContent = drama.sourceType === 'dailymotion' ? '展開分集觀看' : '進入分集播放';
    playBtn.addEventListener('click', () => openDramaPlayPage(drama));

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
        '<div class="empty-state"><h3>還沒有收藏的 AI 短劇</h3><p>在任何劇集播放頁點擊「收藏追劇」，即可離線保存您的片單。</p></div>';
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
        '<div class="empty-state"><h3>尚無觀看紀錄</h3><p>開始觀看任何劇集後，系統會自動記住每集觀看紀錄與續播秒數。</p></div>';
      return;
    }
    const list = document.createElement('div');
    list.className = 'search-results-list';
    history.forEach((entry) => {
      const { drama, epIndex, currentTime, watchedEps } = entry;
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
      meta.textContent = `上次看到：第 ${(epIndex || 0) + 1} 集 ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} · 已看 ${watchedEps?.length || 1} 集`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-primary btn-sm';
      btn.style.alignSelf = 'flex-start';
      btn.textContent = '繼續分集觀看';
      btn.addEventListener('click', () => openDramaPlayPage(drama, epIndex));

      body.append(title, meta, btn);
      card.append(img, body);
      list.appendChild(card);
    });
    container.appendChild(list);
    return;
  }

  const custom = getCustomDramas();
  if (custom.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><h3>您尚未匯入自訂片庫</h3><p>點擊下方「匯入」即可一次貼入數十集 .m3u8 / .mp4 或 Dailymotion 分集連結。</p></div>';
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'poster-grid';
  custom.forEach((drama) => grid.appendChild(createPosterCard(drama, { removable: true })));
  container.appendChild(grid);
}

/* ---------------- SUBMIT & BATCH IMPORTER ---------------- */
function addEpisodeRow(epTitle = '', epUrl = '') {
  const list = document.getElementById('episodeFieldsList');
  const idx = list.children.length + 1;
  const row = document.createElement('div');
  row.className = 'ep-field-row';

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'field-input ep-title-input';
  titleInput.placeholder = `第 ${idx} 集`;
  titleInput.value = epTitle || `第 ${idx} 集`;

  const urlInput = document.createElement('input');
  urlInput.type = 'url';
  urlInput.className = 'field-input ep-url-input';
  urlInput.placeholder = '貼上 .m3u8 / .mp4 / Dailymotion / YouTube 連結';
  urlInput.value = epUrl;

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn-danger-outline btn-sm';
  delBtn.textContent = '刪除';
  delBtn.addEventListener('click', () => {
    if (list.children.length <= 1) {
      showToast('至少需要保留一集');
      return;
    }
    row.remove();
  });

  row.append(titleInput, urlInput, delBtn);
  list.appendChild(row);
}

function initSubmitForm() {
  addEpisodeRow('第 1 集', '');
  document.getElementById('addEpisodeFieldBtn').addEventListener('click', () => addEpisodeRow());

  const batchTextarea = document.getElementById('batchEpisodesTextarea');
  const batchPreview = document.getElementById('batchPreviewCount');
  const updateBatchPreview = () => {
    const { episodes, allAdFree } = parseBatchEpisodes(batchTextarea.value);
    if (episodes.length === 0) {
      batchPreview.textContent = '尚未偵測到有效網址（格式範例：第1集$https://.../1.m3u8）';
    } else {
      batchPreview.textContent = `已解析 ${episodes.length} 集有效片源（${allAdFree ? '100% 無廣告直連' : '含外部嵌入來源'}）`;
    }
  };
  batchTextarea.addEventListener('input', updateBatchPreview);

  document.getElementById('fillBatchSampleBtn').addEventListener('click', () => {
    batchTextarea.value = [
      '第1集$https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      '第2集$https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      '第3集$https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      '第4集$https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4'
    ].join('\n');
    updateBatchPreview();
  });

  document.querySelectorAll('[data-submit-mode]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.submitMode = tab.dataset.submitMode;
      document.querySelectorAll('[data-submit-mode]').forEach((t) => {
        t.classList.toggle('active', t === tab);
      });
      document.getElementById('batchImportPanel').classList.toggle('hidden', state.submitMode !== 'batch');
      document.getElementById('manualEpisodesPanel').classList.toggle('hidden', state.submitMode !== 'manual');
    });
  });

  document.getElementById('submitDramaForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('subTitle').value.trim();
    const creator = document.getElementById('subCreator').value.trim() || '自訂匯入';
    const genre = document.getElementById('subGenre').value;
    const aiModel = document.getElementById('subModel').value;
    const lineName = document.getElementById('subLineName').value.trim() || '無廣告直連主線路';
    let poster = document.getElementById('subPoster').value.trim();
    const description = document.getElementById('subDesc').value.trim() || '使用者匯入的完整多集 AI 短劇片源。';

    let episodes = [];
    let allAdFree = true;

    if (state.submitMode === 'batch') {
      const parsed = parseBatchEpisodes(batchTextarea.value);
      if (parsed.episodes.length === 0) {
        showToast('請至少貼入一筆有效的影片網址');
        return;
      }
      episodes = parsed.episodes;
      allAdFree = parsed.allAdFree;
      if (!poster && parsed.firstPoster) poster = parsed.firstPoster;
    } else {
      const rows = Array.from(document.querySelectorAll('#episodeFieldsList .ep-field-row'));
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
          shortLabel: epTitle.length <= 8 ? epTitle : `第 ${i + 1} 集`,
          duration: parsed.type === 'hls' ? 'HLS' : parsed.type === 'mp4' ? 'MP4' : parsed.type.toUpperCase(),
          type: parsed.type,
          src: parsed.src
        });
      }
    }

    const newDrama = {
      id: `custom-${Date.now()}`,
      title,
      creator,
      genre,
      aiModel,
      tags: [genre, aiModel, '自訂匯入'],
      year: String(new Date().getFullYear()),
      statusText: `全 ${episodes.length} 集`,
      adFree: allAdFree,
      sourceType: 'local',
      sourceLabel: allAdFree ? '自訂無廣告直連' : '自訂分集片庫',
      poster: poster || './assets/posters/cyber-rain.jpg',
      description,
      episodes,
      lines: [
        {
          id: 'custom-line-1',
          name: `${lineName}（${episodes.length} 集）`,
          adFree: allAdFree,
          episodes
        }
      ]
    };

    addCustomDrama(newDrama);
    renderExploreGrid();
    renderLibrary();
    showToast(`已建立《${title}》（共 ${episodes.length} 集）！`);

    e.target.reset();
    document.getElementById('subLineName').value = '無廣告直連主線路';
    batchPreview.textContent = '尚未貼入集數';
    document.getElementById('episodeFieldsList').innerHTML = '';
    addEpisodeRow('第 1 集', '');
    openDramaPlayPage(newDrama, 0, 0);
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

  document.getElementById('closeSettingsBtn').addEventListener('click', () => modal.classList.add('hidden'));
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
      importAllData(await file.text());
      renderHero();
      renderContinueWatching();
      renderExploreGrid();
      renderLibrary();
      showToast('已成功匯入追劇片單與多集片庫！');
    } catch {
      showToast('匯入失敗：請確認為正確的 JSON 備份檔');
    }
    e.target.value = '';
  });
}

/* ---------------- BOOTSTRAP ---------------- */
function bindGlobalEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.nav));
  });

  document.getElementById('brandHomeBtn').addEventListener('click', (e) => {
    e.preventDefault();
    navigateTo('explore');
  });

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

  document.getElementById('liveSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    executeLiveSearch(document.getElementById('liveSearchInput').value);
  });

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

  document.getElementById('quickPlayForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const rawUrl = document.getElementById('quickPlayInput').value.trim();
    const parsed = parseVideoUrl(rawUrl);
    if (!parsed) {
      showToast('請貼上有效的 .m3u8 / .mp4 / Dailymotion / YouTube 網址');
      return;
    }
    const ep = {
      ep: 1,
      title: '立即播放',
      shortLabel: '第 1 集',
      duration: parsed.type.toUpperCase(),
      type: parsed.type,
      src: parsed.src
    };
    const instantDrama = {
      id: `instant-${Date.now()}`,
      title: parsed.adFree ? '無廣告直連影片播放' : `${parsed.type.toUpperCase()} 即時播放`,
      creator: parsed.adFree ? '直連串流' : parsed.type,
      genre: '即時播放',
      aiModel: parsed.adFree ? '無廣告直連' : parsed.type,
      adFree: parsed.adFree,
      sourceLabel: parsed.adFree ? '100% 無廣告直連' : '外部直開',
      poster: parsed.poster || './assets/posters/cyber-rain.jpg',
      description: `來源網址：${rawUrl}`,
      episodes: [ep],
      lines: [{ id: 'instant', name: parsed.adFree ? '無廣告直連線路' : '外部嵌入線路', adFree: parsed.adFree, episodes: [ep] }]
    };
    openDramaPlayPage(instantDrama, 0, 0);
  });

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

function restoreRouteFromHash() {
  const hash = window.location.hash || '';
  const playMatch = hash.match(/^#\/play\/([^/]+)(?:\/(\d+))?/);
  if (playMatch) {
    const dramaId = decodeURIComponent(playMatch[1]);
    const epNum = playMatch[2] ? Math.max(1, Number(playMatch[2])) : 1;
    const found =
      getAllLocalDramas().find((d) => d.id === dramaId) ||
      getFavorites().find((d) => d.id === dramaId) ||
      getCachedDrama(dramaId);
    if (found) {
      openDramaPlayPage(found, epNum - 1);
      return;
    }
  }

  const simpleView = hash.replace(/^#\/?/, '');
  if (['explore', 'search', 'library', 'submit'].includes(simpleView)) {
    navigateTo(simpleView, { updateHash: false });
  }
}

function init() {
  renderHero();
  renderContinueWatching();
  renderFilterChips();
  renderExploreGrid();
  renderHotKeywords();
  renderPlatformLaunchers(state.liveQuery);
  bindGlobalEvents();
  initPlayPageControls();
  initSubmitForm();
  initPwaAndNetwork();
  initSettingsAndBackup();
  restoreRouteFromHash();
}

init();
