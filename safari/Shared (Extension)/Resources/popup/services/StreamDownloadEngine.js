/**
 * StreamDownloadEngine
 * Single Responsibility: Downloads HLS/M3U8 segmented streams and YouTube adaptive fMP4 video+audio
 * streams concurrently, multiplexes audio/video via Mp4Muxer, and triggers browser downloads.
 */
class StreamDownloadEngine {
  constructor(concurrency = 6) {
    this.concurrency = concurrency;
    this.activeDownloads = new Map();
    this.isAborted = false;
    this.abortController = null;
  }

  abort() {
    this.isAborted = true;
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch {
        // Ignore abort errors
      }
    }
  }

  _resetAbortState() {
    this.isAborted = false;
    this.abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  }

  static resolveUrl(relative, base) {
    try {
      return new URL(relative, base).href;
    } catch {
      return relative;
    }
  }

  static formatMegabytes(bytes) {
    if (!bytes || bytes <= 0) return '0 MB';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(2)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  }

  static sanitizeFileBase(rawTitle = 'video', maxLen = 80) {
    let clean = (rawTitle || 'video')
      .trim()
      .replace(/\.(mp4|m4a|ts|m3u8|vtt|srt|txt)$/i, '')
      .replace(/[/\\?%*:|"<>]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length > maxLen) {
      clean = clean.substring(0, maxLen).trim();
    }
    return clean || 'video';
  }

  /**
   * Parses master playlist or detects media playlist directly
   * @param {string} url
   * @returns {Promise<{isMaster: boolean, bestStreamUrl: string, videoStreams: Array, audioTracks: Array}>}
   */
  static async parsePlaylist(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Çalma listesi alınamadı (HTTP ${resp.status})`);
    const text = await resp.text();

    const lines = text.split('\n');
    const videoStreams = [];
    const audioTracks = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();

      // Video variant streams
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        let nextLine = '';
        for (let j = i + 1; j < lines.length; j++) {
          const candidate = lines[j].trim();
          if (candidate && !candidate.startsWith('#')) {
            nextLine = candidate;
            break;
          }
        }
        if (nextLine) {
          let res = 'Otomatik';
          const resMatch = line.match(/RESOLUTION=(\d+x\d+)/i);
          if (resMatch) res = resMatch[1];
          const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
          const bw = bwMatch ? parseInt(bwMatch[1], 10) : 0;

          videoStreams.push({
            label: res,
            bandwidth: bw,
            url: StreamDownloadEngine.resolveUrl(nextLine, url)
          });
        }
      }

      // Audio dubbing tracks
      if (line.startsWith('#EXT-X-MEDIA:')) {
        const typeMatch = line.match(/TYPE=([A-Z]+)/i);
        const nameMatch = line.match(/NAME="([^"]+)"/i);
        const uriMatch = line.match(/URI="([^"]+)"/i);

        if (typeMatch && uriMatch && typeMatch[1].toUpperCase() === 'AUDIO') {
          const name = nameMatch ? nameMatch[1] : 'Ses';
          audioTracks.push({
            label: name,
            url: StreamDownloadEngine.resolveUrl(uriMatch[1], url)
          });
        }
      }
    }

    const isMaster = videoStreams.length > 0;
    let bestStreamUrl = url;

    if (isMaster) {
      // Sort by bandwidth / resolution descending to get highest quality stream
      videoStreams.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
      bestStreamUrl = videoStreams[0].url;
    }

    return {
      isMaster,
      bestStreamUrl,
      videoStreams,
      audioTracks
    };
  }

  /**
   * Extracts segment URLs from a media playlist
   * @param {string} mediaPlaylistUrl
   * @returns {Promise<string[]>}
   */
  static async extractSegments(mediaPlaylistUrl) {
    const resp = await fetch(mediaPlaylistUrl);
    if (!resp.ok) throw new Error(`Parça listesi alınamadı (HTTP ${resp.status})`);
    const text = await resp.text();
    const lines = text.split('\n');
    const segments = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      // Support fragmented MP4 (fMP4 / CMAF) initialization segment
      if (line.startsWith('#EXT-X-MAP:')) {
        const uriMatch = line.match(/URI="([^"]+)"/i);
        if (uriMatch) {
          segments.push(StreamDownloadEngine.resolveUrl(uriMatch[1], mediaPlaylistUrl));
        }
      } else if (line && !line.startsWith('#')) {
        segments.push(StreamDownloadEngine.resolveUrl(line, mediaPlaylistUrl));
      }
    }
    return segments;
  }

  /**
   * Saves a Blob to disk via chrome.downloads (directly or bridged through Service Worker from Offscreen),
   * falling back to an HTML anchor download on platforms without chrome.downloads (e.g. iOS Safari).
   * @param {Blob} blob
   * @param {string} cleanFilename
   * @param {Function} onProgress
   * @param {string} [doneMessage]
   * @returns {Promise<{success: boolean, filename: string, downloadId?: number}>}
   */
  async saveBlob(blob, cleanFilename, onProgress, doneMessage = '✓ Hazırlandı, tarayıcı indirme geçmişine aktarıldı!') {
    const blobUrl = URL.createObjectURL(blob);

    // 1. Direct chrome.downloads (available in Popup / Extension tab contexts)
    if (typeof chrome !== 'undefined' && chrome.downloads && typeof chrome.downloads.download === 'function') {
      return new Promise((resolve, reject) => {
        chrome.downloads.download(
          {
            url: blobUrl,
            filename: cleanFilename,
            saveAs: false,
            conflictAction: 'uniquify'
          },
          (downloadId) => {
            if (chrome.runtime && chrome.runtime.lastError) {
              const err = chrome.runtime.lastError.message;
              console.warn('StreamDownloadEngine: chrome.downloads error, attempting anchor fallback:', err);
              StreamDownloadEngine.triggerAnchorDownload(blobUrl, cleanFilename, onProgress, resolve, reject);
              return;
            }
            if (onProgress) onProgress({ percent: 100, status: doneMessage });
            const timer = setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
            if (timer && typeof timer.unref === 'function') timer.unref();
            resolve({ success: true, filename: cleanFilename, downloadId });
          }
        );
      });
    }

    // 2. Service Worker bridge (required in Offscreen documents where chrome.downloads is undefined)
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      try {
        const swRes = await chrome.runtime.sendMessage({
          type: 'SAVE_BLOB_URL',
          blobUrl,
          filename: cleanFilename
        });
        if (swRes && swRes.success) {
          if (onProgress) onProgress({ percent: 100, status: doneMessage });
          const timer = setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
          if (timer && typeof timer.unref === 'function') timer.unref();
          return { success: true, filename: cleanFilename, downloadId: swRes.downloadId };
        }
      } catch (err) {
        console.warn('StreamDownloadEngine: SAVE_BLOB_URL bridge failed, falling back to anchor:', err);
      }
    }

    // 3. Universal anchor fallback (Safari iOS / standalone)
    return new Promise((resolve, reject) => {
      StreamDownloadEngine.triggerAnchorDownload(blobUrl, cleanFilename, onProgress, resolve, reject);
    });
  }

  /**
   * Downloads segments concurrently with progress callbacks
   * @param {string[]} segments
   * @param {Function} onProgress
   * @returns {Promise<Blob>}
   */
  async fetchSegments(segments, onProgress) {
    this._resetAbortState();
    const signal = this.abortController ? this.abortController.signal : undefined;
    const downloadedChunks = new Array(segments.length);
    let completedCount = 0;
    let totalBytes = 0;
    let nextIndex = 0;

    const worker = async () => {
      while (nextIndex < segments.length && !this.isAborted) {
        const index = nextIndex++;
        const segUrl = segments[index];

        let attempt = 0;
        let success = false;

        while (attempt < 3 && !success && !this.isAborted) {
          attempt++;
          try {
            const res = await fetch(segUrl, signal ? { signal } : undefined);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buffer = await res.arrayBuffer();
            downloadedChunks[index] = new Uint8Array(buffer);
            totalBytes += buffer.byteLength;
            completedCount++;
            success = true;

            if (onProgress && !this.isAborted) {
              const percent = Math.min(95, 10 + Math.round((completedCount / segments.length) * 85));
              onProgress({
                percent,
                completedCount,
                totalSegments: segments.length,
                totalBytes,
                status: `İndiriliyor: ${completedCount} / ${segments.length} parça (%${percent})`
              });
            }
          } catch {
            if (this.isAborted) return;
            if (attempt >= 3) {
              completedCount++;
            } else {
              await new Promise((r) => setTimeout(r, 400));
            }
          }
        }
      }
    };

    const workers = [];
    const poolSize = Math.min(this.concurrency, segments.length);
    for (let i = 0; i < poolSize; i++) {
      workers.push(worker());
    }

    await Promise.all(workers);

    if (this.isAborted) {
      throw new Error('İndirme kullanıcı tarafından iptal edildi.');
    }

    const validChunks = downloadedChunks.filter(Boolean);
    if (validChunks.length === 0) {
      throw new Error('Hiçbir parça indirilemedi.');
    }

    // Detect whether the HLS stream is actually fMP4/CMAF (starts with ISO BMFF 'ftyp'/'styp' box)
    const first = validChunks[0];
    const isFmp4Cmaf =
      first.byteLength >= 8 &&
      ((first[4] === 0x66 && first[5] === 0x74 && first[6] === 0x79 && first[7] === 0x70) || // 'ftyp'
        (first[4] === 0x73 && first[5] === 0x74 && first[6] === 0x79 && first[7] === 0x70)); // 'styp'

    if (isFmp4Cmaf) {
      const muxer =
        (typeof window !== 'undefined' && window.Mp4Muxer) ||
        (typeof globalThis !== 'undefined' && globalThis.Mp4Muxer);
      if (muxer) {
        let totalLen = 0;
        for (const c of validChunks) totalLen += c.byteLength;
        const combined = new Uint8Array(totalLen);
        let offset = 0;
        for (const c of validChunks) {
          combined.set(c, offset);
          offset += c.byteLength;
        }
        const mp4Blob = muxer.remuxSingleTrackToBlob(combined, { isAudioOnly: false });
        mp4Blob._isMp4Container = true;
        return mp4Blob;
      }
      const rawMp4 = new Blob(validChunks, { type: 'video/mp4' });
      rawMp4._isMp4Container = true;
      return rawMp4;
    }

    return new Blob(validChunks, { type: 'video/mp2t' });
  }

  /**
   * Downloads a single media stream (e.g. YouTube googlevideo URL) using parallel byte-range
   * requests (`?range=start-end`) sized safely within YouTube's GVS range buffer cap.
   * @param {string} rawUrl
   * @param {number} expectedSize
   * @param {(deltaBytes: number) => void} onChunkBytes
   * @param {number} [chunkSize=1048576] - Default 1 MiB for video, 512 KiB recommended for audio
   * @returns {Promise<Uint8Array>}
   */
  async fetchRangeStream(rawUrl, expectedSize = 0, onChunkBytes = null, chunkSize = 1024 * 1024) {
    const signal = this.abortController ? this.abortController.signal : undefined;
    const CHUNK_SIZE = chunkSize;

    let totalSize = Number(expectedSize) || 0;

    // Probe exact total byte length if unknown by requesting first 64 KB or reading Content-Length
    if (totalSize <= 0) {
      const probeRes = await fetch(rawUrl, signal ? { signal } : undefined);
      if (!probeRes.ok) {
        throw new Error(`Medya akışı indirilemedi (HTTP ${probeRes.status})`);
      }
      const buffer = await probeRes.arrayBuffer();
      if (this.isAborted) {
        throw new Error('İndirme kullanıcı tarafından iptal edildi.');
      }
      const arr = new Uint8Array(buffer);
      if (onChunkBytes) onChunkBytes(arr.byteLength);
      return arr;
    }

    const ranges = [];
    for (let start = 0; start < totalSize; start += CHUNK_SIZE) {
      const end = Math.min(start + CHUNK_SIZE - 1, totalSize - 1);
      ranges.push({ start, end });
    }

    const chunks = new Array(ranges.length);
    let nextIdx = 0;
    let fatalError = null;

    const buildRangeUrl = (baseUrl, start, end) => {
      try {
        const u = new URL(baseUrl);
        u.searchParams.set('range', `${start}-${end}`);
        return u.toString();
      } catch {
        const sep = baseUrl.includes('?') ? '&' : '?';
        return `${baseUrl}${sep}range=${start}-${end}`;
      }
    };

    const worker = async () => {
      while (nextIdx < ranges.length && !this.isAborted && !fatalError) {
        const idx = nextIdx++;
        const { start, end } = ranges[idx];
        const rangeUrl = buildRangeUrl(rawUrl, start, end);

        let attempt = 0;
        let done = false;

        while (attempt < 3 && !done && !this.isAborted && !fatalError) {
          attempt++;
          try {
            const res = await fetch(rangeUrl, signal ? { signal } : undefined);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buf = await res.arrayBuffer();
            if (this.isAborted) return;
            const bytes = new Uint8Array(buf);
            chunks[idx] = bytes;
            done = true;
            if (onChunkBytes) onChunkBytes(bytes.byteLength);
          } catch (err) {
            if (this.isAborted) return;
            if (attempt >= 3) {
              fatalError = err;
              return;
            }
            await new Promise((r) => setTimeout(r, 400 * attempt));
          }
        }
      }
    };

    const poolSize = Math.min(this.concurrency, ranges.length);
    const workers = [];
    for (let i = 0; i < poolSize; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    if (this.isAborted) {
      throw new Error('İndirme kullanıcı tarafından iptal edildi.');
    }
    if (fatalError) {
      throw new Error(`Akış parçası alınamadı: ${fatalError.message}`);
    }

    let actualLength = 0;
    for (const c of chunks) {
      if (!c) throw new Error('Eksik medya parçası tespit edildi.');
      actualLength += c.byteLength;
    }

    let assembled;
    try {
      assembled = new Uint8Array(actualLength);
    } catch {
      throw new Error('Dosya boyutu tarayıcı bellek sınırını aşıyor. Lütfen 1080p veya 720p kalite seçin.');
    }

    let offset = 0;
    for (const c of chunks) {
      assembled.set(c, offset);
      offset += c.byteLength;
    }

    return assembled;
  }

  /**
   * Downloads YouTube video+audio (with lossless fMP4 muxing), standalone M4A audio, or VTT subtitles
   * @param {Object} item
   * @param {Function} onProgress
   * @returns {Promise<{success: boolean, filename: string, downloadId?: number}>}
   */
  async downloadYouTubeStream(item, onProgress) {
    if (item.isSubtitle) {
      return await this.downloadSubtitle(item, onProgress);
    }

    this._resetAbortState();

    const isAudioOnly = Boolean(item.isAudio) || (item.format || '').toUpperCase() === 'M4A';
    const hasSeparateAudio = !isAudioOnly && Boolean(item.audioUrl);
    const expectedVideoBytes = Number(item.videoSize || item.size || 0);
    const expectedAudioBytes = hasSeparateAudio ? Number(item.audioSize || 0) : 0;
    const expectedTotalBytes = expectedVideoBytes + expectedAudioBytes;

    let downloadedBytes = 0;

    if (onProgress) {
      onProgress({
        percent: 3,
        totalBytes: 0,
        status: isAudioOnly ? 'Ses akışı hazırlanıyor...' : 'YouTube yüksek hızlı akış bağlantısı kuruluyor...'
      });
    }

    const reportBytes = (delta) => {
      if (this.isAborted || !onProgress) return;
      downloadedBytes += delta;
      const ratio = expectedTotalBytes > 0 ? Math.min(1, downloadedBytes / expectedTotalBytes) : 0.5;
      const percent = Math.min(94, Math.max(4, 4 + Math.round(ratio * 90)));
      const dlText = StreamDownloadEngine.formatMegabytes(downloadedBytes);
      const totalText = expectedTotalBytes > 0 ? ` / ${StreamDownloadEngine.formatMegabytes(expectedTotalBytes)}` : '';
      onProgress({
        percent,
        totalBytes: downloadedBytes,
        status: `İndiriliyor: ${dlText}${totalText} (%${percent})`
      });
    };

    if (isAudioOnly) {
      const audioBytes = await this.fetchRangeStream(item.url, expectedVideoBytes, reportBytes, 512 * 1024);
      if (this.isAborted) throw new Error('İndirme kullanıcı tarafından iptal edildi.');

      if (onProgress) {
        onProgress({ percent: 97, totalBytes: downloadedBytes, status: 'Ses dosyası kaydediliyor...' });
      }

      const baseTitle = StreamDownloadEngine.sanitizeFileBase(item.title || 'ses');
      const cleanFilename = `${baseTitle}.m4a`;
      const muxer =
        (typeof window !== 'undefined' && window.Mp4Muxer) ||
        (typeof globalThis !== 'undefined' && globalThis.Mp4Muxer);
      const audioBlob = muxer
        ? muxer.remuxSingleTrackToBlob(audioBytes, { isAudioOnly: true })
        : new Blob([audioBytes], { type: 'audio/mp4' });
      return await this.saveBlob(audioBlob, cleanFilename, onProgress, '✓ Ses dosyası indirildi!');
    }

    if (hasSeparateAudio) {
      const [videoBytes, audioBytes] = await Promise.all([
        this.fetchRangeStream(item.url, expectedVideoBytes, reportBytes, 1024 * 1024),
        this.fetchRangeStream(item.audioUrl, expectedAudioBytes, reportBytes, 512 * 1024)
      ]);

      if (this.isAborted) throw new Error('İndirme kullanıcı tarafından iptal edildi.');

      if (onProgress) {
        onProgress({
          percent: 96,
          totalBytes: downloadedBytes,
          status: 'Görüntü ve ses birleştiriliyor (MP4)...'
        });
      }

      const muxer =
        (typeof window !== 'undefined' && window.Mp4Muxer) ||
        (typeof globalThis !== 'undefined' && globalThis.Mp4Muxer);

      if (!muxer) {
        throw new Error('MP4 birleştirici (Mp4Muxer) yüklenemedi.');
      }

      const muxedBlob = muxer.muxToBlob(videoBytes, audioBytes);
      const shortRes = (item.quality || '').split(' ')[0].trim();
      const baseTitle = StreamDownloadEngine.sanitizeFileBase(item.title || 'video', 72);
      const suffix = shortRes ? ` [${shortRes}]` : '';
      const cleanFilename = `${baseTitle}${suffix}.mp4`;

      return await this.saveBlob(muxedBlob, cleanFilename, onProgress, '✓ Video ve ses birleştirilip indirildi!');
    }

    // Progressive single-file MP4 fallback
    const videoBytes = await this.fetchRangeStream(item.url, expectedVideoBytes, reportBytes);
    if (this.isAborted) throw new Error('İndirme kullanıcı tarafından iptal edildi.');

    const baseTitle = StreamDownloadEngine.sanitizeFileBase(item.title || 'video');
    const cleanFilename = `${baseTitle}.mp4`;
    const muxer =
      (typeof window !== 'undefined' && window.Mp4Muxer) ||
      (typeof globalThis !== 'undefined' && globalThis.Mp4Muxer);
    const videoBlob = muxer
      ? muxer.remuxSingleTrackToBlob(videoBytes, { isAudioOnly: false })
      : new Blob([videoBytes], { type: 'video/mp4' });
    return await this.saveBlob(videoBlob, cleanFilename, onProgress, '✓ Video indirildi!');
  }

  /**
   * Full HLS stream download workflow: apply header rules, resolve stream, fetch segments, merge and save
   * @param {Object} item
   * @param {Function} onProgress
   * @returns {Promise<{success: boolean, filename: string}>}
   */
  async downloadHlsStream(item, onProgress) {
    const streamUrl = item.url;
    const referer = item.referer || item.pageUrl || '';

    // Step 1: Ensure DNR headers (Referer/Origin) are applied across target CDN domains
    if (referer && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        await chrome.runtime.sendMessage({
          type: 'APPLY_HEADER_RULE',
          mediaUrl: streamUrl,
          referer: referer
        });
      } catch (err) {
        console.warn('StreamDownloadEngine: Failed to apply header rule:', err);
      }
    }

    if (onProgress) onProgress({ percent: 5, status: 'Çalma listesi analiz ediliyor...' });

    // Step 2: Parse master or media playlist
    const playlistInfo = await StreamDownloadEngine.parsePlaylist(streamUrl);
    const targetMediaUrl = playlistInfo.bestStreamUrl;

    if (onProgress) onProgress({ percent: 10, status: 'Parça listesi hazırlanıyor...' });

    // Step 3: Extract segment URLs
    const segments = await StreamDownloadEngine.extractSegments(targetMediaUrl);
    if (!segments || segments.length === 0) {
      throw new Error('Çalma listesinde indirilebilir parça bulunamadı.');
    }

    if (onProgress) onProgress({ percent: 12, status: `Toplam ${segments.length} akış parçası toplanıyor...` });

    // Step 4: Download segments concurrently
    const mergedBlob = await this.fetchSegments(segments, onProgress);

    if (onProgress) onProgress({ percent: 97, status: 'Akış parçaları birleştirilip video oluşturuluyor...' });

    // Step 5: Save assembled video file (.mp4 if CMAF/fMP4 stream, .ts if MPEG-TS stream)
    const ext = mergedBlob._isMp4Container ? 'mp4' : 'ts';
    const cleanFilename = `${StreamDownloadEngine.sanitizeFileBase(item.title || 'video')}.${ext}`;
    return await this.saveBlob(mergedBlob, cleanFilename, onProgress);
  }

  /**
   * Downloads a subtitle text file directly
   * @param {Object} item
   * @param {Function} onProgress
   * @returns {Promise<{success: boolean, filename: string}>}
   */
  async downloadSubtitle(item, onProgress) {
    this._resetAbortState();
    const signal = this.abortController ? this.abortController.signal : undefined;
    if (onProgress) onProgress({ percent: 20, status: 'Altyazı indiriliyor...' });

    let targetUrl = item.url;
    if (targetUrl.includes('youtube.com/api/timedtext')) {
      try {
        const u = new URL(targetUrl);
        u.searchParams.set('fmt', 'vtt');
        targetUrl = u.toString();
      } catch {
        // Ignore
      }
    }

    const resp = await fetch(targetUrl, signal ? { signal } : undefined);
    if (!resp.ok) throw new Error(`Altyazı indirilemedi (HTTP ${resp.status})`);
    const text = await resp.text();
    const blob = new Blob([text], { type: 'text/vtt' });

    const cleanFilename = `${StreamDownloadEngine.sanitizeFileBase(item.title || 'altyazi')}.vtt`;
    return await this.saveBlob(blob, cleanFilename, onProgress, '✓ Altyazı kaydedildi!');
  }

  /**
   * Universal client anchor download fallback for Safari (macOS & iOS) or when chrome.downloads is unavailable
   */
  static triggerAnchorDownload(blobUrl, cleanFilename, onProgress, resolve, reject) {
    try {
      if (typeof document !== 'undefined' && document.body) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = cleanFilename;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          try {
            a.remove();
          } catch {}
        }, 1000);
        if (onProgress) onProgress({ percent: 100, status: '✓ Dosya hazırlandı, cihazınıza indiriliyor!' });
        const revokeTimer = setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
        if (revokeTimer && typeof revokeTimer.unref === 'function') revokeTimer.unref();
        if (resolve) resolve({ success: true, filename: cleanFilename });
        return;
      }
      if (typeof window !== 'undefined') {
        window.open(blobUrl, '_blank');
        if (onProgress) onProgress({ percent: 100, status: '✓ Dosya açıldı!' });
        if (resolve) resolve({ success: true, filename: cleanFilename });
        return;
      }
      if (reject) reject(new Error('İndirme ortamı desteklenmiyor.'));
    } catch (err) {
      if (reject) reject(err);
    }
  }
}

if (typeof window !== 'undefined') {
  window.StreamDownloadEngine = StreamDownloadEngine;
}
if (typeof globalThis !== 'undefined') {
  globalThis.StreamDownloadEngine = StreamDownloadEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { StreamDownloadEngine };
}
