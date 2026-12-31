import {
  getDramaProgress,
  getSettings,
  isFavorite,
  saveWatchProgress,
  toggleFavorite,
  updateSettings
} from './storage.js';
import { resolveArchiveMp4 } from './search-engine.js';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

function formatClock(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class TheaterPlayer {
  constructor({ onNotify, onStateChanged }) {
    this.onNotify = onNotify;
    this.onStateChanged = onStateChanged;

    this.currentDrama = null;
    this.currentEpIndex = 0;
    this.hlsInstance = null;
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

    // Video lifecycle events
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
        this.onNotify('影片串流載入失敗，請確認連結是否有效或切換下一集');
      }
    });

    // Scrubber
    this.el.seekSlider.addEventListener('input', () => {
      this.isSeeking = true;
      const dur = this.el.video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        const previewTime = (Number(this.el.seekSlider.value) / 100) * dur;
        this.el.curTime.textContent = formatClock(previewTime);
      }
    });

    this.el.seekSlider.addEventListener('change', () => {
      const dur = this.el.video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        this.el.video.currentTime = (Number(this.el.seekSlider.value) / 100) * dur;
      }
      this.isSeeking = false;
    });

    // Vertical touch swipe to switch episodes
    this.el.stage.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) {
          this.touchStartY = e.touches[0].clientY;
        }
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
        if (deltaY > 0) {
          this.switchEpisode(this.currentEpIndex + 1);
        } else {
          this.switchEpisode(this.currentEpIndex - 1);
        }
      },
      { passive: true }
    );

    // Keyboard shortcuts when theater is open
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
        this.el.video.currentTime = Math.min(
          this.el.video.duration || 0,
          this.el.video.currentTime + 5
        );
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

  open(drama, startEpIndex = null) {
    if (!drama || !Array.isArray(drama.episodes) || drama.episodes.length === 0) {
      this.onNotify('這部短劇目前沒有可播放的集數');
      return;
    }

    this.currentDrama = drama;
    const saved = getDramaProgress(drama.id);
    const epIdx =
      typeof startEpIndex === 'number'
        ? startEpIndex
        : saved && saved.epIndex < drama.episodes.length
          ? saved.epIndex
          : 0;
    const resumeTime =
      startEpIndex === null && saved && saved.epIndex === epIdx && saved.currentTime > 3
        ? saved.currentTime
        : 0;

    this.el.overlay.classList.remove('hidden');
    document.body.classList.add('theater-open');
    this.renderDrawer();
    this.loadEpisode(epIdx, resumeTime);
  }

  close() {
    this.clearAutoNextCountdown();
    this.persistCurrentProgress(true);
    this.destroyMedia();
    this.currentDrama = null;
    this.el.drawer.classList.remove('open');
    this.el.overlay.classList.add('hidden');
    document.body.classList.remove('theater-open');
    this.onStateChanged?.();
  }

  destroyMedia() {
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
    this.el.video.pause();
    this.el.video.removeAttribute('src');
    this.el.video.load();
    this.el.embedWrap.innerHTML = '';
  }

  async loadEpisode(index, resumeTime = 0) {
    if (!this.currentDrama) return;
    const episodes = this.currentDrama.episodes;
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
    const total = episodes.length;

    // Update metadata HUD
    this.el.title.textContent = this.currentDrama.title;
    this.el.subline.textContent = `${ep.title} · ${this.currentDrama.aiModel || 'AI 短劇'} · ${this.currentDrama.genre || '精選'}`;
    this.el.desc.textContent = this.currentDrama.description || '';
    this.el.episodePill.textContent = `第 ${index + 1} / ${total} 集`;
    this.updateFavoriteButton();
    this.highlightDrawerItem();

    const isDirect = ep.type !== 'youtube';
    this.el.sourceBadge.textContent = isDirect ? '100% 無廣告直連' : '純淨劇院嵌入';
    this.el.sourceBadge.className = isDirect ? 'badge-adfree' : 'badge-embed';

    if (ep.type === 'youtube') {
      this.el.video.classList.add('hidden');
      this.el.scrubberWrap.classList.add('hidden');
      this.el.centerPlayToggle.classList.add('hidden');
      this.el.embedWrap.classList.remove('hidden');

      const iframe = document.createElement('iframe');
      iframe.src = ep.src;
      iframe.title = ep.title;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      this.el.embedWrap.appendChild(iframe);

      saveWatchProgress(this.currentDrama, index, 0, 0);
      this.onStateChanged?.();
      return;
    }

    // Native HTML5 / HLS / Archive direct ad-free stream
    this.el.embedWrap.classList.add('hidden');
    this.el.video.classList.remove('hidden');
    this.el.scrubberWrap.classList.remove('hidden');
    this.el.centerPlayToggle.classList.remove('hidden');
    this.el.seekSlider.value = '0';
    this.el.curTime.textContent = '00:00';
    this.el.durTime.textContent = ep.duration || '00:00';

    let streamUrl = ep.src;
    if (ep.type === 'archive' && ep.archiveId) {
      this.onNotify('正在解析開源無廣告直連串流...');
      try {
        streamUrl = await resolveArchiveMp4(ep.archiveId);
      } catch (err) {
        this.onNotify(err.message || '無法取得此開源影片 MP4 串流');
        return;
      }
    }

    const isHls = ep.type === 'hls' || streamUrl.toLowerCase().includes('.m3u8');
    if (isHls && window.Hls && window.Hls.isSupported()) {
      this.hlsInstance = new window.Hls({ enableWorker: true });
      this.hlsInstance.loadSource(streamUrl);
      this.hlsInstance.attachMedia(this.el.video);
      this.hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (resumeTime > 0) this.el.video.currentTime = resumeTime;
        this.el.video.playbackRate = this.playbackRate;
        this.el.video.play().catch(() => {
          this.el.centerPlayIcon.classList.remove('hidden');
        });
      });
    } else {
      this.el.video.src = streamUrl;
      this.el.video.addEventListener(
        'loadedmetadata',
        () => {
          if (resumeTime > 0 && resumeTime < (this.el.video.duration || Infinity) - 2) {
            this.el.video.currentTime = resumeTime;
          }
          this.el.video.playbackRate = this.playbackRate;
        },
        { once: true }
      );
      this.el.video.play().catch(() => {
        this.el.centerPlayIcon.classList.remove('hidden');
      });
    }

    saveWatchProgress(this.currentDrama, index, resumeTime, 0);
    this.onStateChanged?.();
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
    this.onStateChanged?.();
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
    saveWatchProgress(this.currentDrama, this.currentEpIndex, cur, dur);
  }

  handleEpisodeEnded() {
    if (!this.currentDrama) return;
    const hasNext = this.currentEpIndex + 1 < this.currentDrama.episodes.length;
    if (!hasNext) {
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
    if (!this.currentDrama) return;
    this.el.drawerTitle.textContent = this.currentDrama.title;
    this.el.drawerCount.textContent = `共 ${this.currentDrama.episodes.length} 集 · ${this.currentDrama.aiModel || 'AI 短劇'}`;
    this.el.drawerList.innerHTML = '';

    this.currentDrama.episodes.forEach((ep, idx) => {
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
      durSpan.textContent = ep.duration || (ep.type === 'youtube' ? 'YT' : '直連');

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
