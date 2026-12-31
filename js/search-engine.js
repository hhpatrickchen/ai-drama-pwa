// Multi-source client-side AI short drama search engine (100% free, zero backend needed)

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

function fetchWithTimeout(url, timeoutMs = 4500) {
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

async function searchYouTubeWithApiKey(query, apiKey) {
  const q = query.includes('AI') || query.includes('ai') ? query : `${query} AI短劇`;
  const endpoint = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(endpoint, 5500);
  if (!res.ok) throw new Error(`YouTube API HTTP ${res.status}`);
  const data = await res.json();
  return (data.items || [])
    .filter((item) => item.id && item.id.videoId)
    .map((item) => {
      const vid = item.id.videoId;
      const snip = item.snippet || {};
      return {
        id: `yt-${vid}`,
        title: snip.title || 'AI 短劇影片',
        creator: snip.channelTitle || 'YouTube 創作者',
        genre: '公開搜尋',
        aiModel: 'YouTube',
        adFree: false,
        sourceLabel: 'YouTube 公開檢索',
        isLandscapeThumb: true,
        poster:
          snip.thumbnails?.high?.url ||
          snip.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        description: snip.description || '透過 YouTube 公開搜尋取得的 AI 短劇影片。',
        episodes: [
          {
            ep: 1,
            title: snip.title || '完整播放',
            duration: 'YouTube',
            type: 'youtube',
            src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`
          }
        ]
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

      return items.slice(0, 8).map((it) => {
        const match = String(it.url).match(/v=([^&]+)/);
        const vid = match ? match[1] : it.url.split('/').pop();
        return {
          id: `yt-${vid}`,
          title: it.title || 'AI 短劇影片',
          creator: it.uploaderName || 'YouTube 創作者',
          genre: '公開搜尋',
          aiModel: 'YouTube',
          adFree: false,
          sourceLabel: 'YouTube 公開檢索',
          isLandscapeThumb: true,
          poster: it.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          description: it.shortDescription || `${it.uploaderName || '創作者'} · 公開平台 AI 短劇`,
          episodes: [
            {
              ep: 1,
              title: it.title || '播放影片',
              duration: formatSec(it.duration),
              type: 'youtube',
              src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`
            }
          ]
        };
      });
    } catch {
      // Try next public mirror
    }
  }
  return [];
}

async function searchInternetArchive(query) {
  // Archive.org provides CORS-enabled open search & 100% ad-free direct MP4 streams
  const cleanTerm = query.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const qExpr = cleanTerm
    ? `(${cleanTerm}) AND mediatype:(movies)`
    : `(AI short film OR sci-fi animation) AND mediatype:(movies)`;

  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(qExpr)}` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=description&fl[]=year&rows=8&page=1&output=json`;

  try {
    const res = await fetchWithTimeout(url, 5000);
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
          : doc.creator || 'Internet Archive 創作者';
        const desc = Array.isArray(doc.description)
          ? doc.description[0]
          : doc.description || '公開開源免費影片，支援 100% 無廣告直連播放。';
        return {
          id: `ia-${id}`,
          title: String(doc.title).slice(0, 72),
          creator: String(creator).slice(0, 40),
          genre: '微電影',
          aiModel: '開源片庫',
          adFree: true,
          sourceLabel: 'Archive 無廣告直連',
          isLandscapeThumb: true,
          poster: `https://archive.org/services/img/${encodeURIComponent(id)}`,
          description: String(desc).replace(/<[^>]*>/g, '').slice(0, 140),
          episodes: [
            {
              ep: 1,
              title: String(doc.title).slice(0, 60),
              duration: doc.year ? String(doc.year) : '直連',
              type: 'archive',
              archiveId: id,
              src: `https://archive.org/details/${encodeURIComponent(id)}`
            }
          ]
        };
      });
  } catch {
    return [];
  }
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

  const onlinePromises = [searchInternetArchive(query)];
  if (ytApiKey && ytApiKey.trim()) {
    onlinePromises.unshift(
      searchYouTubeWithApiKey(query, ytApiKey.trim()).catch(() => searchYouTubeViaPiped(query))
    );
  } else {
    onlinePromises.unshift(searchYouTubeViaPiped(query));
  }

  const settled = await Promise.allSettled(onlinePromises);
  const ytResults = settled[0]?.status === 'fulfilled' ? settled[0].value : [];
  const archiveResults = settled[1]?.status === 'fulfilled' ? settled[1].value : [];

  return {
    localMatches,
    onlineMatches: [...ytResults, ...archiveResults]
  };
}

export function buildPlatformLaunchers(query) {
  const base = (query || '').trim();
  const zhQuery = base ? (base.includes('AI') ? base : `${base} AI短劇`) : 'AI短劇 全集';
  const enQuery = base ? `${base} AI short film` : 'AI short drama film';

  return [
    {
      name: 'YouTube AI 短劇',
      sub: '篩選最新上傳與合集',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(zhQuery)}&sp=CAI%253D`
    },
    {
      name: 'YouTube Shorts 直式',
      sub: '專搜直式短片版 AI 短劇',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${zhQuery} #shorts`)}`
    },
    {
      name: 'Bilibili AI 短劇',
      sub: '華語 AI 動畫與漫劇',
      url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(zhQuery)}`
    },
    {
      name: 'Vimeo 無廣告短片',
      sub: '高質感 AI 實驗微電影',
      url: `https://vimeo.com/search?q=${encodeURIComponent(enQuery)}`
    }
  ];
}
