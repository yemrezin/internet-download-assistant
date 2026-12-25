/**
 * Content Script Entry Point
 * Wires together PlayerLocator, VideoOverlayPresenter, DomMediaScanner, and YouTube SPA navigation support.
 */
(function () {
  const overlayPresenter = new window.VideoOverlayPresenter();
  const mediaScanner = new window.DomMediaScanner(overlayPresenter);

  const isYouTubeHost =
    location.hostname === 'youtube.com' ||
    location.hostname.endsWith('.youtube.com') ||
    location.hostname === 'youtube-nocookie.com' ||
    location.hostname.endsWith('.youtube-nocookie.com');

  /**
   * Same-origin InnerTube fallback executed inside content script when chrome.scripting MAIN world
   * is unavailable (e.g. Safari 15.4 / mobile WebKit).
   */
  async function extractYouTubeInContentScript(videoId) {
    const endpoint = `${location.origin}/youtubei/v1/player?prettyPrint=false`;
    const hl = ((document.documentElement && document.documentElement.lang) || 'tr').split('-')[0] || 'tr';
    const clients = [
      {
        id: '92',
        version: '0.147.945',
        client: {
          clientName: 'IOS_PRODUCER',
          clientVersion: '0.147.945',
          deviceMake: 'Apple',
          deviceModel: 'iPhone16,2',
          osName: 'iPhone',
          osVersion: '18.3.2.22D82',
          hl,
          gl: 'TR'
        }
      },
      {
        id: '5',
        version: '21.26.4',
        client: {
          clientName: 'IOS',
          clientVersion: '21.26.4',
          deviceMake: 'Apple',
          deviceModel: 'iPhone16,2',
          osName: 'iPhone',
          osVersion: '18.3.2.22D82',
          hl,
          gl: 'TR'
        }
      }
    ];

    for (const cfg of clients) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          credentials: 'omit',
          headers: {
            'Content-Type': 'application/json',
            'X-YouTube-Client-Name': cfg.id,
            'X-YouTube-Client-Version': cfg.version
          },
          body: JSON.stringify({
            context: { client: cfg.client },
            videoId,
            contentCheckOk: true,
            racyCheckOk: true
          })
        });
        if (!res.ok) continue;
        const data = await res.json();
        const sd = data && data.streamingData;
        const hasStreams =
          sd &&
          ((Array.isArray(sd.adaptiveFormats) && sd.adaptiveFormats.some((f) => f && f.url)) ||
            (Array.isArray(sd.formats) && sd.formats.some((f) => f && f.url)) ||
            Boolean(sd.hlsManifestUrl));

        if (hasStreams) {
          const captions =
            data.captions &&
            data.captions.playerCaptionsTracklistRenderer &&
            Array.isArray(data.captions.playerCaptionsTracklistRenderer.captionTracks)
              ? data.captions.playerCaptionsTracklistRenderer.captionTracks.map((c) => ({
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
              : [];

          return {
            ok: true,
            videoDetails: data.videoDetails || { videoId },
            streamingData: {
              hlsManifestUrl: sd.hlsManifestUrl || '',
              formats: Array.isArray(sd.formats) ? sd.formats.filter((f) => f && f.url) : [],
              adaptiveFormats: Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats.filter((f) => f && f.url) : []
            },
            captionTracks: captions
          };
        }
      } catch {
        // Try next client
      }
    }

    return { ok: false };
  }

  // Start observing and scanning DOM
  mediaScanner.startObserving();

  // Handle YouTube Single-Page Application (SPA) navigation & initial video detection
  if (isYouTubeHost) {
    let lastNotifiedUrl = '';

    const notifyYouTubeNavigation = (force = false) => {
      const currentUrl = window.location.href;
      if (!force && currentUrl === lastNotifiedUrl) return;
      lastNotifiedUrl = currentUrl;

      mediaScanner.scanAll();
      if (typeof overlayPresenter.handleNavigationChange === 'function') {
        overlayPresenter.handleNavigationChange();
      }

      try {
        chrome.runtime
          .sendMessage({
            type: 'YOUTUBE_PAGE_ACTIVE',
            url: currentUrl
          })
          .catch(() => {});
      } catch {}
    };

    notifyYouTubeNavigation(true);

    window.addEventListener('yt-navigate-finish', () => notifyYouTubeNavigation(true), { passive: true });
    window.addEventListener('yt-page-data-updated', () => notifyYouTubeNavigation(false), { passive: true });
    window.addEventListener('popstate', () => notifyYouTubeNavigation(false), { passive: true });
  }

  // Listen for messages from popup and service worker
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'SCAN_PAGE_MEDIA') {
      mediaScanner.scanAll();
      if (isYouTubeHost) {
        chrome.runtime
          .sendMessage({
            type: 'YOUTUBE_PAGE_ACTIVE',
            url: window.location.href,
            forceRefresh: true
          })
          .catch(() => {});
      }
      sendResponse({ success: true, count: mediaScanner.discoveredUrls.size });
      return true;
    } else if (message.type === 'EXTRACT_YOUTUBE_IN_CONTENT') {
      extractYouTubeInContentScript(message.videoId)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    } else if (message.type === 'EXTENSION_STATE_CHANGED') {
      const enabled = message.enabled !== false;
      mediaScanner.extensionEnabled = enabled;
      overlayPresenter.setExtensionEnabled(enabled);
      sendResponse({ success: true });
      return true;
    } else if (message.type === 'FLOATING_BUTTON_STATE_CHANGED') {
      const enabled = message.enabled !== false;
      overlayPresenter.setFloatingEnabled(enabled);
      sendResponse({ success: true });
      return true;
    }
  });
})();
