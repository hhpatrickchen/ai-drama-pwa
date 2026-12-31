import {
  getDramaProgress,
  getSettings,
  isFavorite,
  saveWatchProgress,
  toggleFavorite,
  updateSettings
} from './storage.js';
import { resolveArchiveMp4, resolvePeerTubeStream } from './search-engine.js';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

function formatClock(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function resolvePlayableEpisode(ep) {
  if (!ep) throw new Error('無可播放的集數');

  if (ep.type === 'peertube' && ep.peerHost && ep.peerUuid) {
    try {
      const resolved = await resolvePeerTubeStream(ep.peerHost, ep.peerUuid);
      return {
        mode: resolved.type === 'hls' ? 'hls' : 'mp4',
        src: resolved.src,
        adFree: true
      };
    } catch {
      return {
        mode: 'iframe',
        src: ep.embedFallback || ep.src,
        adFree: true
      };
    }
  }

  if (ep.type === 'archive' && ep.archiveId) {
    const mp4Url = await resolveArchiveMp4(ep.archiveId);
    return {
      mode: 'mp4',
      src: mp4Url,
      adFree: true
    };
  }

  if (ep.type === 'youtube' || ep.type === 'dailymotion' || ep.type === 'iframe') {
    return {
      mode: 'iframe',
      src: ep.src,
      adFree: ep.type === 'iframe'
    };
  }

  const isHls = ep.type === 'hls' || String(ep.src || '').toLowerCase().includes('.m3u8');
  return {
    mode: isHls ? 'hls' : 'mp4',
    src: ep.src,
    adFree: true
  };
}

export function attachNativeVideoSource(videoEl, hlsRef, mode, streamUrl, { resumeTime = 0, playbackRate = 1, autoPlay = true } = {}) {
  if (hlsRef.current) {
    hlsRef.current.destroy();
    hlsRef.current = null;
  }
  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();

  if (mode === 'hls' && window.Hls && window.Hls.isSupported()) {
    const hls = new window.Hls({ enableWorker: true });
    hlsRef.current = hls;
    hls.loadSource(streamUrl);
    hls.attachMedia(videoEl);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      if (resumeTime > 0) videoEl.currentTime = resumeTime;
      videoEl.playbackRate = playbackRate;
      if (autoPlay) videoEl.play().catch(() => {});
    });
    return;
  }

  videoEl.src = streamUrl;
  videoEl.addEventListener(
    'loadedmetadata',
    () => {
      if (resumeTime > 0 && resumeTime < (videoEl.duration || Infinity) - 2) {
        videoEl.currentTime = resumeTime;
      }
      videoEl.playbackRate = playbackRate;
    },
    { once: true }
  );
  if (autoPlay) {
    videoEl.play().catch(() => {});
  }
}

export class TheaterPlayer {
  constructor({ onNotify, onStateChanged }) {
    this.onNotify = onNotify;
    this.onStateChanged = onStateChanged;

    this.currentDrama = null;
    this.currentLineIndex = 0;
    this.currentEpIndex = 0;
    this.hlsRef = { current: null };
    this.autoNextTimer = null;
    this.lastSavedSec = 0;
    this.touchStartY = null;
    this.isSeeking = false;

    const settings = getSettings();
    this.playbackRate = SPEED_OPTIONS.includes(settings.playbackRate) ? settings.playbackRate : 1;
    this.autoNext = settings.autoNext !== false;
    this.fitMode = settings.fitMode === 'contain' ? 'contain' : 'cover';

    this.el = {
      overlay: document.getElementById('theaterOverlay'),
      stage: document.getElementById('theaterStage'),
      video: document.getElementById('nativeVideoPlayer'),
      embedWrap: document.getElementById('embedPlayerContainer'),
      closeBtn: document.getElementById('closeTheaterBtn'),
      fitBtn: document.getElementById('theaterFitBtn'),
      sourceBadge: document.getElementById('theaterSourceBadge'),
      episodePill: document.getElementById('theaterEpisodePill'),
      centerPlayToggle: document.getElementById('centerPlayToggle'),
      centerPlayIcon: document.getElementById('centerPlayIcon'),
      favBtn: document.getElementById('theaterFavBtn'),
      favLabel: document.getElementById('theaterFavLabel'),
      openDrawerBtn: document.getElementById('openEpisodesDrawerBtn'),
      closeDrawerBtn: document.getElementById('closeDrawerBtn'),
      drawer: document.getElementById('episodesDrawer'),
      drawerTitle: document.getElementById('drawerDramaTitle'),
      drawerCount: document.getElementById('drawerEpisodeCount'),
      drawerList: document.getElementById('drawerEpisodesList'),
      speedBtn: document.getElementById('theaterSpeedBtn'),
      speedVal: document.getElementById('theaterSpeedValue'),
      autoNextBtn: document.getElementById('theaterAutoNextBtn'),
      autoNextLabel: document.getElementById('theaterAutoNextLabel'),
      prevBtn: document.getElementById('prevEpisodeBtn'),
      nextBtn: document.getElementById('nextEpisodeBtn'),
      title: document.getElementById('theaterTitle'),
      subline: document.getElementById('theaterSubline'),
      desc: document.getElementById('theaterDesc'),
      scrubberWrap: document.getElementById('nativeScrubberWrap'),
      seekSlider: document.getElementById('seekSlider'),
      curTime: document.getElementById('currentTimeLabel'),
      durTime: document.getElementById('durationLabel'),
      nextBanner: document.getElementById('nextEpisodeBanner'),
      nextEpText: document.getElementById('nextEpText'),
      cancelAutoNextBtn: document.getElementById('cancelAutoNextBtn'),
      playNextNowBtn: document.getElementById('playNextNowBtn')
    };

    this.bindEvents();
    this.syncControlsUi();
  }

  getActiveEpisodes() {
    if (!this.currentDrama) return [];
    const lines = this.currentDrama.lines;
    if (Array.isArray(lines) && lines[this.currentLineIndex]?.episodes) {
      return lines[this.currentLineIndex].episodes;
    }
    return this.currentDrama.episodes || [];
  }

  bindEvents() {
    this.el.closeBtn.addEventListener('click', () => this.close());
    this.el.openDrawerBtn.addEventListener('click', () => this.el.drawer.classList.toggle('open'));
    this.el.closeDrawerBtn.addEventListener('click', () => this.el.drawer.classList.remove('open'));

    this.el.centerPlayToggle.addEventListener('click', () => this.togglePlayPause());
    this.el.favBtn.addEventListener('click', () => this.handleToggleFavorite());
    this.el.speedBtn.addEventListener('click', () => this.cycleSpeed());
    this.el.autoNextBtn.addEventListener('click', () => this.toggleAutoNext());
    this.el.fitBtn.addEventListener('click', () => this.toggleFitMode());
    this.el.prevBtn.addEventListener('click', () => this.switchEpisode(this.currentEpIndex - 1));
    this.el.nextBtn.addEventListener('click', () => this.switchEpisode(this.currentEpIndex + 1));

    this.el.cancelAutoNextBtn.addEventListener('click', () => this.clearAutoNextCountdown());
    this.el.playNextNowBtn.addEventListener('click', () => {
      this.clearAutoNextCountdown();
      this.switchEpisode(this.currentEpIndex + 1);
    });

    this.el.video.addEventListener('play', () => {
      this.el.centerPlayIcon.classList.add('hidden');
    });

    this.el.video.addEventListener('pause', () => {
      this.el.centerPlayIcon.classList.remove('hidden');
      this.persistCurrentProgress(true);
    });

    this.el.video.addEventListener('loadedmetadata', () => {
      this.el.video.playbackRate = this.playbackRate;
      this.el.durTime.textContent = formatClock(this.el.video.duration);
    });

    this.el.video.addEventListener('timeupdate', () => {
      const { currentTime, duration } = this.el.video;
      if (!this.isSeeking && Number.isFinite(duration) && duration > 0) {
        this.el.seekSlider.value = String((currentTime / duration) * 100);
      }
      this.el.curTime.textContent = formatClock(currentTime);
      if (Math.abs(currentTime - this.lastSavedSec) >= 3) {
        this.persistCurrentProgress(false);
      }
    });

    this.el.video.addEventListener('ended', () => {
      this.persistCurrentProgress(true);
      this.handleEpisodeEnded();
    });

    this.el.video.addEventListener('error', () => {
      if (this.currentDrama) {
        this.onNotify('影片串流載入失敗，請切換播放線路或下一集');
      }
    });

    this.el.seekSlider.addEventListener('input', () => {
      this.isSeeking = true;
      const dur = this.el.video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        this.el.curTime.textContent = formatClock((Number(this.el.seekSlider.value) / 100) * dur);
      }
    });

    this.el.seekSlider.addEventListener('change', () => {
      const dur = this.el.video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        this.el.video.currentTime = (Number(this.el.seekSlider.value) / 100) * dur;
      }
      this.isSeeking = false;
    });

    this.el.stage.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) this.touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    this.el.stage.addEventListener(
      'touchend',
      (e) => {
        if (this.touchStartY === null || e.changedTouches.length === 0) return;
        const deltaY = this.touchStartY - e.changedTouches[0].clientY;
        this.touchStartY = null;
        if (Math.abs(deltaY) < 70) return;
        this.switchEpisode(deltaY > 0 ? this.currentEpIndex + 1 : this.currentEpIndex - 1);
      },
      { passive: true }
    );

    window.addEventListener('keydown', (e) => {
      if (!this.currentDrama || this.el.overlay.classList.contains('hidden')) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

      if (e.key === 'Escape') {
        this.close();
      } else if (e.key === ' ') {
        e.preventDefault();
        this.togglePlayPause();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.switchEpisode(this.currentEpIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.switchEpisode(this.currentEpIndex - 1);
      } else if (e.key === 'ArrowRight' && !this.el.video.classList.contains('hidden')) {
        this.el.video.currentTime = Math.min(this.el.video.duration || 0, this.el.video.currentTime + 5);
      } else if (e.key === 'ArrowLeft' && !this.el.video.classList.contains('hidden')) {
        this.el.video.currentTime = Math.max(0, this.el.video.currentTime - 5);
      }
    });
  }

  syncControlsUi() {
    this.el.speedVal.textContent = `${this.playbackRate.toFixed(this.playbackRate % 1 === 0 ? 1 : 2)}x`;
    this.el.autoNextBtn.classList.toggle('active', this.autoNext);
    this.el.autoNextLabel.textContent = this.autoNext ? '連播開' : '連播關';
    this.el.video.classList.toggle('fit-cover', this.fitMode === 'cover');
    this.el.video.classList.toggle('fit-contain', this.fitMode === 'contain');
    this.el.fitBtn.textContent = this.fitMode === 'cover' ? '滿版' : '原比例';
  }

  open(drama, startEpIndex = 0, lineIndex = 0) {
    this.currentDrama = drama;
    this.currentLineIndex = lineIndex;
    const episodes = this.getActiveEpisodes();
    if (!episodes.length) {
      this.onNotify('這部短劇目前沒有可播放的集數');
      return;
    }

    const saved = getDramaProgress(drama.id);
    const epIdx = Math.max(0, Math.min(startEpIndex ?? saved?.epIndex ?? 0, episodes.length - 1));
    const resumeTime = saved && saved.epIndex === epIdx && saved.currentTime > 3 ? saved.currentTime : 0;

    this.el.overlay.classList.remove('hidden');
    document.body.classList.add('theater-open');
    this.renderDrawer();
    this.loadEpisode(epIdx, resumeTime);
  }

  close() {
    const finalEp = this.currentEpIndex;
    this.clearAutoNextCountdown();
    this.persistCurrentProgress(true);
    this.destroyMedia();
    this.currentDrama = null;
    this.el.drawer.classList.remove('open');
    this.el.overlay.classList.add('hidden');
    document.body.classList.remove('theater-open');
    this.onStateChanged?.(finalEp);
  }

  destroyMedia() {
    if (this.hlsRef.current) {
      this.hlsRef.current.destroy();
      this.hlsRef.current = null;
    }
    this.el.video.pause();
    this.el.video.removeAttribute('src');
    this.el.video.load();
    this.el.embedWrap.innerHTML = '';
  }

  async loadEpisode(index, resumeTime = 0) {
    const episodes = this.getActiveEpisodes();
    if (!this.currentDrama || !episodes.length) return;
    if (index < 0) {
      this.onNotify('已經是第 1 集了');
      return;
    }
    if (index >= episodes.length) {
      this.onNotify('已播完所有集數');
      return;
    }

    this.clearAutoNextCountdown();
    this.destroyMedia();
    this.currentEpIndex = index;
    this.lastSavedSec = 0;

    const ep = episodes[index];
    this.el.title.textContent = this.currentDrama.title;
    this.el.subline.textContent = `${ep.title} · ${this.currentDrama.aiModel || 'AI 短劇'}`;
    this.el.desc.textContent = this.currentDrama.description || '';
    this.el.episodePill.textContent = `第 ${index + 1} / ${episodes.length} 集`;
    this.updateFavoriteButton();
    this.highlightDrawerItem();

    let resolved;
    try {
      resolved = await resolvePlayableEpisode(ep);
    } catch (err) {
      this.onNotify(err.message || '無法解析影片串流');
      return;
    }

    this.el.sourceBadge.textContent = resolved.adFree ? '100% 無廣告直連' : '外部平台嵌入';
    this.el.sourceBadge.className = resolved.adFree ? 'badge-adfree' : 'badge-embed';

    if (resolved.mode === 'iframe') {
      this.el.video.classList.add('hidden');
      this.el.scrubberWrap.classList.add('hidden');
      this.el.centerPlayToggle.classList.add('hidden');
      this.el.embedWrap.classList.remove('hidden');

      const iframe = document.createElement('iframe');
      iframe.src = resolved.src;
      iframe.title = ep.title;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      this.el.embedWrap.appendChild(iframe);

      saveWatchProgress(this.currentDrama, index, 0, 0, this.currentLineIndex);
      return;
    }

    this.el.embedWrap.classList.add('hidden');
    this.el.video.classList.remove('hidden');
    this.el.scrubberWrap.classList.remove('hidden');
    this.el.centerPlayToggle.classList.remove('hidden');
    this.el.seekSlider.value = '0';
    this.el.curTime.textContent = '00:00';
    this.el.durTime.textContent = ep.duration || '00:00';

    attachNativeVideoSource(this.el.video, this.hlsRef, resolved.mode, resolved.src, {
      resumeTime,
      playbackRate: this.playbackRate,
      autoPlay: true
    });

    saveWatchProgress(this.currentDrama, index, resumeTime, 0, this.currentLineIndex);
  }

  switchEpisode(nextIndex) {
    this.loadEpisode(nextIndex, 0);
  }

  togglePlayPause() {
    if (this.el.video.classList.contains('hidden')) return;
    if (this.el.video.paused) {
      this.el.video.play().catch(() => {});
    } else {
      this.el.video.pause();
    }
  }

  cycleSpeed() {
    const idx = SPEED_OPTIONS.indexOf(this.playbackRate);
    this.playbackRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    this.el.video.playbackRate = this.playbackRate;
    updateSettings({ playbackRate: this.playbackRate });
    this.syncControlsUi();
    this.onNotify(`播放速度已設為 ${this.playbackRate}x`);
  }

  toggleAutoNext() {
    this.autoNext = !this.autoNext;
    updateSettings({ autoNext: this.autoNext });
    this.syncControlsUi();
    this.onNotify(this.autoNext ? '已開啟自動連播下一集' : '已關閉自動連播');
  }

  toggleFitMode() {
    this.fitMode = this.fitMode === 'cover' ? 'contain' : 'cover';
    updateSettings({ fitMode: this.fitMode });
    this.syncControlsUi();
  }

  handleToggleFavorite() {
    if (!this.currentDrama) return;
    const saved = toggleFavorite(this.currentDrama);
    this.updateFavoriteButton();
    this.onNotify(saved ? '已加入「我的追劇」' : '已從追劇片單移除');
  }

  updateFavoriteButton() {
    if (!this.currentDrama) return;
    const fav = isFavorite(this.currentDrama.id);
    this.el.favBtn.classList.toggle('favorited', fav);
    this.el.favLabel.textContent = fav ? '已收藏' : '收藏';
  }

  persistCurrentProgress(force) {
    if (!this.currentDrama || this.el.video.classList.contains('hidden')) return;
    const cur = this.el.video.currentTime;
    const dur = this.el.video.duration;
    if (!force && !Number.isFinite(cur)) return;
    this.lastSavedSec = cur;
    saveWatchProgress(this.currentDrama, this.currentEpIndex, cur, dur, this.currentLineIndex);
  }

  handleEpisodeEnded() {
    const episodes = this.getActiveEpisodes();
    if (!this.currentDrama || this.currentEpIndex + 1 >= episodes.length) {
      this.onNotify('全劇播放完畢！');
      return;
    }
    if (!this.autoNext) return;

    let seconds = 3;
    this.el.nextEpText.textContent = `${seconds} 秒後自動連播第 ${this.currentEpIndex + 2} 集`;
    this.el.nextBanner.classList.remove('hidden');

    this.autoNextTimer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        this.clearAutoNextCountdown();
        this.switchEpisode(this.currentEpIndex + 1);
      } else {
        this.el.nextEpText.textContent = `${seconds} 秒後自動連播第 ${this.currentEpIndex + 2} 集`;
      }
    }, 1000);
  }

  clearAutoNextCountdown() {
    if (this.autoNextTimer) {
      clearInterval(this.autoNextTimer);
      this.autoNextTimer = null;
    }
    this.el.nextBanner.classList.add('hidden');
  }

  renderDrawer() {
    const episodes = this.getActiveEpisodes();
    this.el.drawerTitle.textContent = this.currentDrama?.title || '選集列表';
    this.el.drawerCount.textContent = `共 ${episodes.length} 集`;
    this.el.drawerList.innerHTML = '';

    episodes.forEach((ep, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'drawer-ep-item';
      btn.dataset.epIndex = String(idx);

      const left = document.createElement('div');
      const numSpan = document.createElement('span');
      numSpan.className = 'drawer-ep-num';
      numSpan.textContent = `EP ${String(idx + 1).padStart(2, '0')}`;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'drawer-ep-name';
      nameSpan.textContent = ep.title;
      left.append(numSpan, nameSpan);

      const durSpan = document.createElement('span');
      durSpan.className = 'drawer-ep-dur';
      durSpan.textContent = ep.duration || '直連';

      btn.append(left, durSpan);
      btn.addEventListener('click', () => {
        this.loadEpisode(idx, 0);
        this.el.drawer.classList.remove('open');
      });
      this.el.drawerList.appendChild(btn);
    });

    this.highlightDrawerItem();
  }

  highlightDrawerItem() {
    const items = this.el.drawerList.querySelectorAll('.drawer-ep-item');
    items.forEach((item) => {
      item.classList.toggle('active', Number(item.dataset.epIndex) === this.currentEpIndex);
    });
  }
}
