import { StorageService } from './services/StorageService.js';
import { HeaderRuleService } from './services/HeaderRuleService.js';
import { DownloadService } from './services/DownloadService.js';
import { MediaSnifferService } from './services/MediaSnifferService.js';
import { YouTubeService } from './services/YouTubeService.js';

/**
 * ServiceWorker Controller
 * Composition root orchestrating services, tab lifecycle, and inter-process messaging.
 */
class ServiceWorkerController {
  constructor() {
    this.storageService = new StorageService();
    this.headerRuleService = new HeaderRuleService();
    this.downloadService = new DownloadService(this.headerRuleService, this.storageService);
    this.mediaSnifferService = new MediaSnifferService(this.storageService);
    this.youTubeService = new YouTubeService(this.storageService);
    this.activeDownloadTasks = new Map();
    this.creatingOffscreenPromise = null;
  }

  async ensureOffscreenDocument() {
    if (typeof chrome === 'undefined' || !chrome.offscreen || typeof chrome.offscreen.createDocument !== 'function') {
      return false;
    }
    if (await chrome.offscreen.hasDocument?.()) return true;

    if (this.creatingOffscreenPromise) {
      await this.creatingOffscreenPromise;
      return true;
    }

    this.creatingOffscreenPromise = (async () => {
      try {
        await chrome.offscreen.createDocument({
          url: 'offscreen/offscreen.html',
          reasons: ['BLOBS', 'WORKERS'],
          justification: 'Background HLS and YouTube stream downloading and MP4 audio/video assembly'
        });
        return true;
      } catch (err) {
        if (!err.message?.includes('Only a single offscreen document may be created')) {
          console.warn('ServiceWorkerController: Failed creating offscreen document:', err);
        }
        return false;
      } finally {
        this.creatingOffscreenPromise = null;
      }
    })();

    return await this.creatingOffscreenPromise;
  }

  async waitForOffscreenReady(maxAttempts = 12, delayMs = 50) {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const response = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PING_OFFSCREEN' });
        if (response && response.success) return true;
      } catch {}
      await new Promise((r) => setTimeout(r, delayMs));
    }
    return false;
  }

  notifySourceTab(task, payload) {
    if (task && task.sourceTabId && chrome.tabs?.sendMessage) {
      chrome.tabs.sendMessage(task.sourceTabId, payload).catch(() => {});
    }
  }

  async startStreamDownloadTask(item, sourceTabId = null) {
    const hasOffscreen =
      typeof chrome !== 'undefined' && chrome.offscreen && typeof chrome.offscreen.createDocument === 'function';
    if (!hasOffscreen) {
      return {
        success: false,
        unsupported: 'offscreen',
        error: 'Tarayıcı offscreen API desteklemiyor. Yerel indirme motoru devreye alınacak.'
      };
    }

    await this.ensureOffscreenDocument();
    const isReady = await this.waitForOffscreenReady();
    if (!isReady) {
      return {
        success: false,
        unsupported: 'offscreen',
        error: 'Offscreen dökümanı hazır değil.'
      };
    }

    const taskId = item.id || `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existingTask = this.activeDownloadTasks.get(taskId);
    if (existingTask && !existingTask.completed && !existingTask.error) {
      return { success: true, taskId, alreadyRunning: true };
    }

    this.activeDownloadTasks.set(taskId, {
      id: taskId,
      item,
      sourceTabId,
      title: item.title,
      percent: 0,
      status: 'Başlatılıyor...',
      timestamp: Date.now()
    });

    chrome.action.setBadgeText({ text: '0%' });
    chrome.action.setBadgeBackgroundColor({ color: '#0284c7' });

    chrome.runtime
      .sendMessage({
        target: 'offscreen',
        type: 'EXECUTE_STREAM_DOWNLOAD',
        taskId,
        item
      })
      .catch((err) => console.warn('Failed delegating to offscreen:', err));

    return { success: true, taskId };
  }

  async syncBadgeState() {
    const settings = await this.storageService.getSettings();
    if (settings.extensionEnabled === false) {
      chrome.action.setBadgeText({ text: 'OFF' });
      chrome.action.setBadgeBackgroundColor({ color: '#64748b' });
      await this.headerRuleService.clearRules();
      return;
    }

    if (this.activeDownloadTasks.size > 0) {
      const lastTask = Array.from(this.activeDownloadTasks.values()).pop();
      chrome.action.setBadgeText({ text: `${lastTask.percent || 0}%` });
      chrome.action.setBadgeBackgroundColor({ color: '#0284c7' });
    } else {
      await this.headerRuleService.clearRules();
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
      if (activeTab && activeTab.id) {
        const media = await this.storageService.getTabMedia(activeTab.id);
        await this.storageService.updateBadge(activeTab.id, media.length);
      } else {
        chrome.action.setBadgeText({ text: '' });
      }
    }
  }

  initialize() {
    // Clean up any stale or rogue dynamic network rules immediately on startup to protect YouTube/Google
    this.headerRuleService.clearRules();

    // Start passive network sniffing
    this.mediaSnifferService.startListening();

    // Register tab and settings event listeners
    this.registerTabListeners();

    // Register message passing handler
    this.registerMessageHandlers();

    // Sync initial badge state based on extension enabled setting
    this.syncBadgeState();
  }

  registerTabListeners() {
    // Purge stale session media caches upon extension install/reload
    if (chrome.runtime?.onInstalled) {
      chrome.runtime.onInstalled.addListener(async () => {
        try {
          if (chrome.storage?.session) {
            await chrome.storage.session.clear();
          }
        } catch {}
      });
    }

    // Watch for extension enabled setting changes
    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(async (changes) => {
        if (changes.extensionEnabled !== undefined) {
          await this.syncBadgeState();
        }
      });
    }

    // Handle full page loads and YouTube SPA URL transitions
    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
      const candidateUrl = changeInfo.url || (changeInfo.status === 'complete' ? tab?.url : '');

      if (candidateUrl && YouTubeService.isYouTubeDomain(candidateUrl)) {
        if (changeInfo.url || changeInfo.status === 'complete') {
          await this.youTubeService.extractAndRegisterForTab(tabId, candidateUrl);
        }
        return;
      }

      if (changeInfo.status === 'loading' && changeInfo.url) {
        await this.storageService.clearTabMedia(tabId);
      }
    });

    // Cleanup when tab is closed
    chrome.tabs.onRemoved.addListener(async (tabId) => {
      await this.storageService.clearTabMedia(tabId);
    });

    // Refresh action badge on tab switch
    chrome.tabs.onActivated.addListener(async (activeInfo) => {
      const settings = await this.storageService.getSettings();
      if (settings.extensionEnabled === false) {
        chrome.action.setBadgeText({ text: 'OFF', tabId: activeInfo.tabId });
        chrome.action.setBadgeBackgroundColor({ color: '#64748b', tabId: activeInfo.tabId });
        return;
      }

      if (this.activeDownloadTasks.size > 0) {
        const lastTask = Array.from(this.activeDownloadTasks.values()).pop();
        chrome.action.setBadgeText({ text: `${lastTask.percent || 0}%` });
        chrome.action.setBadgeBackgroundColor({ color: '#0284c7' });
      } else {
        const mediaList = await this.storageService.getTabMedia(activeInfo.tabId);
        await this.storageService.updateBadge(activeInfo.tabId, mediaList.length);
      }
    });
  }

  registerMessageHandlers() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      (async () => {
        try {
          const tabId = sender.tab ? sender.tab.id : message.tabId;

          switch (message.type) {
            case 'TOGGLE_EXTENSION_ENABLED': {
              const settings = await this.storageService.getSettings();
              const nextState = message.enabled !== undefined ? !!message.enabled : !settings.extensionEnabled;
              await this.storageService.setExtensionEnabled(nextState);
              await this.syncBadgeState();

              try {
                const tabs = await chrome.tabs.query({});
                for (const t of tabs) {
                  if (t.id && (!t.url || !t.url.startsWith('chrome'))) {
                    chrome.tabs
                      .sendMessage(t.id, {
                        type: 'EXTENSION_STATE_CHANGED',
                        enabled: nextState
                      })
                      .catch(() => {});
                  }
                }
              } catch {}

              sendResponse({ success: true, enabled: nextState });
              break;
            }

            case 'TOGGLE_FLOATING_BUTTON': {
              const settings = await this.storageService.getSettings();
              const nextState = message.enabled !== undefined ? !!message.enabled : !settings.enableFloatingButton;
              await chrome.storage.local.set({ enableFloatingButton: nextState });

              try {
                const tabs = await chrome.tabs.query({});
                for (const t of tabs) {
                  if (t.id && (!t.url || !t.url.startsWith('chrome'))) {
                    chrome.tabs
                      .sendMessage(t.id, {
                        type: 'FLOATING_BUTTON_STATE_CHANGED',
                        enabled: nextState
                      })
                      .catch(() => {});
                  }
                }
              } catch {}

              sendResponse({ success: true, enabled: nextState });
              break;
            }

            case 'GET_EXTENSION_STATUS': {
              const settings = await this.storageService.getSettings();
              sendResponse({
                success: true,
                enabled: settings.extensionEnabled !== false,
                enableFloatingButton: settings.enableFloatingButton !== false
              });
              break;
            }

            case 'YOUTUBE_PAGE_ACTIVE': {
              if (tabId) {
                const pageUrl = message.url || (sender.tab ? sender.tab.url : '');
                const items = await this.youTubeService.extractAndRegisterForTab(tabId, pageUrl, {
                  forceRefresh: Boolean(message.forceRefresh)
                });
                sendResponse({ success: true, count: items.length });
              } else {
                sendResponse({ success: false });
              }
              break;
            }

            case 'SAVE_BLOB_URL': {
              if (!chrome.downloads || typeof chrome.downloads.download !== 'function') {
                sendResponse({ success: false, error: 'chrome.downloads desteklenmiyor.' });
                break;
              }
              chrome.downloads.download(
                {
                  url: message.blobUrl,
                  filename: message.filename || `video_${Date.now()}.mp4`,
                  saveAs: false,
                  conflictAction: 'uniquify'
                },
                (downloadId) => {
                  if (chrome.runtime.lastError) {
                    sendResponse({ success: false, error: chrome.runtime.lastError.message });
                  } else {
                    sendResponse({ success: true, downloadId });
                  }
                }
              );
              break;
            }

            case 'START_STREAM_DOWNLOAD': {
              const result = await this.startStreamDownloadTask(message.item, tabId || null);
              sendResponse(result);
              break;
            }

            case 'CANCEL_STREAM_DOWNLOAD': {
              const taskId = message.taskId;
              const existing = this.activeDownloadTasks.get(taskId);
              this.activeDownloadTasks.delete(taskId);

              chrome.runtime
                .sendMessage({
                  target: 'offscreen',
                  type: 'CANCEL_STREAM_DOWNLOAD',
                  taskId
                })
                .catch(() => {});

              this.notifySourceTab(existing, { type: 'DOWNLOAD_TASK_CANCELLED', taskId });
              await this.syncBadgeState();
              sendResponse({ success: true, taskId });
              break;
            }

            case 'DOWNLOAD_TASK_CANCELLED': {
              const existing = this.activeDownloadTasks.get(message.taskId);
              this.activeDownloadTasks.delete(message.taskId);
              this.notifySourceTab(existing, message);
              await this.syncBadgeState();
              break;
            }

            case 'DOWNLOAD_TASK_PROGRESS': {
              const task = this.activeDownloadTasks.get(message.taskId) || { id: message.taskId, item: {} };
              task.percent = message.percent || 0;
              task.status = message.status || '';
              task.completedCount = message.completedCount || 0;
              task.totalSegments = message.totalSegments || 0;
              task.totalBytes = message.totalBytes || 0;
              this.activeDownloadTasks.set(message.taskId, task);

              chrome.action.setBadgeText({ text: `${task.percent}%` });
              chrome.action.setBadgeBackgroundColor({ color: '#0284c7' });
              this.notifySourceTab(task, message);
              break;
            }

            case 'DOWNLOAD_TASK_COMPLETE': {
              const task = this.activeDownloadTasks.get(message.taskId);
              if (task) {
                task.percent = 100;
                task.status = '✓ İndirildi!';
                task.completed = true;
              }
              chrome.action.setBadgeText({ text: '✓' });
              chrome.action.setBadgeBackgroundColor({ color: '#10b981' });
              this.notifySourceTab(task, message);

              setTimeout(async () => {
                this.activeDownloadTasks.delete(message.taskId);
                await this.syncBadgeState();
              }, 4000);
              break;
            }

            case 'DOWNLOAD_TASK_ERROR': {
              const task = this.activeDownloadTasks.get(message.taskId);
              if (task) {
                task.status = `Hata: ${message.error || 'Bilinmiyor'}`;
                task.error = true;
              }
              chrome.action.setBadgeText({ text: '!' });
              chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
              this.notifySourceTab(task, message);
              setTimeout(async () => {
                this.activeDownloadTasks.delete(message.taskId);
                await this.syncBadgeState();
              }, 5000);
              break;
            }

            case 'GET_ACTIVE_DOWNLOADS': {
              sendResponse({
                success: true,
                tasks: Array.from(this.activeDownloadTasks.values())
              });
              break;
            }

            case 'REGISTER_DOM_MEDIA': {
              if (tabId && message.media) {
                await this.mediaSnifferService.registerMedia(tabId, {
                  ...message.media,
                  source: 'dom'
                });
                sendResponse({ success: true });
              }
              break;
            }

            case 'GET_TAB_MEDIA': {
              const targetTabId = message.tabId || tabId;
              if (targetTabId) {
                try {
                  const targetTab = await chrome.tabs.get(targetTabId);
                  if (targetTab?.url && YouTubeService.isYouTubeDomain(targetTab.url)) {
                    await this.youTubeService.extractAndRegisterForTab(targetTabId, targetTab.url, {
                      forceRefresh: Boolean(message.forceRefresh)
                    });
                  }
                } catch {
                  // Ignore tab query errors
                }
              }
              const media = await this.storageService.getTabMedia(targetTabId);
              sendResponse({ success: true, media });
              break;
            }

            case 'RESOLVE_ACTIVE_MEDIA_FOR_TAB': {
              const targetTabId = message.tabId || tabId;
              if (targetTabId) {
                try {
                  const targetTab = await chrome.tabs.get(targetTabId);
                  const activeUrl = message.pageUrl || targetTab?.url || '';
                  if (activeUrl && YouTubeService.isYouTubeDomain(activeUrl)) {
                    await this.youTubeService.extractAndRegisterForTab(targetTabId, activeUrl);
                  }
                } catch {
                  // Ignore
                }
              }
              const media = await this.downloadService.resolveActiveTabMedia(targetTabId);
              sendResponse({ success: !!media, media });
              break;
            }

            case 'APPLY_HEADER_RULE': {
              if (message.mediaUrl && message.referer) {
                await this.headerRuleService.applyRefererRule(message.mediaUrl, message.referer);
                sendResponse({ success: true });
              } else {
                sendResponse({ success: false, error: 'Eksik parametreler.' });
              }
              break;
            }

            case 'DOWNLOAD_MEDIA': {
              const pageUrl = message.pageUrl || (sender.tab ? sender.tab.url : '');
              const result = await this.downloadService.executeDownload({
                url: message.url,
                title: message.title,
                format: message.format,
                pageUrl,
                referer: message.referer,
                tabId
              });
              sendResponse(result);
              break;
            }

            case 'CLEAR_TAB_MEDIA': {
              if (tabId) {
                await this.storageService.clearTabMedia(tabId);
                sendResponse({ success: true });
              }
              break;
            }

            default:
              sendResponse({ success: false, error: 'Bilinmeyen işlem türü.' });
          }
        } catch (error) {
          console.error('ServiceWorkerController: Request error:', error);
          sendResponse({ success: false, error: error.message });
        }
      })();

      return true; // Keep asynchronous channel open
    });
  }
}

const controller = new ServiceWorkerController();
controller.initialize();
