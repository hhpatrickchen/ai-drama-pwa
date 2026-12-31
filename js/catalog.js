export const GENRES = [
  '全部',
  '科幻',
  '古裝',
  '懸疑',
  '奇幻',
  '都市愛情',
  '末日',
  '微電影'
];

export const AI_MODELS = [
  '全部模型',
  'Sora',
  'Veo',
  '可靈 Kling',
  'Runway',
  '海螺 Hailuo',
  'Luma'
];

export const HOT_KEYWORDS = [
  'AI短劇',
  '古裝AI短劇',
  '科幻AI短片',
  'Sora短劇',
  '可靈短劇',
  '懸疑AI',
  '山海經AI',
  'AI animation'
];

// Curated showcase catalog with reliable 100% ad-free direct MP4 & HLS streams
export const BUILTIN_DRAMAS = [
  {
    id: 'cyber-rain-prism',
    title: '雨夜記憶稜鏡',
    creator: '微光 AI 影業',
    genre: '科幻',
    aiModel: 'Sora',
    tags: ['賽博龐克', '懸疑推理', 'Sora', 'Runway'],
    year: '2026',
    adFree: true,
    featured: true,
    poster: './assets/posters/cyber-rain.jpg',
    description:
      '2049 年永夜台北巷弄，記憶修復師沈硯拾獲一枚封存失蹤女孩最後三分鐘記憶的水晶稜鏡，每一次重播都改寫著現實的時間線。',
    episodes: [
      {
        ep: 1,
        title: '第 1 集 · 雨巷裡的第七枚稜鏡',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
      },
      {
        ep: 2,
        title: '第 2 集 · 無法刪除的殘影（HLS 串流）',
        duration: '01:25',
        type: 'hls',
        src: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
      },
      {
        ep: 3,
        title: '第 3 集 · 霓虹橋下的記憶交易',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'
      },
      {
        ep: 4,
        title: '第 4 集 · 黎明前的零點重啟',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4'
      }
    ]
  },
  {
    id: 'ink-dynasty-sword',
    title: '墨染長安劍',
    creator: '青墨生成工作室',
    genre: '古裝',
    aiModel: '可靈 Kling',
    tags: ['仙俠', '武俠', '可靈 Kling', '水墨美學'],
    year: '2026',
    adFree: true,
    poster: './assets/posters/ink-dynasty.jpg',
    description:
      '雲霧千里的古樓石橋上，失憶女劍客蘇清辭手握半截殘劍，在花落之前必須找出藏在長安畫卷中的千年機關秘密。',
    episodes: [
      {
        ep: 1,
        title: '第 1 集 · 斷橋飛花見故人',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4'
      },
      {
        ep: 2,
        title: '第 2 集 · 雲海閣的密信',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4'
      },
      {
        ep: 3,
        title: '第 3 集 · 墨劍歸心',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
      }
    ]
  },
  {
    id: 'orbital-zero-greenhouse',
    title: '零號軌道溫室',
    creator: '星嶼影像實驗室',
    genre: '科幻',
    aiModel: 'Veo',
    tags: ['硬科幻', '治癒', '太空', 'Veo'],
    year: '2026',
    adFree: true,
    poster: './assets/posters/orbital-zero.jpg',
    description:
      '在距離地球四百公里的廢棄生態站裡，留守太空人守護著最後一株會隨日蝕開花的植物，直到一則來自三十年前的無線電訊號響起。',
    episodes: [
      {
        ep: 1,
        title: '第 1 集 · 日蝕前的氧氣讀數',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'
      },
      {
        ep: 2,
        title: '第 2 集 · 來自地球的延遲回音',
        duration: '01:25',
        type: 'hls',
        src: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
      },
      {
        ep: 3,
        title: '第 3 集 · 軌道上的第一場雨',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4'
      }
    ]
  },
  {
    id: 'midnight-clockwork-hotel',
    title: '午夜鐘擺飯店',
    creator: '黑膠視覺 AI',
    genre: '懸疑',
    aiModel: 'Runway',
    tags: ['密室推理', '時間循環', 'Runway', '復古'],
    year: '2026',
    adFree: true,
    poster: './assets/posters/clockwork-hotel.jpg',
    description:
      '每逢午夜十二點，大廳水晶吊燈便會倒轉十分鐘。偵探林若霜手持 404 號房的黃銅鑰匙，試圖在最後一次鐘響前揭開失蹤房客的真相。',
    episodes: [
      {
        ep: 1,
        title: '第 1 集 · 404 號房的黃銅鑰匙',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4'
      },
      {
        ep: 2,
        title: '第 2 集 · 霧氣裡的第二個影子',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
      },
      {
        ep: 3,
        title: '第 3 集 · 停止擺動的時鐘',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4'
      }
    ]
  },
  {
    id: 'autumn-gingko-cafe',
    title: '銀杏雨的十點半',
    creator: '慢拍物語 AI',
    genre: '都市愛情',
    aiModel: '海螺 Hailuo',
    tags: ['都市治癒', '雙向奔赴', '海螺 Hailuo', '微電影'],
    year: '2026',
    adFree: true,
    poster: './assets/posters/autumn-cafe.jpg',
    description:
      '每逢秋雨的晚間十點半，街角咖啡館窗邊總會留下兩杯熱拿鐵與一張未署名的速寫。兩個錯位時空的靈魂，透過一張舊餐巾紙展開跨年對話。',
    episodes: [
      {
        ep: 1,
        title: '第 1 集 · 靠窗的第二杯拿鐵',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4'
      },
      {
        ep: 2,
        title: '第 2 集 · 銀杏葉背面的日期',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'
      },
      {
        ep: 3,
        title: '第 3 集 · 晴天再遇見你',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4'
      }
    ]
  },
  {
    id: 'bronze-desert-guardian',
    title: '沙海青銅巨神',
    creator: '荒原紀元製作',
    genre: '奇幻',
    aiModel: 'Luma',
    tags: ['奇幻冒險', '機甲', '末日', 'Luma'],
    year: '2026',
    adFree: true,
    poster: './assets/posters/desert-mech.jpg',
    description:
      '在無盡金沙掩埋的古老星域，少年提燈者喚醒沉睡千年的青銅巨像，展開一場橫越流沙與風暴的尋找綠洲之旅。',
    episodes: [
      {
        ep: 1,
        title: '第 1 集 · 沙丘下的心跳聲',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'
      },
      {
        ep: 2,
        title: '第 2 集 · 喚醒青銅眼眸',
        duration: '01:25',
        type: 'hls',
        src: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
      },
      {
        ep: 3,
        title: '第 3 集 · 風暴盡頭的星圖',
        duration: '01:00',
        type: 'mp4',
        src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4'
      }
    ]
  }
];
