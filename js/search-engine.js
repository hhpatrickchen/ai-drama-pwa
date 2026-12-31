// Multi-source client-side AI short drama search & episode expansion engine (100% free, zero backend)

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.kavin.rocks'
];

export function extractYouTubeId(rawUrl) {
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      return url.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (url.searchParams.get('v')) return url.searchParams.get('v');
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractDailymotionId(rawUrl) {
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'dai.ly') {
      return url.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host === 'dailymotion.com' || host === 'geo.dailymotion.com') {
      if (url.searchParams.get('video')) return url.searchParams.get('video');
      const parts = url.pathname.split('/').filter(Boolean);
      const vidIdx = parts.indexOf('video');
      if (vidIdx >= 0 && parts[vidIdx + 1]) {
        return parts[vidIdx + 1].split('_')[0];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function parseVideoUrl(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  const ytId = extractYouTubeId(trimmed);
  if (ytId) {
    return {
      type: 'youtube',
      videoId: ytId,
      src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
      poster: `https://i.ytimg.com/vi/${encodeURIComponent(ytId)}/hqdefault.jpg`,
      adFree: false
    };
  }

  const dmId = extractDailymotionId(trimmed);
  if (dmId) {
    return {
      type: 'dailymotion',
      videoId: dmId,
      src: `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(dmId)}`,
      poster: `https://www.dailymotion.com/thumbnail/video/${encodeURIComponent(dmId)}`,
      adFree: false
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (lowerPath.endsWith('.m3u8') || trimmed.includes('.m3u8?')) {
    return {
      type: 'hls',
      src: trimmed,
      adFree: true
    };
  }

  return {
    type: 'mp4',
    src: trimmed,
    adFree: true
  };
}

// Parse batch episode list (e.g. "第1集$https://.../1.m3u8" or "EP01 | https://..." or one URL per line)
export function parseBatchEpisodes(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const episodes = [];
  let allAdFree = true;
  let firstPoster = '';

  lines.forEach((line, idx) => {
    let epTitle = '';
    let urlPart = '';

    if (line.includes('$')) {
      const [label, ...rest] = line.split('$');
      epTitle = label.trim();
      urlPart = rest.join('$').trim();
    } else if (line.includes('|')) {
      const [label, ...rest] = line.split('|');
      epTitle = label.trim();
      urlPart = rest.join('|').trim();
    } else {
      const urlMatch = line.match(/https?:\/\/\S+/);
      if (urlMatch) {
        urlPart = urlMatch[0];
        epTitle = line.replace(urlPart, '').replace(/[:,\-—]+$/, '').trim();
      }
    }

    const parsed = parseVideoUrl(urlPart);
    if (!parsed) return;
    if (!parsed.adFree) allAdFree = false;
    if (!firstPoster && parsed.poster) firstPoster = parsed.poster;

    const epNum = episodes.length + 1;
    episodes.push({
      ep: epNum,
      title: epTitle || `第 ${epNum} 集`,
      shortLabel: epTitle && epTitle.length <= 8 ? epTitle : `第 ${epNum} 集`,
      duration: parsed.type === 'hls' ? 'HLS' : parsed.type === 'mp4' ? 'MP4' : parsed.type.toUpperCase(),
      type: parsed.type,
      src: parsed.src
    });
  });

  return { episodes, allAdFree, firstPoster };
}

function fetchWithTimeout(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

function formatSec(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '短劇';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function extractEpisodeNumber(title) {
  const str = String(title || '');
  const patterns = [
    /第\s*(\d{1,4})\s*[集话話回期]/i,
    /\b(?:ep|episode|e|part|pt)\.?\s*0*(\d{1,4})\b/i,
    /[#【\[(]\s*0*(\d{1,3})\s*[】\])]/,
    /\s0*(\d{1,3})\s*$/
  ];
  for (const re of patterns) {
    const m = str.match(re);
    if (m) return Number(m[1]);
  }
  return null;
}

function extractSeriesBaseTitle(title) {
  let clean = String(title || '').trim();
  // Keep text before "第X集" / "EP X" / "全X集"
  clean = clean
    .replace(/第\s*\d+\s*[集话話回期].*$/i, '')
    .replace(/\b(?:ep|episode)\.?\s*\d+.*$/i, '')
    .replace(/[（(【\[]\s*(?:全|共)?\s*\d+\s*[集话話].*?[）)】\]]/gi, '')
    .replace(/[|｜\-—_]+.*$/, '')
    .trim();
  return clean.length >= 2 ? clean : String(title || '').slice(0, 14).trim();
}

/* ---------------- 1. DAILYMOTION MULTI-EPISODE SEARCH ---------------- */
async function searchDailymotion(query) {
  const q = (query || '').trim() || 'AI短剧';
  const fields = 'id,title,thumbnail_480_url,duration,owner.id,owner.screenname,views_total';
  const url =
    `https://api.dailymotion.com/videos?search=${encodeURIComponent(q)}` +
    `&fields=${encodeURIComponent(fields)}&limit=18&sort=relevance`;

  try {
    const res = await fetchWithTimeout(url, 5500);
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data.list) ? data.list : [];

    // Group videos from the same uploader & base series title into multi-episode dramas
    const seriesMap = new Map();
    items.forEach((it) => {
      if (!it.id || !it.title) return;
      const ownerId = it['owner.id'] || '';
      const ownerName = it['owner.screenname'] || 'Dailymotion 劇場';
      const baseTitle = extractSeriesBaseTitle(it.title);
      const groupKey = ownerId ? `${ownerId}::${baseTitle}` : `dm-${it.id}`;

      const epNum = extractEpisodeNumber(it.title);
      const epObj = {
        ep: epNum || 1,
        title: it.title,
        shortLabel: epNum ? `第 ${epNum} 集` : '正片',
        duration: formatSec(it.duration),
        type: 'dailymotion',
        videoId: it.id,
        src: `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(it.id)}`
      };

      if (!seriesMap.has(groupKey)) {
        seriesMap.set(groupKey, {
          id: `dm-${it.id}`,
          title: baseTitle || it.title,
          rawTitle: it.title,
          creator: ownerName,
          genre: '公開短劇',
          aiModel: 'Dailymotion',
          adFree: false,
          sourceType: 'dailymotion',
          sourceLabel: 'Dailymotion 分集庫',
          statusText: epNum ? '支援展開全部分集' : '公開劇集',
          isLandscapeThumb: true,
          poster: it.thumbnail_480_url || `https://www.dailymotion.com/thumbnail/video/${it.id}`,
          description: `${ownerName} 上傳 · 點擊進入播放頁將自動搜尋並展開同系列全部分集（支援單集選集）。`,
          dmMeta: {
            ownerId,
            baseTitle,
            expanded: false
          },
          episodes: [epObj]
        });
      } else {
        const group = seriesMap.get(groupKey);
        if (!group.episodes.some((e) => e.videoId === it.id)) {
          group.episodes.push(epObj);
        }
      }
    });

    return Array.from(seriesMap.values())
      .slice(0, 10)
      .map((drama) => {
        drama.episodes.sort((a, b) => a.ep - b.ep);
        drama.lines = [
          {
            id: 'dm-main',
            name: 'Dailymotion 官方線路',
            adFree: false,
            episodes: drama.episodes
          }
        ];
        return drama;
      });
  } catch {
    return [];
  }
}

// Fetch ALL episodes (up to 100) from the same Dailymotion uploader for a series!
export async function expandDailymotionSeries(drama) {
  if (!drama?.dmMeta?.ownerId || drama.dmMeta.expanded) return drama;
  const { ownerId, baseTitle } = drama.dmMeta;
  const searchTerm = baseTitle && baseTitle.length >= 2 ? baseTitle : drama.title;
  const fields = 'id,title,duration,thumbnail_480_url';
  const url =
    `https://api.dailymotion.com/user/${encodeURIComponent(ownerId)}/videos` +
    `?search=${encodeURIComponent(searchTerm)}&fields=${encodeURIComponent(fields)}&limit=80&sort=old`;

  try {
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return drama;
    const data = await res.json();
    const list = Array.isArray(data.list) ? data.list : [];
    if (list.length <= 1) {
      drama.dmMeta.expanded = true;
      return drama;
    }

    const mapped = list.map((it, idx) => {
      const epNum = extractEpisodeNumber(it.title);
      return {
        ep: epNum ?? idx + 1,
        hasExplicitNum: epNum !== null,
        title: it.title,
        shortLabel: epNum !== null ? `第 ${epNum} 集` : `第 ${idx + 1} 集`,
        duration: formatSec(it.duration),
        type: 'dailymotion',
        videoId: it.id,
        src: `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(it.id)}`
      };
    });

    // Sort by explicit episode number if present
    mapped.sort((a, b) => a.ep - b.ep);

    // Deduplicate by videoId and re-index sequentially while keeping original label
    const seen = new Set();
    const cleanEps = [];
    for (const ep of mapped) {
      if (seen.has(ep.videoId)) continue;
      seen.add(ep.videoId);
      cleanEps.push({
        ...ep,
        ep: cleanEps.length + 1
      });
    }

    if (cleanEps.length > 0) {
      drama.episodes = cleanEps;
      drama.statusText = `共展開 ${cleanEps.length} 集`;
      drama.lines = [
        {
          id: 'dm-main',
          name: `Dailymotion 完整分集（${cleanEps.length} 集）`,
          adFree: false,
          episodes: cleanEps
        }
      ];
    }
    drama.dmMeta.expanded = true;
  } catch {
    drama.dmMeta.expanded = true;
  }
  return drama;
}

/* ---------------- 2. PEERTUBE (100% AD-FREE OPEN HLS/MP4) ---------------- */
async function searchPeerTube(query) {
  const q = (query || '').trim() || 'AI short film';
  const url = `https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(q)}&count=8&nsfw=false`;
  try {
    const res = await fetchWithTimeout(url, 5500);
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data.data) ? data.data : [];

    return list
      .filter((v) => v.uuid && v.account?.host)
      .slice(0, 6)
      .map((v) => {
        const host = v.account.host;
        const embedUrl = `https://${host}${v.embedPath || `/videos/embed/${v.uuid}`}?autoplay=1&title=0&warningTitle=0`;
        const ep = {
          ep: 1,
          title: v.name || 'PeerTube AI 短片',
          shortLabel: '第 1 集',
          duration: formatSec(v.duration),
          type: 'peertube',
          peerHost: host,
          peerUuid: v.uuid,
          embedFallback: embedUrl,
          src: embedUrl
        };
        return {
          id: `pt-${v.uuid}`,
          title: v.name || 'PeerTube 無廣告影片',
          creator: v.account.displayName || v.account.name || host,
          genre: '微電影',
          aiModel: 'PeerTube 開源',
          adFree: true,
          sourceType: 'peertube',
          sourceLabel: 'PeerTube 100% 無廣告',
          statusText: '無廣告直連 HLS/MP4',
          isLandscapeThumb: true,
          poster: v.thumbnailUrl || './assets/posters/orbital-zero.jpg',
          description: v.description || `來自開源去中心化影音節點 ${host}，全程 100% 零廣告播放。`,
          episodes: [ep],
          lines: [
            {
              id: 'pt-direct',
              name: 'PeerTube 無廣告直連 (HLS/MP4)',
              adFree: true,
              episodes: [ep]
            },
            {
              id: 'pt-embed',
              name: 'PeerTube 備用純淨播放',
              adFree: true,
              episodes: [{ ...ep, type: 'iframe', src: embedUrl }]
            }
          ]
        };
      });
  } catch {
    return [];
  }
}

export async function resolvePeerTubeStream(host, uuid) {
  const res = await fetchWithTimeout(
    `https://${encodeURIComponent(host)}/api/v1/videos/${encodeURIComponent(uuid)}`,
    5500
  );
  if (!res.ok) throw new Error('PeerTube 節點無回應');
  const data = await res.json();
  const hlsUrl = data?.streamingPlaylists?.[0]?.playlistUrl;
  if (hlsUrl) return { type: 'hls', src: hlsUrl };
  const mp4Url = data?.files?.[0]?.fileUrl;
  if (mp4Url) return { type: 'mp4', src: mp4Url };
  throw new Error('無直連串流');
}

/* ---------------- 3. INTERNET ARCHIVE (100% AD-FREE MP4, MULTI-FILE EPISODES) ---------------- */
async function searchInternetArchive(query) {
  const cleanTerm = String(query || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const qExpr = cleanTerm
    ? `(${cleanTerm}) AND mediatype:(movies)`
    : `(AI short film OR animation) AND mediatype:(movies)`;

  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(qExpr)}` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=description&fl[]=year&rows=8&page=1&output=json`;

  try {
    const res = await fetchWithTimeout(url, 5500);
    if (!res.ok) return [];
    const data = await res.json();
    const docs = data?.response?.docs || [];

    return docs
      .filter((doc) => doc.identifier && doc.title)
      .slice(0, 6)
      .map((doc) => {
        const id = doc.identifier;
        const creator = Array.isArray(doc.creator)
          ? doc.creator[0]
          : doc.creator || 'Internet Archive';
        const desc = Array.isArray(doc.description)
          ? doc.description[0]
          : doc.description || '開源典藏影片，支援 100% 無廣告直連 MP4 串流。';
        const ep = {
          ep: 1,
          title: String(doc.title).slice(0, 60),
          shortLabel: '第 1 集',
          duration: doc.year ? String(doc.year) : 'MP4',
          type: 'archive',
          archiveId: id,
          src: `https://archive.org/details/${encodeURIComponent(id)}`
        };
        return {
          id: `ia-${id}`,
          title: String(doc.title).slice(0, 72),
          creator: String(creator).slice(0, 40),
          genre: '微電影',
          aiModel: 'Archive 開源',
          adFree: true,
          sourceType: 'archive',
          sourceLabel: 'Archive 100% 無廣告',
          statusText: '無廣告直連 MP4',
          isLandscapeThumb: true,
          poster: `https://archive.org/services/img/${encodeURIComponent(id)}`,
          description: String(desc).replace(/<[^>]*>/g, '').slice(0, 160),
          archiveMeta: { id, expanded: false },
          episodes: [ep],
          lines: [
            {
              id: 'ia-mp4',
              name: 'Archive 無廣告直連 (MP4)',
              adFree: true,
              episodes: [ep]
            }
          ]
        };
      });
  } catch {
    return [];
  }
}

// Expand Internet Archive item into all playable MP4/WebM files (if a collection has multiple episodes!)
export async function expandArchiveItem(drama) {
  if (!drama?.archiveMeta?.id || drama.archiveMeta.expanded) return drama;
  const id = drama.archiveMeta.id;
  try {
    const res = await fetchWithTimeout(
      `https://archive.org/metadata/${encodeURIComponent(id)}`,
      6000
    );
    if (!res.ok) return drama;
    const data = await res.json();
    const files = Array.isArray(data.files) ? data.files : [];
    const videos = files
      .filter(
        (f) =>
          f.name &&
          (f.name.toLowerCase().endsWith('.mp4') || f.name.toLowerCase().endsWith('.webm')) &&
          !f.name.includes('_thumb')
      )
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    // Deduplicate derivative vs original with same base stem
    const byStem = new Map();
    for (const f of videos) {
      const stem = f.name.replace(/\.(mp4|webm)$/i, '').replace(/\.ia$/, '');
      if (!byStem.has(stem) || f.source === 'derivative') {
        byStem.set(stem, f);
      }
    }

    const picked = Array.from(byStem.values());
    if (picked.length > 0) {
      const eps = picked.map((f, idx) => ({
        ep: idx + 1,
        title: f.title || f.name.replace(/\.(mp4|webm)$/i, ''),
        shortLabel: `第 ${idx + 1} 集`,
        duration: f.length ? formatSec(Number(f.length)) : 'MP4',
        type: 'mp4',
        src: `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(f.name)}`
      }));
      drama.episodes = eps;
      drama.statusText = eps.length > 1 ? `共 ${eps.length} 集無廣告 MP4` : '無廣告直連 MP4';
      drama.lines = [
        {
          id: 'ia-mp4',
          name: `Archive 無廣告直連（${eps.length} 集）`,
          adFree: true,
          episodes: eps
        }
      ];
    }
    drama.archiveMeta.expanded = true;
  } catch {
    drama.archiveMeta.expanded = true;
  }
  return drama;
}

export async function resolveArchiveMp4(identifier) {
  const res = await fetchWithTimeout(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
    6000
  );
  if (!res.ok) throw new Error('無法讀取 Archive 影片資訊');
  const data = await res.json();
  const files = Array.isArray(data.files) ? data.files : [];
  const mp4 =
    files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp4') && f.source === 'derivative') ||
    files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp4')) ||
    files.find((f) => f.name && f.name.toLowerCase().endsWith('.webm'));
  if (!mp4) throw new Error('此開源項目未提供瀏覽器相容的 MP4/WebM 串流');
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(mp4.name)}`;
}

/* ---------------- 4. YOUTUBE (SECONDARY SOURCE) ---------------- */
async function searchYouTubeWithApiKey(query, apiKey) {
  const q = query.includes('AI') || query.includes('ai') ? query : `${query} AI短劇`;
  const endpoint = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=8&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(endpoint, 5000);
  if (!res.ok) throw new Error(`YouTube API HTTP ${res.status}`);
  const data = await res.json();
  return (data.items || [])
    .filter((item) => item.id?.videoId)
    .map((item) => {
      const vid = item.id.videoId;
      const snip = item.snippet || {};
      const ep = {
        ep: 1,
        title: snip.title || '完整播放',
        shortLabel: '正片',
        duration: 'YouTube',
        type: 'youtube',
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`
      };
      return {
        id: `yt-${vid}`,
        title: snip.title || 'AI 短劇影片',
        creator: snip.channelTitle || 'YouTube 創作者',
        genre: '公開搜尋',
        aiModel: 'YouTube',
        adFree: false,
        sourceType: 'youtube',
        sourceLabel: 'YouTube 檢索',
        statusText: '單片／合集',
        isLandscapeThumb: true,
        poster:
          snip.thumbnails?.high?.url ||
          snip.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        description: snip.description || '透過 YouTube 公開搜尋取得的 AI 短劇。',
        episodes: [ep],
        lines: [{ id: 'yt-main', name: 'YouTube 無 Cookie 嵌入', adFree: false, episodes: [ep] }]
      };
    });
}

async function searchYouTubeViaPiped(query) {
  const q = query.includes('AI') || query.includes('ai') ? query : `${query} AI短劇`;
  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetchWithTimeout(
        `${base}/search?q=${encodeURIComponent(q)}&filter=videos`,
        4000
      );
      if (!res.ok) continue;
      const data = await res.json();
      const items = (data.items || []).filter((it) => it.type === 'stream' && it.url);
      if (items.length === 0) continue;

      return items.slice(0, 6).map((it) => {
        const match = String(it.url).match(/v=([^&]+)/);
        const vid = match ? match[1] : it.url.split('/').pop();
        const ep = {
          ep: 1,
          title: it.title || '播放影片',
          shortLabel: '正片',
          duration: formatSec(it.duration),
          type: 'youtube',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`
        };
        return {
          id: `yt-${vid}`,
          title: it.title || 'AI 短劇影片',
          creator: it.uploaderName || 'YouTube 創作者',
          genre: '公開搜尋',
          aiModel: 'YouTube',
          adFree: false,
          sourceType: 'youtube',
          sourceLabel: 'YouTube 檢索',
          statusText: '單片／合集',
          isLandscapeThumb: true,
          poster: it.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          description: it.shortDescription || `${it.uploaderName || '創作者'} · 公開平台 AI 短劇`,
          episodes: [ep],
          lines: [{ id: 'yt-main', name: 'YouTube 無 Cookie 嵌入', adFree: false, episodes: [ep] }]
        };
      });
    } catch {
      // Try next mirror
    }
  }
  return [];
}

/* ---------------- LOCAL & HYBRID AGGREGATOR ---------------- */
export function searchLocalCatalog(dramas, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return dramas;
  const tokens = q.split(/\s+/).filter(Boolean);
  return dramas.filter((drama) => {
    const haystack = [
      drama.title,
      drama.creator,
      drama.genre,
      drama.aiModel,
      drama.description,
      ...(drama.tags || []),
      ...(drama.episodes || []).map((e) => e.title)
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  });
}

export async function runHybridSearch(query, localDramas, ytApiKey) {
  const localMatches = searchLocalCatalog(localDramas, query);

  const ytPromise =
    ytApiKey && ytApiKey.trim()
      ? searchYouTubeWithApiKey(query, ytApiKey.trim()).catch(() => searchYouTubeViaPiped(query))
      : searchYouTubeViaPiped(query);

  // Query Dailymotion, PeerTube, Internet Archive, and YouTube in parallel!
  const [dmRes, ptRes, iaRes, ytRes] = await Promise.allSettled([
    searchDailymotion(query),
    searchPeerTube(query),
    searchInternetArchive(query),
    ytPromise
  ]);

  const dmMatches = dmRes.status === 'fulfilled' ? dmRes.value : [];
  const ptMatches = ptRes.status === 'fulfilled' ? ptRes.value : [];
  const iaMatches = iaRes.status === 'fulfilled' ? iaRes.value : [];
  const ytMatches = ytRes.status === 'fulfilled' ? ytRes.value : [];

  return {
    localMatches,
    dailymotionMatches: dmMatches,
    peertubeMatches: ptMatches,
    archiveMatches: iaMatches,
    youtubeMatches: ytMatches,
    // Prioritize non-YouTube multi-episode & ad-free sources first!
    allMatches: [...localMatches, ...dmMatches, ...ptMatches, ...iaMatches, ...ytMatches]
  };
}

export function buildPlatformLaunchers(query) {
  const base = (query || '').trim();
  const zhQuery = base ? base : 'AI短劇';
  const enQuery = base ? `${base} AI short film` : 'AI short drama film';

  return [
    {
      name: 'Dailymotion 短劇庫',
      sub: '大量華語分集短劇與漫劇',
      url: `https://www.dailymotion.com/search/${encodeURIComponent(zhQuery)}/videos`
    },
    {
      name: 'PeerTube 無廣告影庫',
      sub: '開源零廣告獨立 AI 短片',
      url: `https://sepiasearch.org/search?search=${encodeURIComponent(enQuery)}`
    },
    {
      name: 'Bilibili AI 短劇',
      sub: '華語 AI 動畫與漫劇分集',
      url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(zhQuery)}`
    },
    {
      name: 'Vimeo 無廣告微電影',
      sub: '高質感 AI 電影創作',
      url: `https://vimeo.com/search?q=${encodeURIComponent(enQuery)}`
    }
  ];
}
