import { MediaClassifier } from './MediaClassifier.js';

/**
 * DownloadService
 * Single Responsibility: Manages download execution, stream delegation, and error handling.
 */
export class DownloadService {
  /**
   * @param {import('./HeaderRuleService.js').HeaderRuleService} headerRuleService
   * @param {import('./StorageService.js').StorageService} [storageService]
   */
  constructor(headerRuleService, storageService) {
    this.headerRuleService = headerRuleService;
    this.storageService = storageService;
  }

  /**
   * Resolves the best non-blob media item for a given tab
   * @param {number} tabId
   * @returns {Promise<Object|null>}
   */
  async resolveActiveTabMedia(tabId) {
    if (!tabId || !this.storageService) return null;
    const tabMedia = await this.storageService.getTabMedia(tabId);
    if (!tabMedia || tabMedia.length === 0) return null;

    // Prefer explicitly flagged default quick-download stream (e.g. YouTube 1080p Full HD with audio)
    const preferredQuickStream = tabMedia.find(
      (m) =>
        m.isDefaultQuickDownload &&
        !MediaClassifier.isBlobUrl(m.url) &&
        !m.isSubtitle &&
        !m.isAudio &&
        !MediaClassifier.isAudio(m.format, m.mimeType) &&
        !MediaClassifier.isSubtitle(m.format, m.mimeType)
    );
    if (preferredQuickStream) return preferredQuickStream;

    // Prefer video streams (M3U8 / MP4), skip subtitles, audio tracks, and blob URLs
    const videoStream = tabMedia.find(
      (m) =>
        !MediaClassifier.isBlobUrl(m.url) &&
        !m.isSubtitle &&
        !m.isAudio &&
        !MediaClassifier.isAudio(m.format, m.mimeType) &&
        !MediaClassifier.isSubtitle(m.format, m.mimeType)
    );
    if (videoStream) return videoStream;

    // Fallback: any non-blob, non-subtitle item
    const fallbackStream = tabMedia.find((m) => !MediaClassifier.isBlobUrl(m.url) && !m.isSubtitle);
    return fallbackStream || tabMedia[0];
  }

  /**
   * Executes or routes a download request for a media item
   * @param {Object} options
   * @param {string} options.url
   * @param {string} options.title
   * @param {string} options.format
   * @param {string} options.pageUrl
   * @param {string} [options.referer]
   * @param {number} [options.tabId]
   * @returns {Promise<{success: boolean, downloadId?: number, openedDownloader?: boolean, error?: string}>}
   */
  async executeDownload({ url, title, format, pageUrl, referer, tabId }) {
    let effectiveUrl = url;
    let effectiveTitle = title || 'video';
    let effectiveFormat = format;
    let effectiveReferer = referer || pageUrl || '';

    // If an in-memory MSE Blob URL was passed, resolve the actual network stream captured for this tab
    if (MediaClassifier.isBlobUrl(effectiveUrl) || !effectiveUrl) {
      if (tabId) {
        const resolved = await this.resolveActiveTabMedia(tabId);
        if (resolved) {
          effectiveUrl = resolved.url;
          effectiveTitle = resolved.title || effectiveTitle;
          effectiveFormat = resolved.format || effectiveFormat;
          effectiveReferer = resolved.referer || resolved.pageUrl || effectiveReferer;
        }
      }
    }

    if (!effectiveUrl || MediaClassifier.isBlobUrl(effectiveUrl)) {
      return {
        success: false,
        error: 'Video akış bağlantısı henüz yakalanamadı. Lütfen videoyu 1-2 saniye oynatın.'
      };
    }

    const isHls = MediaClassifier.isHlsStream(effectiveFormat, effectiveUrl);

    // Apply DNR header rules BEFORE routing to ensure playlists, segments, or direct downloads have valid Referer
    if (this.headerRuleService && effectiveReferer) {
      await this.headerRuleService.applyRefererRule(effectiveUrl, effectiveReferer);
    }

    // Do NOT open external tabs. User selects and downloads directly from the popup list.
    if (isHls) {
      if (chrome.action && chrome.action.openPopup) {
        try {
          await chrome.action.openPopup();
          return { success: true, openedPopup: true };
        } catch {
          // Ignored
        }
      }
      return {
        success: true,
        message: 'Lütfen eklenti simgesine tıklayarak açılan listeden indirmeyi seçin.'
      };
    }

    const fallbackExt = (effectiveFormat || 'mp4').toLowerCase();
    const cleanFilename = MediaClassifier.sanitizeFilename(effectiveTitle, fallbackExt);

    // If chrome.downloads API is not available (e.g. Safari on iOS / mobile),
    // delegate download to the client layer (popup / page context)
    if (!chrome.downloads || typeof chrome.downloads.download !== 'function') {
      return {
        success: true,
        requiresClientDownload: true,
        url: effectiveUrl,
        filename: cleanFilename
      };
    }

    // Standard download via chrome.downloads
    const downloadOptions = {
      url: effectiveUrl,
      filename: cleanFilename,
      saveAs: false,
      conflictAction: 'uniquify'
    };

    return new Promise((resolve) => {
      chrome.downloads.download(downloadOptions, async (downloadId) => {
        if (chrome.runtime.lastError) {
          const errorMsg = chrome.runtime.lastError.message;
          console.warn('DownloadService: chrome.downloads failed, attempting fallback fetch download:', errorMsg);

          // Fallback: Fetch via background fetcher to bypass hotlinking or CORS blocks
          try {
            const resp = await fetch(effectiveUrl);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const blob = await resp.blob();

            let targetUrl = '';
            if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
              targetUrl = URL.createObjectURL(blob);
            } else if (blob.size < 20 * 1024 * 1024) {
              const buffer = await blob.arrayBuffer();
              const bytes = new Uint8Array(buffer);
              const CHUNK = 0x8000;
              let binary = '';
              for (let i = 0; i < bytes.length; i += CHUNK) {
                binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
              }
              targetUrl = `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
            } else {
              throw new Error(errorMsg || 'Tarayıcı doğrudan indirmeyi reddetti.');
            }

            if (!chrome.downloads || typeof chrome.downloads.download !== 'function') {
              resolve({
                success: true,
                requiresClientDownload: true,
                url: targetUrl || effectiveUrl,
                filename: cleanFilename
              });
              return;
            }

            chrome.downloads.download(
              {
                url: targetUrl,
                filename: cleanFilename,
                saveAs: false
              },
              (fallbackDownloadId) => {
                if (chrome.runtime.lastError) {
                  resolve({ success: false, error: chrome.runtime.lastError.message });
                } else {
                  resolve({ success: true, downloadId: fallbackDownloadId });
                }
              }
            );
          } catch (fetchError) {
            resolve({ success: false, error: `İndirme hatası: ${fetchError.message}` });
          }
        } else {
          resolve({ success: true, downloadId });
        }
      });
    });
  }
}
