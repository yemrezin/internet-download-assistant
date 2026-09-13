/**
 * Content Script Entry Point
 * Wires together PlayerLocator, VideoOverlayPresenter, and DomMediaScanner.
 */
(function () {
  const overlayPresenter = new window.VideoOverlayPresenter();
  const mediaScanner = new window.DomMediaScanner(overlayPresenter);

  // Start observing and scanning DOM
  mediaScanner.startObserving();

  // Listen for messages from popup and service worker
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'SCAN_PAGE_MEDIA') {
      mediaScanner.scanAll();
      sendResponse({ success: true, count: mediaScanner.discoveredUrls.size });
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
