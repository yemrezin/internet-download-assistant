import { MediaClassifier } from './MediaClassifier.js';

/**
 * Self-contained page-world (MAIN) extractor executed inside the YouTube tab
 * so same-origin InnerTube requests carry YouTube's exact origin and visitor context.
 * @param {string} videoId
 */
async function extractYouTubePlayerInPageWorld(videoId) {
  const pickMetadataFromPage = () => {
    try {
      const moviePlayer = document.getElementById('movie_player');
      const liveResp =
        moviePlayer && typeof moviePlayer.getPlayerResponse === 'function'
          ? moviePlayer.getPlayerResponse()
          : null;
      if (liveResp && liveResp.videoDetails && liveResp.videoDetails.videoId === videoId) {
        return liveResp;
      }
      const initResp = window.ytInitialPlayerResponse;
      if (initResp && initResp.videoDetails && initResp.videoDetails.videoId === videoId) {
        return initResp;
      }
    } catch {
      // Ignore page access issues
    }
    return null;
  };

  let hl = ((document.documentElement && document.documentElement.lang) || 'tr').split('-')[0] || 'tr';
  let gl = 'TR';
  try {
    const cfg = window.ytcfg && window.ytcfg.data_ ? window.ytcfg.data_ : null;
    if (cfg) {
      hl = (cfg.HL || hl).split('-')[0] || 'tr';
      gl = cfg.GL || gl;
    }
  } catch {
    // Ignore
  }

  const pageResp = pickMetadataFromPage();
  const endpoint =
    location.hostname.endsWith('youtube.com') || location.hostname.endsWith('youtube-nocookie.com')
      ? `${location.origin}/youtubei/v1/player?prettyPrint=false`
      : 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';

  // Priority 1: IOS_PRODUCER — exempt from YouTube GVS 3 MiB PO-Token HTTP 403 cutoff,
  // requires no JS signature deciphering, and delivers universal H.264 (avc1) up to 1080p60 + AAC (mp4a).
  // Fallbacks: IOS (live HLS / backup) and ANDROID. Never pass desktop WEB visitorData to mobile clients.
  const clients = [
    {
      id: '92',
      version: '0.147.945',
      credentials: 'omit',
      client: {
        clientName: 'IOS_PRODUCER',
        clientVersion: '0.147.945',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        hl,
        gl
      }
    },
    {
      id: '5',
      version: '21.26.4',
      credentials: 'omit',
      client: {
        clientName: 'IOS',
        clientVersion: '21.26.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        hl,
        gl
      }
    },
    {
      id: '3',
      version: '21.26.364',
      credentials: 'omit',
      client: {
        clientName: 'ANDROID',
        clientVersion: '21.26.364',
        androidSdkVersion: 30,
        osName: 'Android',
        osVersion: '11',
        hl,
        gl
      }
    }
  ];

  const hasDirectPlayableStreams = (resp) => {
    if (!resp || !resp.streamingData) return false;
    const sd = resp.streamingData;
    const adaptive = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : [];
    const formats = Array.isArray(sd.formats) ? sd.formats : [];
    return (
      adaptive.some((f) => Boolean(f && f.url)) ||
      formats.some((f) => Boolean(f && f.url)) ||
      Boolean(sd.hlsManifestUrl)
    );
  };

  let bestResponse = null;

  for (const cfg of clients) {
    try {
      const payload = {
        context: {
          client: cfg.client,
          ...(cfg.thirdParty ? { thirdParty: cfg.thirdParty } : {})
        },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: cfg.credentials,
        headers: {
          'Content-Type': 'application/json',
          'X-YouTube-Client-Name': cfg.id,
          'X-YouTube-Client-Version': cfg.version
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) continue;
      const data = await res.json();
      if (hasDirectPlayableStreams(data)) {
        bestResponse = data;
        break;
      }
    } catch {
      // Try next client profile
    }
  }

  if (!bestResponse && hasDirectPlayableStreams(pageResp)) {
    bestResponse = pageResp;
  }

  if (!bestResponse) {
    return {
      ok: false,
      error: 'YouTube akış verisi çözümlenemedi.'
    };
  }

  const rawDetails = bestResponse.videoDetails || (pageResp && pageResp.videoDetails) || { videoId };
  const localizedPageTitle =
    pageResp && pageResp.videoDetails && pageResp.videoDetails.videoId === videoId
      ? pageResp.videoDetails.title
      : '';
  const videoDetails = {
    ...rawDetails,
    title: localizedPageTitle || rawDetails.title || ''
  };
  const captions =
    (bestResponse.captions && bestResponse.captions.playerCaptionsTracklistRenderer) ||
    (pageResp && pageResp.captions && pageResp.captions.playerCaptionsTracklistRenderer) ||
    null;

  // Strip heavy unused fields before crossing IPC boundary
  const stripFormat = (f) => ({
    itag: f.itag,
    url: f.url || '',
    mimeType: f.mimeType || '',
    bitrate: f.bitrate || f.averageBitrate || 0,
    width: f.width || 0,
    height: f.height || 0,
    fps: f.fps || 0,
    qualityLabel: f.qualityLabel || '',
    audioQuality: f.audioQuality || '',
    contentLength: f.contentLength || '',
    approxDurationMs: f.approxDurationMs || '',
    audioTrack: f.audioTrack
      ? {
          id: f.audioTrack.id || '',
          displayName: f.audioTrack.displayName || '',
          audioIsDefault: Boolean(f.audioTrack.audioIsDefault)
        }
      : null
  });

  const sd = bestResponse.streamingData || {};

  return {
    ok: true,
    videoDetails: {
      videoId: videoDetails.videoId || videoId,
      title: videoDetails.title || '',
      author: videoDetails.author || '',
      lengthSeconds: videoDetails.lengthSeconds || '0',
      isLiveContent: Boolean(videoDetails.isLiveContent)
    },
    streamingData: {
      hlsManifestUrl: sd.hlsManifestUrl || '',
      formats: Array.isArray(sd.formats) ? sd.formats.filter((f) => f && f.url).map(stripFormat) : [],
      adaptiveFormats: Array.isArray(sd.adaptiveFormats)
        ? sd.adaptiveFormats.filter((f) => f && f.url).map(stripFormat)
        : []
    },
    captionTracks:
      captions && Array.isArray(captions.captionTracks)
        ? captions.captionTracks.map((c) => ({
            baseUrl: c.baseUrl || '',
            languageCode: c.languageCode || '',
            vssId: c.vssId || '',
            kind: c.kind || '',
            name:
              (c.name && c.name.simpleText) ||
              (c.name && Array.isArray(c.name.runs) && c.name.runs[0] && c.name.runs[0].text) ||
              c.languageCode ||
              'Altyazı'
          }))
        : []
  };
}

/**
 * YouTubeService
 * Single Responsibility: Extracts playable YouTube video, audio, live HLS, and subtitle tracks
 * and builds audio-muxed MP4 download descriptors for the active tab.
 */
export class YouTubeService {
  /**
   * @param {import('./StorageService.js').StorageService} storageService
   */
  constructor(storageService) {
    this.storageService = storageService;
    this.inFlightExtractions = new Map();
    this.extensionEnabled = true;
    this.initSettingsListener();
  }

  initSettingsListener() {
    if (this.storageService) {
      this.storageService
        .getSettings()
        .then((s) => {
          this.extensionEnabled = s.extensionEnabled !== false;
        })
        .catch(() => {});
    }

    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes) => {
        if (changes.extensionEnabled !== undefined) {
          this.extensionEnabled = changes.extensionEnabled.newValue !== false;
        }
      });
    }
  }

  /**
   * Checks whether a URL belongs to YouTube or googlevideo CDN
   * @param {string} url
   * @returns {boolean}
   */
  static isYouTubeDomain(url = '') {
    if (!url || typeof url !== 'string') return false;
    try {
      const host = new URL(url).hostname.toLowerCase();
      return (
        host === 'youtube.com' ||
        host.endsWith('.youtube.com') ||
        host === 'youtu.be' ||
        host.endsWith('.youtu.be') ||
        host === 'youtube-nocookie.com' ||
        host.endsWith('.youtube-nocookie.com') ||
        host === 'googlevideo.com' ||
        host.endsWith('.googlevideo.com')
      );
    } catch {
      return false;
    }
  }

  /**
   * Extracts the 11-character YouTube video ID from watch, shorts, embed, live, or youtu.be URLs
   * @param {string} url
   * @returns {string|null}
   */
  static extractVideoId(url = '') {
    if (!url || typeof url !== 'string') return null;
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();

      let candidate = null;
      if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
        candidate = parsed.pathname.split('/').filter(Boolean)[0] || null;
      } else if (
        host === 'youtube.com' ||
        host.endsWith('.youtube.com') ||
        host === 'youtube-nocookie.com' ||
        host.endsWith('.youtube-nocookie.com')
      ) {
        if (parsed.pathname === '/watch') {
          candidate = parsed.searchParams.get('v');
        } else {
          const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
          if (match) candidate = match[1];
        }
      }

      return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
    } catch {
      return null;
    }
  }

  /**
   * Normalizes a YouTube timedtext URL to output WebVTT format
   * @param {string} rawUrl
   * @returns {string}
   */
  static normalizeCaptionUrl(rawUrl = '') {
    if (!rawUrl) return '';
    try {
      const u = new URL(rawUrl, 'https://www.youtube.com');
      u.searchParams.set('fmt', 'vtt');
      return u.toString();
    } catch {
      return rawUrl;
    }
  }

  /**
   * Estimates byte length of a format when contentLength is missing
   */
  static estimateFormatSize(format, durationSec = 0) {
    const explicit = parseInt(format.contentLength, 10);
    if (explicit > 0) return explicit;
    const dur =
      durationSec > 0
        ? durationSec
        : format.approxDurationMs
          ? Math.round(parseInt(format.approxDurationMs, 10) / 1000)
          : 0;
    if (dur > 0 && format.bitrate > 0) {
      return Math.round((format.bitrate / 8) * dur);
    }
    return 0;
  }

  /**
   * Formats resolution tier cleanly for UI badges
   */
  static formatResolutionLabel(height, fps = 0, rawLabel = '') {
    const suffix60 = fps >= 50 ? '60' : '';
    if (height >= 2160) return `2160p${suffix60} 4K`;
    if (height >= 1440) return `1440p${suffix60} 2K`;
    if (height >= 1080) return suffix60 ? '1080p60 Full HD' : '1080p Full HD';
    if (height >= 720) return suffix60 ? '720p60 HD' : '720p HD';
    if (height >= 480) return '480p';
    if (height >= 360) return '360p';
    if (height >= 240) return '240p';
    if (height > 0) return `${height}p`;
    return rawLabel || 'HD';
  }

  /**
   * Selects the optimal stereo AAC (audio/mp4) stream for muxing and standalone M4A download
   */
  static selectBestMp4Audio(adaptiveFormats = []) {
    const mp4Audios = adaptiveFormats.filter(
      (f) => f && f.url && typeof f.mimeType === 'string' && f.mimeType.toLowerCase().startsWith('audio/mp4')
    );
    if (mp4Audios.length === 0) return null;

    const scoreAudio = (f) => {
      let score = 0;
      // Prefer default language track on multi-audio videos
      if (!f.audioTrack || f.audioTrack.audioIsDefault) score += 1000000;
      // Prefer standard stereo AAC-LC itag 140 (~128kbps) for universal player compatibility
      if (f.itag === 140) score += 500000;
      else if (f.mimeType.includes('mp4a.40.2')) score += 300000;
      else if (f.itag === 139 || f.mimeType.includes('mp4a.40.5')) score += 100000;
      score += Math.min(250000, f.bitrate || 0);
      return score;
    };

    return [...mp4Audios].sort((a, b) => scoreAudio(b) - scoreAudio(a))[0];
  }

  /**
   * Converts extracted player data into structured media items for Popup & Quick Download
   * @param {Object} extracted
   * @param {string} pageUrl
   * @returns {Array<Object>}
   */
  static buildMediaItems(extracted, pageUrl = '') {
    if (!extracted || !extracted.ok || !extracted.streamingData) return [];

    const videoId = extracted.videoDetails?.videoId || YouTubeService.extractVideoId(pageUrl) || 'youtube';
    const rawTitle = (extracted.videoDetails?.title || 'YouTube Video').trim();
    const duration = parseInt(extracted.videoDetails?.lengthSeconds, 10) || 0;
    const isLive = Boolean(extracted.videoDetails?.isLiveContent);
    const sd = extracted.streamingData;
    const items = [];

    // 1. Live stream HLS support
    if (isLive && sd.hlsManifestUrl) {
      items.push({
        id: `yt_${videoId}_live_hls`,
        youtubeVideoId: videoId,
        ytExtractorVersion: 2,
        url: sd.hlsManifestUrl,
        title: `${rawTitle} [Canlı Yayın]`,
        format: 'M3U8',
        mimeType: 'application/vnd.apple.mpegurl',
        quality: '1080p Canlı',
        size: 0,
        sizeFormatted: 'Canlı Akış',
        duration: 0,
        pageUrl,
        referer: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
        isDefaultQuickDownload: true,
        source: 'youtube'
      });
      return items;
    }

    const adaptive = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : [];
    const progressive = Array.isArray(sd.formats) ? sd.formats : [];
    const bestAudio = YouTubeService.selectBestMp4Audio(adaptive);
    const audioSize = bestAudio ? YouTubeService.estimateFormatSize(bestAudio, duration) : 0;

    // 2. Adaptive MP4 Video streams (paired with bestAudio for lossless fMP4 muxing)
    const mp4Videos = adaptive.filter(
      (f) =>
        f &&
        f.url &&
        typeof f.mimeType === 'string' &&
        f.mimeType.toLowerCase().startsWith('video/mp4') &&
        (f.height >= 240 || (f.height > 0 && adaptive.length <= 4))
    );

    // Group by normalized vertical resolution tier and pick optimal codec/fps per tier
    const tierMap = new Map();
    const resolveTierKey = (f) => {
      const h = f.height || 0;
      if (h >= 2160) return 2160;
      if (h >= 1440) return 1440;
      if (h >= 1080) return 1080;
      if (h >= 720) return 720;
      if (h >= 480) return 480;
      if (h >= 360) return 360;
      if (h >= 240) return 240;
      return h;
    };

    const scoreVideoInTier = (f, tier) => {
      let score = 0;
      const mime = (f.mimeType || '').toLowerCase();
      // For <=1080p, strongly prefer H.264 (avc1) for 100% universal hardware/player support;
      // for 1440p/4K, av01 MP4 is YouTube's standard MP4 high-res delivery codec.
      if (tier <= 1080) {
        if (mime.includes('avc1')) score += 10000000;
        else if (mime.includes('av01')) score += 5000000;
      } else {
        if (mime.includes('avc1')) score += 10000000;
        else if (mime.includes('av01')) score += 9000000;
      }
      if ((f.fps || 0) >= 50) score += 1000000;
      score += Math.round((f.bitrate || 0) / 1000);
      return score;
    };

    for (const v of mp4Videos) {
      const tier = resolveTierKey(v);
      const existing = tierMap.get(tier);
      if (!existing || scoreVideoInTier(v, tier) > scoreVideoInTier(existing, tier)) {
        tierMap.set(tier, v);
      }
    }

    const sortedTiers = Array.from(tierMap.keys()).sort((a, b) => b - a);

    // Determine best default quick-download tier (prefer 1080p Full HD, else highest <= 1080p, else highest)
    const defaultQuickTier =
      sortedTiers.find((t) => t === 1080) ||
      sortedTiers.find((t) => t <= 1080) ||
      sortedTiers[0] ||
      null;

    for (const tier of sortedTiers) {
      const v = tierMap.get(tier);
      const videoSize = YouTubeService.estimateFormatSize(v, duration);
      const totalSize = videoSize > 0 ? videoSize + audioSize : 0;
      const qualityLabel = YouTubeService.formatResolutionLabel(tier, v.fps, v.qualityLabel);

      items.push({
        id: `yt_${videoId}_${v.itag}`,
        youtubeVideoId: videoId,
        ytExtractorVersion: 2,
        isYouTubeStream: true,
        url: v.url,
        videoSize,
        audioUrl: bestAudio ? bestAudio.url : '',
        audioSize: bestAudio ? audioSize : 0,
        title: rawTitle,
        format: 'MP4',
        mimeType: 'video/mp4',
        quality: qualityLabel,
        height: tier,
        size: totalSize,
        sizeFormatted: MediaClassifier.formatBytes(totalSize),
        duration,
        pageUrl: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
        referer: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
        isDefaultQuickDownload: tier === defaultQuickTier,
        source: 'youtube'
      });
    }

    // Fallback: Progressive muxed formats if adaptive video/mp4 was empty
    if (items.length === 0 && progressive.length > 0) {
      const sortedProg = [...progressive].sort((a, b) => (b.height || 0) - (a.height || 0));
      sortedProg.forEach((p, idx) => {
        const size = YouTubeService.estimateFormatSize(p, duration);
        const qualityLabel = YouTubeService.formatResolutionLabel(p.height || 360, p.fps, p.qualityLabel);
        items.push({
          id: `yt_${videoId}_prog_${p.itag}`,
          youtubeVideoId: videoId,
          ytExtractorVersion: 2,
          isYouTubeStream: true,
          url: p.url,
          videoSize: size,
          audioUrl: '',
          audioSize: 0,
          title: rawTitle,
          format: 'MP4',
          mimeType: 'video/mp4',
          quality: qualityLabel,
          height: p.height || 360,
          size,
          sizeFormatted: MediaClassifier.formatBytes(size),
          duration,
          pageUrl: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
          referer: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
          isDefaultQuickDownload: idx === 0,
          source: 'youtube'
        });
      });
    }

    // 3. Standalone Audio (M4A)
    if (bestAudio) {
      const kbps = bestAudio.bitrate ? `${Math.round(bestAudio.bitrate / 1000)} kbps AAC` : '128 kbps AAC';
      items.push({
        id: `yt_${videoId}_audio_${bestAudio.itag}`,
        youtubeVideoId: videoId,
        ytExtractorVersion: 2,
        isYouTubeStream: true,
        isAudio: true,
        url: bestAudio.url,
        videoSize: audioSize,
        audioUrl: '',
        audioSize: 0,
        title: `${rawTitle} (Ses)`,
        format: 'M4A',
        mimeType: 'audio/mp4',
        quality: kbps,
        size: audioSize,
        sizeFormatted: MediaClassifier.formatBytes(audioSize),
        duration,
        pageUrl: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
        referer: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
        source: 'youtube'
      });
    }

    // 4. Subtitles / Captions (prioritize Turkish, English, and manual tracks, capped cleanly)
    const captions = Array.isArray(extracted.captionTracks) ? extracted.captionTracks : [];
    if (captions.length > 0) {
      const scoreCaption = (c) => {
        let s = 0;
        const lang = (c.languageCode || '').toLowerCase();
        if (lang.startsWith('tr')) s += 1000;
        else if (lang.startsWith('en')) s += 800;
        if (c.kind !== 'asr') s += 200; // Prefer human-authored over auto-generated
        return s;
      };

      const selectedCaptions = [...captions].sort((a, b) => scoreCaption(b) - scoreCaption(a)).slice(0, 4);
      for (const cap of selectedCaptions) {
        const vttUrl = YouTubeService.normalizeCaptionUrl(cap.baseUrl);
        if (!vttUrl) continue;
        const cleanLang = cap.name || (cap.languageCode || 'SUB').toUpperCase();
        const safeSubKey = (cap.vssId || cap.languageCode || 'sub').replace(/[^a-zA-Z0-9_-]/g, '');
        items.push({
          id: `yt_${videoId}_sub_${safeSubKey}`,
          youtubeVideoId: videoId,
          ytExtractorVersion: 2,
          isYouTubeStream: true,
          isSubtitle: true,
          url: vttUrl,
          title: `${rawTitle} - [${cleanLang}] Altyazı`,
          format: 'VTT',
          mimeType: 'text/vtt',
          quality: 'VTT',
          size: 0,
          sizeFormatted: 'Metin',
          pageUrl: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
          referer: pageUrl || `https://www.youtube.com/watch?v=${videoId}`,
          source: 'youtube'
        });
      }
    }

    return items;
  }

  /**
   * Executes InnerTube extraction inside the target YouTube tab (MAIN world first, content-script fallback)
   * @param {number} tabId
   * @param {string} videoId
   * @returns {Promise<Object|null>}
   */
  async fetchPlayerDataFromTab(tabId, videoId) {
    // Strategy 1: Execute directly in MAIN world via chrome.scripting for authentic YouTube origin
    if (typeof chrome !== 'undefined' && chrome.scripting && typeof chrome.scripting.executeScript === 'function') {
      try {
        const injectionResults = await chrome.scripting.executeScript({
          target: { tabId },
          world: 'MAIN',
          func: extractYouTubePlayerInPageWorld,
          args: [videoId]
        });
        const first = Array.isArray(injectionResults) && injectionResults[0] ? injectionResults[0].result : null;
        if (first && first.ok) {
          return first;
        }
      } catch {
        // Fallback if world: 'MAIN' is unsupported (e.g. older Safari) or tab frame is transitional
      }
    }

    // Strategy 2: Ask content script on the YouTube page to perform same-origin fetch
    if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.sendMessage === 'function') {
      try {
        const contentRes = await chrome.tabs.sendMessage(tabId, {
          type: 'EXTRACT_YOUTUBE_IN_CONTENT',
          videoId
        });
        if (contentRes && contentRes.ok) {
          return contentRes;
        }
      } catch {
        // Ignore if content script not ready
      }
    }

    return null;
  }

  /**
   * Extracts YouTube streams for a tab and saves them atomically in StorageService
   * @param {number} tabId
   * @param {string} pageUrl
   * @param {Object} [options]
   * @param {boolean} [options.forceRefresh=false]
   * @returns {Promise<Array<Object>>}
   */
  async extractAndRegisterForTab(tabId, pageUrl, { forceRefresh = false } = {}) {
    if (!this.extensionEnabled) return [];
    if (!tabId || tabId < 0) return [];

    let effectiveUrl = pageUrl;
    if (!effectiveUrl && typeof chrome !== 'undefined' && chrome.tabs?.get) {
      try {
        const tab = await chrome.tabs.get(tabId);
        effectiveUrl = tab?.url || '';
      } catch {
        effectiveUrl = '';
      }
    }

    const videoId = YouTubeService.extractVideoId(effectiveUrl);
    if (!videoId) {
      // If user navigated to YouTube home/search page (no videoId), purge stale video entries from earlier navigation
      if (YouTubeService.isYouTubeDomain(effectiveUrl) && this.storageService) {
        const existing = await this.storageService.getTabMedia(tabId);
        const nonYt = existing.filter((m) => !m.youtubeVideoId);
        if (nonYt.length !== existing.length) {
          await this.storageService.saveTabMedia(tabId, nonYt);
        }
      }
      return [];
    }

    if (!forceRefresh && this.storageService) {
      const existing = await this.storageService.getTabMedia(tabId);
      const matching = existing.filter((m) => m.youtubeVideoId === videoId && m.ytExtractorVersion === 2);
      if (matching.length > 0) {
        // Purge any stale items from a previous YouTube videoId or older extractor schema
        if (matching.length !== existing.length) {
          const cleaned = existing.filter(
            (m) => !m.youtubeVideoId || (m.youtubeVideoId === videoId && m.ytExtractorVersion === 2)
          );
          await this.storageService.saveTabMedia(tabId, cleaned);
        }
        return matching;
      }
    }

    const lockKey = `${tabId}:${videoId}`;
    if (this.inFlightExtractions.has(lockKey)) {
      return await this.inFlightExtractions.get(lockKey);
    }

    const extractionPromise = (async () => {
      try {
        const extracted = await this.fetchPlayerDataFromTab(tabId, videoId);
        const items = YouTubeService.buildMediaItems(extracted, effectiveUrl);
        if (items.length > 0 && this.storageService) {
          const existing = await this.storageService.getTabMedia(tabId);
          // Remove any items belonging to previous YouTube videos on this SPA tab
          const nonYouTubeItems = existing.filter((m) => !m.youtubeVideoId && !YouTubeService.isYouTubeDomain(m.url));
          const now = Date.now();
          items.forEach((item, index) => {
            item.timestamp = now - index;
          });
          await this.storageService.saveTabMedia(tabId, [...items, ...nonYouTubeItems]);
        }
        return items;
      } catch (err) {
        console.warn('YouTubeService: extraction error:', err);
        return [];
      } finally {
        this.inFlightExtractions.delete(lockKey);
      }
    })();

    this.inFlightExtractions.set(lockKey, extractionPromise);
    return await extractionPromise;
  }
}
