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
  'AI漫剧',
  '悬疑短剧',
  '古装短剧',
  '科幻AI短片',
  'AI short film',
  'Sora',
  '动画短剧'
];

const MP4_POOL = [
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4'
];

const HLS_SAMPLE = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

function buildMultiLineEpisodes(chapterTitles, offset = 0) {
  const mp4Episodes = chapterTitles.map((name, idx) => ({
    ep: idx + 1,
    title: `第 ${idx + 1} 集 · ${name}`,
    shortLabel: `第 ${idx + 1} 集`,
    duration: idx % 3 === 0 ? '01:00' : idx % 3 === 1 ? '01:15' : '01:30',
    type: 'mp4',
    src: MP4_POOL[(idx + offset) % MP4_POOL.length]
  }));

  const hlsEpisodes = chapterTitles.map((name, idx) => ({
    ep: idx + 1,
    title: `第 ${idx + 1} 集 · ${name}`,
    shortLabel: `第 ${idx + 1} 集`,
    duration: '01:25',
    type: 'hls',
    src: HLS_SAMPLE
  }));

  return {
    episodes: mp4Episodes,
    lines: [
      { id: 'mp4-fast', name: '無廣告極速線路 (MP4)', adFree: true, episodes: mp4Episodes },
      { id: 'hls-hd', name: '高清自適應線路 (HLS)', adFree: true, episodes: hlsEpisodes }
    ]
  };
}

// Curated showcase dramas with full episode counts (12–24 eps) & multi-line ad-free streams
export const BUILTIN_DRAMAS = [
  {
    id: 'cyber-rain-prism',
    title: '雨夜記憶稜鏡',
    creator: '微光 AI 影業',
    genre: '科幻',
    aiModel: 'Sora',
    tags: ['賽博龐克', '懸疑推理', 'Sora', 'Runway'],
    year: '2026',
    statusText: '全 24 集完結',
    adFree: true,
    featured: true,
    sourceType: 'local',
    sourceLabel: '站內無廣告直連',
    poster: './assets/posters/cyber-rain.jpg',
    description:
      '2049 年永夜台北巷弄，記憶修復師沈硯拾獲一枚封存失蹤女孩最後三分鐘記憶的水晶稜鏡。隨著每集回溯一個碎片，隱藏在霓虹雨幕背後的記憶交易帝國逐步浮出水面。',
    ...buildMultiLineEpisodes([
      '雨巷裡的第七枚稜鏡',
      '無法刪除的殘影',
      '霓虹橋下的記憶交易',
      '失蹤女孩的倒影',
      '零點三分的時間裂縫',
      '黑市修復師的警告',
      '雙重記憶的共振',
      '九號列車的空座位',
      '被竄改的監視錄影',
      '雨水裡的摩斯電碼',
      '地下檔案庫潛入',
      '記憶清道夫現身',
      '第一段偽造的童年',
      '玻璃溫室的秘密訊號',
      '沈硯自己的空白三年',
      '稜鏡核心的密碼鎖',
      '午夜碼頭的雙面線人',
      '逆流而上的時間殘響',
      '真相藏在第三幀畫面',
      '記憶塔頂樓對峙',
      '強制覆寫倒數計時',
      '在雨停之前醒來',
      '最後一次回溯選擇',
      '黎明前的零點重啟'
    ], 0)
  },
  {
    id: 'ink-dynasty-sword',
    title: '墨染長安劍',
    creator: '青墨生成工作室',
    genre: '古裝',
    aiModel: '可靈 Kling',
    tags: ['仙俠', '武俠', '可靈 Kling', '水墨美學'],
    year: '2026',
    statusText: '全 18 集完結',
    adFree: true,
    sourceType: 'local',
    sourceLabel: '站內無廣告直連',
    poster: './assets/posters/ink-dynasty.jpg',
    description:
      '雲霧千里的古樓石橋上，失憶女劍客蘇清辭手握半截殘劍，為了找回被封入水墨畫卷的師門秘密，孤身闖入長安十二坊與雲海閣。',
    ...buildMultiLineEpisodes([
      '斷橋飛花見故人',
      '雲海閣的密信',
      '長安夜雨藏劍聲',
      '半卷山河圖',
      '朱雀坊的機關茶樓',
      '白衣書生的真實身分',
      '千年墨龍甦醒',
      '寒潭底的斷劍銘文',
      '九重石階試劍陣',
      '月下對弈賭生死',
      '被抹去的師門舊事',
      '紅綢燈影迷魂陣',
      '畫中人的低語',
      '鐵馬冰河入夢來',
      '雲海閣主現真身',
      '一劍破墨霧',
      '石橋重逢舊約',
      '墨劍歸心天下明'
    ], 1)
  },
  {
    id: 'orbital-zero-greenhouse',
    title: '零號軌道溫室',
    creator: '星嶼影像實驗室',
    genre: '科幻',
    aiModel: 'Veo',
    tags: ['硬科幻', '治癒', '太空', 'Veo'],
    year: '2026',
    statusText: '全 12 集完結',
    adFree: true,
    sourceType: 'local',
    sourceLabel: '站內無廣告直連',
    poster: './assets/posters/orbital-zero.jpg',
    description:
      '在距離地球四百公里的廢棄生態站裡，留守太空人守護著最後一株會隨日蝕開花的植物，直到一則來自三十年前的無線電訊號打破靜默。',
    ...buildMultiLineEpisodes([
      '日蝕前的氧氣讀數',
      '來自地球的延遲回音',
      '休眠艙裡的舊日誌',
      '太陽風暴警報',
      '黃銅舷窗外的微光',
      'AI 艦載管家的秘密指令',
      '軌道偏移零點三度',
      '三十年後的返航座標',
      '最後一滴冷凝水',
      '日蝕全食的三分鐘',
      '綻放的星際花種',
      '軌道上的第一場雨'
    ], 2)
  },
  {
    id: 'midnight-clockwork-hotel',
    title: '午夜鐘擺飯店',
    creator: '黑膠視覺 AI',
    genre: '懸疑',
    aiModel: 'Runway',
    tags: ['密室推理', '時間循環', 'Runway', '復古'],
    year: '2026',
    statusText: '全 16 集完結',
    adFree: true,
    sourceType: 'local',
    sourceLabel: '站內無廣告直連',
    poster: './assets/posters/clockwork-hotel.jpg',
    description:
      '每逢午夜十二點，大廳水晶吊燈便會倒轉十分鐘。偵探林若霜手持 404 號房的黃銅鑰匙，在一次次時間循環裡拆解十六位房客的謊言。',
    ...buildMultiLineEpisodes([
      '404 號房的黃銅鑰匙',
      '霧氣裡的第二個影子',
      '倒轉十格的大廳鐘擺',
      '電梯停在不存在的十三樓',
      '侍應生口袋裡的船票',
      '鋼琴聲中斷的瞬間',
      '第二次午夜重啟',
      '失蹤的頂樓套房住客',
      '黑白地磚上的足跡密碼',
      '鏡子裡的反方向時間',
      '經理室的泛黃登記簿',
      '第三把萬能鑰匙',
      '所有人都在說謊',
      '停在 11:59 的懷錶',
      '鐘樓齒輪的真正主人',
      '走出循環的清晨'
    ], 3)
  },
  {
    id: 'autumn-gingko-cafe',
    title: '銀杏雨的十點半',
    creator: '慢拍物語 AI',
    genre: '都市愛情',
    aiModel: '海螺 Hailuo',
    tags: ['都市治癒', '雙向奔赴', '海螺 Hailuo', '微電影'],
    year: '2026',
    statusText: '全 12 集完結',
    adFree: true,
    sourceType: 'local',
    sourceLabel: '站內無廣告直連',
    poster: './assets/posters/autumn-cafe.jpg',
    description:
      '每逢秋雨的晚間十點半，街角咖啡館窗邊總會留下兩杯熱拿鐵與一張未署名的速寫。兩個錯位時空的靈魂，透過舊餐巾紙展開跨年對話。',
    ...buildMultiLineEpisodes([
      '靠窗的第二杯拿鐵',
      '銀杏葉背面的日期',
      '十點半的雨聲錄音',
      '未寄出的明信片',
      '畫冊裡少掉的第七頁',
      '同一個街角的兩種季節',
      '凌晨的末班電車',
      '咖啡館老闆的秘密抽屜',
      '錯位十年的約定',
      '最後一片金色落葉',
      '跨過雨幕看見你',
      '晴天再遇見你'
    ], 4)
  },
  {
    id: 'bronze-desert-guardian',
    title: '沙海青銅巨神',
    creator: '荒原紀元製作',
    genre: '奇幻',
    aiModel: 'Luma',
    tags: ['奇幻冒險', '機甲', '末日', 'Luma'],
    year: '2026',
    statusText: '全 16 集完結',
    adFree: true,
    sourceType: 'local',
    sourceLabel: '站內無廣告直連',
    poster: './assets/posters/desert-mech.jpg',
    description:
      '在無盡金沙掩埋的古老星域，少年提燈者喚醒沉睡千年的青銅巨像，展開一場橫越流沙遺跡與風暴之海的尋找綠洲之旅。',
    ...buildMultiLineEpisodes([
      '沙丘下的心跳聲',
      '喚醒青銅眼眸',
      '提燈者的古老星圖',
      '流沙之海的商隊遺跡',
      '日落時分的沙塵巨牆',
      '巨神掌心的符文爐',
      '地下古城的水脈',
      '追獵者的鋼鐵飛艇',
      '赤紅峽谷突圍戰',
      '沉默千年的戰士記憶',
      '星墜谷的能源核心',
      '沙暴裡的最後守望',
      '巨神再度起身',
      '劈開黑沙之門',
      '失落綠洲的微風',
      '新紀元的曙光'
    ], 0)
  }
];
