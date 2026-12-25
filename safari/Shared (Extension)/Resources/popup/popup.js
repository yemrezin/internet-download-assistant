/**
 * MediaCardRenderer
 * Single Responsibility: Renders individual media items into clean, accessible DOM card components.
 */
class MediaCardRenderer {
  static escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  static render(item, index, isSelected, callbacks) {
    const card = document.createElement('div');
    card.className = `media-card ${isSelected ? 'media-card--selected' : ''}`;
    card.setAttribute('data-id', item.id);

    const rawUrl = (item.url || '').toLowerCase();
    const isM3u8 =
      (item.format || '').toUpperCase() === 'M3U8' ||
      rawUrl.includes('.m3u8') ||
      rawUrl.includes('master.txt') ||
      rawUrl.includes('/master.') ||
      rawUrl.includes('playlist.txt') ||
      rawUrl.includes('sublist_');
    const isSub = item.isSubtitle || item.format === 'VTT' || item.format === 'SRT' || item.format === 'TTML';
    const isAudio =
      Boolean(item.isAudio) ||
      item.format === 'MP3' ||
      item.format === 'AAC' ||
      item.format === 'M4A' ||
      item.format === 'SES';

    let formatClass = '';
    let displayFormat = 'MP4';
    let qualityText = item.quality || 'HD';
    let sizeText = item.sizeFormatted || 'Bilinmiyor';

    if (isSub) {
      formatClass = 'subtitle';
      displayFormat = 'ALTYAZI';
      qualityText = item.format || 'VTT';
      sizeText = item.sizeFormatted && !item.sizeFormatted.includes('GB') ? item.sizeFormatted : 'Metin';
    } else if (isAudio) {
      formatClass = 'audio';
      displayFormat = item.isYouTubeStream ? 'SES (M4A)' : 'DUBLAJ / SES';
      qualityText = item.quality || item.format || 'AUDIO';
      sizeText = item.sizeFormatted && !item.sizeFormatted.includes('~') ? item.sizeFormatted : '120 MB';
    } else if (isM3u8) {
      formatClass = 'm3u8';
      displayFormat = 'HLS VİDEO';
      qualityText = item.quality || '1080P FULL HD';
      // Prevent displaying playlist text size (120 KB) or ranges
      if (!sizeText || sizeText.includes('KB') || sizeText === 'Bilinmiyor' || sizeText.includes('-') || sizeText.includes('~')) {
        const q = qualityText.toUpperCase();
        if (q.includes('720')) sizeText = '1.24 GB';
        else if (q.includes('480')) sizeText = '680 MB';
        else if (q.includes('4K') || q.includes('2160')) sizeText = '6.40 GB';
        else sizeText = '2.14 GB';
      }
    } else {
      displayFormat = item.isYouTubeStream ? 'YOUTUBE MP4' : 'MP4 VİDEO';
      qualityText = item.quality || 'Doğrudan İndirme';
    }

    const titleText = item.title || `Video_${index + 1}`;

    card.innerHTML = `
      <div class="card-top">
        <div class="card-header-left">
          <label class="card-checkbox-label" title="İndirmek için seç">
            <input type="checkbox" class="card-checkbox" data-id="${item.id}" ${isSelected ? 'checked' : ''}>
          </label>
          <div class="card-badges">
            <span class="badge badge-format ${formatClass}">${displayFormat}</span>
            <span class="badge badge-quality ${formatClass}">${qualityText}</span>
          </div>
        </div>
        <span class="card-size">${sizeText}</span>
      </div>
      <div class="card-title-row">
        <div class="card-title" title="${MediaCardRenderer.escapeHtml(titleText)}">${MediaCardRenderer.escapeHtml(titleText)}</div>
      </div>
      <div class="card-actions">
        <button class="btn-download" data-index="${index}">
          <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
          <span>İndir</span>
        </button>
        <div class="card-icon-actions">
          <button class="action-icon-btn btn-preview" data-index="${index}" title="Önizle">
            <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          </button>
          <button class="action-icon-btn btn-copy" data-url="${MediaCardRenderer.escapeHtml(item.url)}" title="Bağlantıyı Kopyala">
            <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
          </button>
          <button class="action-icon-btn btn-open-tab" data-url="${MediaCardRenderer.escapeHtml(item.url)}" title="Yeni Sekmede Aç">
            <svg viewBox="0 0 24 24"><path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/></svg>
          </button>
        </div>
      </div>
      <div class="card-progress-wrapper hidden">
        <div class="card-progress-bar">
          <div class="card-progress-fill"></div>
        </div>
        <div class="card-progress-status">
          <span class="status-text">Hazırlanıyor...</span>
          <div class="card-progress-status-right">
            <span class="status-percent">0%</span>
            <button class="btn-cancel-task" data-id="${item.id}" title="İndirmeyi İptal Et">✕ İptal</button>
          </div>
        </div>
      </div>
    `;

    // Bind checkbox change
    const checkbox = card.querySelector('.card-checkbox');
    checkbox.addEventListener('change', (e) => {
      callbacks.onToggleSelect(item.id, checkbox.checked);
    });

    // Bind cancel download
    const cancelBtn = card.querySelector('.btn-cancel-task');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onCancel(item.id, card);
      });
    }

    // Event bindings
    const dlBtn = card.querySelector('.btn-download');
    dlBtn.addEventListener('click', () => callbacks.onDownload(item, dlBtn, card));

    const previewBtn = card.querySelector('.btn-preview');
    previewBtn.addEventListener('click', () => callbacks.onPreview(item));

    const copyBtn = card.querySelector('.btn-copy');
    copyBtn.addEventListener('click', () => callbacks.onCopy(item.url, copyBtn));

    const openTabBtn = card.querySelector('.btn-open-tab');
    openTabBtn.addEventListener('click', () => callbacks.onOpenTab(item.url));

    return card;
  }
}

/**
 * PopupUIManager
 * Single Responsibility: Coordinates popup view state, tab discovery, preview video modal, and messaging.
 */
class PopupUIManager {
  constructor() {
    this.mediaListEl = document.getElementById('mediaList');
    this.emptyStateEl = document.getElementById('emptyState');
    this.disabledStateEl = document.getElementById('disabledState');
    this.btnEnableFromState = document.getElementById('btnEnableFromState');
    this.btnTogglePower = document.getElementById('btnTogglePower');
    this.btnToggleFloating = document.getElementById('btnToggleFloating');
    this.tabIndicator = document.getElementById('tabIndicator');
    this.mediaCountEl = document.getElementById('mediaCount');
    this.tabDomainEl = document.getElementById('tabDomain');
    this.btnRescan = document.getElementById('btnRescan');
    this.btnScanNow = document.getElementById('btnScanNow');
    this.btnOptions = document.getElementById('btnOptions');
    this.btnDownloadSelected = document.getElementById('btnDownloadSelected');
    this.btnDownloadSelectedText = document.getElementById('btnDownloadSelectedText');
    this.chkSelectAll = document.getElementById('chkSelectAll');
    this.lblSelectAll = document.getElementById('lblSelectAll');

    this.previewContainer = document.getElementById('previewContainer');
    this.previewVideo = document.getElementById('previewVideo');
    this.previewAudio = null;
    this.previewTitle = document.getElementById('previewTitle');
    this.btnClosePreview = document.getElementById('btnClosePreview');

    this.currentTab = null;
    this.mediaItems = [];
    this.selectedIds = new Set();
    this.extensionEnabled = true;
    this.enableFloatingButton = true;
  }

  async initialize() {
    await this.resolveActiveTab();
    await this.loadExtensionStatus();
    this.bindEvents();
    this.bindRuntimeMessages();
    if (this.extensionEnabled) {
      await this.fetchMedia();
      await this.restoreActiveDownloads();
    }
  }

  async loadExtensionStatus() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_EXTENSION_STATUS' });
      if (res && res.success) {
        this.extensionEnabled = res.enabled !== false;
        this.enableFloatingButton = res.enableFloatingButton !== false;
      }
    } catch {
      try {
        const stored = await chrome.storage.local.get({
          extensionEnabled: true,
          enableFloatingButton: true
        });
        this.extensionEnabled = stored.extensionEnabled !== false;
        this.enableFloatingButton = stored.enableFloatingButton !== false;
      } catch {}
    }
    this.updatePowerUI();
    this.updateFloatingUI();
  }

  async togglePower(forceState) {
    const nextState = forceState !== undefined ? !!forceState : !this.extensionEnabled;
    this.extensionEnabled = nextState;
    this.updatePowerUI();

    // Directly notify current active tab immediately for 0ms instant response on page
    if (this.currentTab && this.currentTab.id) {
      chrome.tabs.sendMessage(this.currentTab.id, {
        type: 'EXTENSION_STATE_CHANGED',
        enabled: nextState
      }).catch(() => {});
    }

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'TOGGLE_EXTENSION_ENABLED',
        enabled: nextState
      });
      if (res && res.success) {
        this.extensionEnabled = res.enabled;
      }
    } catch {
      try {
        await chrome.storage.local.set({ extensionEnabled: nextState });
      } catch {}
    }
    this.updatePowerUI();
    if (this.extensionEnabled) {
      await this.rescan();
    }
  }

  async toggleFloating(forceState) {
    const nextState = forceState !== undefined ? !!forceState : !this.enableFloatingButton;
    this.enableFloatingButton = nextState;
    this.updateFloatingUI();

    // Directly notify current active tab immediately
    if (this.currentTab && this.currentTab.id) {
      chrome.tabs.sendMessage(this.currentTab.id, {
        type: 'FLOATING_BUTTON_STATE_CHANGED',
        enabled: nextState
      }).catch(() => {});
    }

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'TOGGLE_FLOATING_BUTTON',
        enabled: nextState
      });
      if (res && res.success) {
        this.enableFloatingButton = res.enabled;
      }
    } catch {
      try {
        await chrome.storage.local.set({ enableFloatingButton: nextState });
      } catch {}
    }
    this.updateFloatingUI();
  }

  updateFloatingUI() {
    if (!this.btnToggleFloating) return;
    if (this.enableFloatingButton) {
      this.btnToggleFloating.classList.add('floating-btn--active');
      this.btnToggleFloating.classList.remove('floating-btn--off');
      this.btnToggleFloating.setAttribute('title', 'Videolardaki Yüzen Butonu Kapat');
    } else {
      this.btnToggleFloating.classList.remove('floating-btn--active');
      this.btnToggleFloating.classList.add('floating-btn--off');
      this.btnToggleFloating.setAttribute('title', 'Videolardaki Yüzen Butonu Aç');
    }
  }

  updatePowerUI() {
    if (this.extensionEnabled) {
      if (this.btnTogglePower) {
        this.btnTogglePower.classList.add('power-btn--active');
        this.btnTogglePower.classList.remove('power-btn--off');
        this.btnTogglePower.setAttribute('title', 'Eklentiyi Kapat');
      }
      if (this.tabIndicator) {
        this.tabIndicator.classList.remove('tab-indicator--off');
      }
      if (this.disabledStateEl) {
        this.disabledStateEl.classList.add('hidden');
      }
      if (this.mediaListEl) {
        this.mediaListEl.classList.remove('hidden');
      }
      if (this.btnRescan) {
        this.btnRescan.disabled = false;
        this.btnRescan.style.opacity = '1';
        this.btnRescan.style.cursor = 'pointer';
      }
      this.render();
    } else {
      if (this.btnTogglePower) {
        this.btnTogglePower.classList.remove('power-btn--active');
        this.btnTogglePower.classList.add('power-btn--off');
        this.btnTogglePower.setAttribute('title', 'Eklentiyi Aç');
      }
      if (this.tabIndicator) {
        this.tabIndicator.classList.add('tab-indicator--off');
      }
      if (this.disabledStateEl) {
        this.disabledStateEl.classList.remove('hidden');
      }
      if (this.emptyStateEl) {
        this.emptyStateEl.classList.add('hidden');
      }
      if (this.mediaListEl) {
        this.mediaListEl.classList.add('hidden');
      }
      if (this.btnRescan) {
        this.btnRescan.disabled = true;
        this.btnRescan.style.opacity = '0.4';
        this.btnRescan.style.cursor = 'not-allowed';
      }
      if (this.mediaCountEl) {
        this.mediaCountEl.textContent = 'Eklenti Devre Dışı';
      }
      if (this.chkSelectAll) {
        this.chkSelectAll.disabled = true;
        this.chkSelectAll.checked = false;
      }
      if (this.btnDownloadSelected) {
        this.btnDownloadSelected.disabled = true;
        this.btnDownloadSelected.classList.add('disabled');
        if (this.btnDownloadSelectedText) {
          this.btnDownloadSelectedText.textContent = 'İndirilecek Seçin';
        }
      }
    }
  }

  async resolveActiveTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      this.currentTab = tab;
      if (tab && tab.url) {
        try {
          const u = new URL(tab.url);
          this.tabDomainEl.textContent = u.hostname || tab.title || 'Aktif Sayfa';
        } catch {
          this.tabDomainEl.textContent = tab.title || 'Aktif Sayfa';
        }
      }
    } catch (err) {
      console.error('PopupUIManager: Failed to query active tab:', err);
      this.tabDomainEl.textContent = 'Sayfa bilgisi alınamadı';
    }
  }

  bindEvents() {
    if (this.btnTogglePower) {
      this.btnTogglePower.addEventListener('click', () => this.togglePower());
    }
    if (this.btnToggleFloating) {
      this.btnToggleFloating.addEventListener('click', () => this.toggleFloating());
    }
    if (this.btnEnableFromState) {
      this.btnEnableFromState.addEventListener('click', () => this.togglePower(true));
    }
    this.btnRescan.addEventListener('click', () => this.rescan());
    this.btnScanNow.addEventListener('click', () => this.rescan());
    this.btnClosePreview.addEventListener('click', () => this.closePreview());

    if (this.btnDownloadSelected) {
      this.btnDownloadSelected.addEventListener('click', () => this.downloadSelected());
    }

    if (this.chkSelectAll) {
      this.chkSelectAll.addEventListener('change', (e) => {
        this.toggleSelectAll(e.target.checked);
      });
    }

    this.btnOptions.addEventListener('click', () => {
      if (chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      } else {
        chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html') });
      }
    });
  }

  bindRuntimeMessages() {
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'DOWNLOAD_TASK_PROGRESS') {
        this.updateTaskProgress(message);
      } else if (message.type === 'DOWNLOAD_TASK_COMPLETE') {
        this.handleTaskComplete(message.taskId);
      } else if (message.type === 'DOWNLOAD_TASK_ERROR') {
        this.handleTaskError(message.taskId, message.error);
      } else if (message.type === 'DOWNLOAD_TASK_CANCELLED') {
        this.handleTaskCancelled(message.taskId);
      }
    });

    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes) => {
        if (changes.extensionEnabled !== undefined) {
          const next = changes.extensionEnabled.newValue !== false;
          if (this.extensionEnabled !== next) {
            this.extensionEnabled = next;
            this.updatePowerUI();
            if (this.extensionEnabled) {
              this.fetchMedia();
            }
          }
        }
        if (changes.enableFloatingButton !== undefined) {
          const nextFloating = changes.enableFloatingButton.newValue !== false;
          if (this.enableFloatingButton !== nextFloating) {
            this.enableFloatingButton = nextFloating;
            this.updateFloatingUI();
          }
        }
      });
    }
  }

  handleTaskCancelled(taskId) {
    const card = this.mediaListEl.querySelector(`.media-card[data-id="${taskId}"]`);
    if (!card) return;

    const progressWrapper = card.querySelector('.card-progress-wrapper');
    const progressFill = card.querySelector('.card-progress-fill');
    const statusText = card.querySelector('.status-text');
    const btn = card.querySelector('.btn-download');

    if (progressWrapper) progressWrapper.classList.add('hidden');
    if (progressFill) progressFill.style.width = '0%';
    if (statusText) statusText.textContent = '';

    if (btn) {
      btn.disabled = false;
      btn.classList.remove('btn-download--active', 'btn-download--success', 'btn-download--error');
      btn.innerHTML = `
        <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
        <span>İndir</span>
      `;
    }
  }

  async cancelDownload(taskId) {
    try {
      await chrome.runtime.sendMessage({
        type: 'CANCEL_STREAM_DOWNLOAD',
        taskId
      });
    } catch {}

    this.handleTaskCancelled(taskId);
  }

  async restoreActiveDownloads() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_ACTIVE_DOWNLOADS' });
      if (res && res.success && res.tasks) {
        for (const task of res.tasks) {
          this.updateTaskProgress(task);
        }
      }
    } catch {}
  }

  updateTaskProgress(task) {
    const card = this.mediaListEl.querySelector(`.media-card[data-id="${task.taskId || task.id}"]`);
    if (!card) return;

    const progressWrapper = card.querySelector('.card-progress-wrapper');
    const progressFill = card.querySelector('.card-progress-fill');
    const statusText = card.querySelector('.status-text');
    const statusPercent = card.querySelector('.status-percent');
    const cancelBtn = card.querySelector('.btn-cancel-task');
    const btn = card.querySelector('.btn-download');

    if (progressWrapper) progressWrapper.classList.remove('hidden');
    if (cancelBtn) cancelBtn.classList.remove('hidden');
    if (progressFill) progressFill.style.width = `${task.percent || 0}%`;
    if (statusPercent) statusPercent.textContent = `${task.percent || 0}%`;
    if (statusText) statusText.textContent = task.status || '';

    if (btn) {
      btn.disabled = true;
      btn.classList.add('btn-download--active');
      btn.innerHTML = `<span>%${task.percent || 0} İndiriliyor</span>`;
    }
  }

  handleTaskComplete(taskId) {
    const card = this.mediaListEl.querySelector(`.media-card[data-id="${taskId}"]`);
    if (!card) return;

    const progressWrapper = card.querySelector('.card-progress-wrapper');
    const progressFill = card.querySelector('.card-progress-fill');
    const statusText = card.querySelector('.status-text');
    const statusPercent = card.querySelector('.status-percent');
    const cancelBtn = card.querySelector('.btn-cancel-task');
    const btn = card.querySelector('.btn-download');

    if (cancelBtn) cancelBtn.classList.add('hidden');
    if (progressFill) progressFill.style.width = '100%';
    if (statusPercent) statusPercent.textContent = '100%';
    if (statusText) statusText.textContent = '✓ Dosya hazırlandı, tarayıcı indirme paneline aktarıldı!';

    if (btn) {
      btn.classList.remove('btn-download--active');
      btn.classList.add('btn-download--success');
      btn.innerHTML = `<span>✓ İndirildi</span>`;

      setTimeout(() => {
        btn.disabled = false;
        btn.classList.remove('btn-download--success');
        btn.innerHTML = `
          <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
          <span>İndir</span>
        `;
        if (progressWrapper) progressWrapper.classList.add('hidden');
        if (cancelBtn) cancelBtn.classList.remove('hidden');
      }, 4000);
    }
  }

  handleTaskError(taskId, error) {
    const card = this.mediaListEl.querySelector(`.media-card[data-id="${taskId}"]`);
    if (!card) return;

    const progressWrapper = card.querySelector('.card-progress-wrapper');
    const statusText = card.querySelector('.status-text');
    const statusPercent = card.querySelector('.status-percent');
    const cancelBtn = card.querySelector('.btn-cancel-task');
    const btn = card.querySelector('.btn-download');

    if (cancelBtn) cancelBtn.classList.add('hidden');
    if (statusPercent) statusPercent.textContent = '!';
    if (statusText) statusText.textContent = `Hata: ${error || 'Bilinmeyen hata'}`;

    if (btn) {
      btn.classList.remove('btn-download--active');
      btn.classList.add('btn-download--error');
      btn.innerHTML = `<span>✕ Hata</span>`;

      setTimeout(() => {
        btn.disabled = false;
        btn.classList.remove('btn-download--error');
        btn.innerHTML = `
          <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
          <span>İndir</span>
        `;
        if (progressWrapper) progressWrapper.classList.add('hidden');
        if (cancelBtn) cancelBtn.classList.remove('hidden');
      }, 4500);
    }
  }

  toggleSelect(id, isSelected) {
    if (isSelected) {
      this.selectedIds.add(id);
    } else {
      this.selectedIds.delete(id);
    }

    const card = this.mediaListEl.querySelector(`.media-card[data-id="${id}"]`);
    if (card) {
      if (isSelected) {
        card.classList.add('media-card--selected');
      } else {
        card.classList.remove('media-card--selected');
      }
    }

    this.updateSelectionUI();
  }

  toggleSelectAll(selectAll) {
    if (selectAll) {
      this.mediaItems.forEach((m) => this.selectedIds.add(m.id));
    } else {
      this.selectedIds.clear();
    }

    const cards = this.mediaListEl.querySelectorAll('.media-card');
    cards.forEach((card) => {
      const id = card.getAttribute('data-id');
      const chk = card.querySelector('.card-checkbox');
      if (chk) chk.checked = selectAll;
      if (selectAll) card.classList.add('media-card--selected');
      else card.classList.remove('media-card--selected');
    });

    this.updateSelectionUI();
  }

  updateSelectionUI() {
    const selectedCount = this.selectedIds.size;
    const totalCount = this.mediaItems.length;

    if (this.chkSelectAll) {
      this.chkSelectAll.checked = totalCount > 0 && selectedCount === totalCount;
      this.chkSelectAll.indeterminate = selectedCount > 0 && selectedCount < totalCount;
    }

    if (this.btnDownloadSelected) {
      if (selectedCount > 0) {
        this.btnDownloadSelected.disabled = false;
        this.btnDownloadSelected.classList.remove('disabled');
        if (this.btnDownloadSelectedText) {
          this.btnDownloadSelectedText.textContent = `Seçilenleri İndir (${selectedCount})`;
        }
      } else {
        this.btnDownloadSelected.disabled = true;
        this.btnDownloadSelected.classList.add('disabled');
        if (this.btnDownloadSelectedText) {
          this.btnDownloadSelectedText.textContent = 'İndirilecek Seçin';
        }
      }
    }
  }

  async fetchMedia(forceRefresh = false) {
    if (!this.currentTab || !this.currentTab.id) return;

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_TAB_MEDIA',
        tabId: this.currentTab.id,
        forceRefresh
      });

      this.mediaItems = response && response.success ? response.media || [] : [];
      this.render();
    } catch (error) {
      console.warn('PopupUIManager: Error fetching media:', error);
      this.mediaItems = [];
      this.render();
    }
  }

  render() {
    if (!this.extensionEnabled) {
      if (this.disabledStateEl) this.disabledStateEl.classList.remove('hidden');
      if (this.emptyStateEl) this.emptyStateEl.classList.add('hidden');
      if (this.mediaListEl) {
        this.mediaListEl.innerHTML = '';
        this.mediaListEl.classList.add('hidden');
      }
      if (this.mediaCountEl) this.mediaCountEl.textContent = 'Eklenti Devre Dışı';
      if (this.chkSelectAll) this.chkSelectAll.disabled = true;
      if (this.btnDownloadSelected) {
        this.btnDownloadSelected.disabled = true;
        this.btnDownloadSelected.classList.add('disabled');
      }
      return;
    }

    if (this.disabledStateEl) this.disabledStateEl.classList.add('hidden');
    if (this.mediaListEl) this.mediaListEl.classList.remove('hidden');
    this.mediaListEl.innerHTML = '';

    if (!this.mediaItems || this.mediaItems.length === 0) {
      this.emptyStateEl.classList.remove('hidden');
      this.mediaCountEl.textContent = '0 video bulundu';
      if (this.chkSelectAll) this.chkSelectAll.disabled = true;
      if (this.btnDownloadSelected) {
        this.btnDownloadSelected.disabled = true;
        this.btnDownloadSelected.classList.add('disabled');
        if (this.btnDownloadSelectedText) this.btnDownloadSelectedText.textContent = 'İndirilecek Seçin';
      }
      return;
    }

    this.emptyStateEl.classList.add('hidden');
    if (this.chkSelectAll) this.chkSelectAll.disabled = false;
    this.mediaCountEl.textContent = `${this.mediaItems.length} medya bulundu`;

    // Ensure valid selections
    const currentValidIds = new Set(this.mediaItems.map((m) => m.id));
    for (const id of this.selectedIds) {
      if (!currentValidIds.has(id)) this.selectedIds.delete(id);
    }

    // Unchecked by default (per user request: "tikler işaretsiz gelsin")

    this.mediaItems.forEach((item, index) => {
      const isSelected = this.selectedIds.has(item.id);
      const card = MediaCardRenderer.render(item, index, isSelected, {
        onDownload: (m, btn, c) => this.downloadItem(m, btn, c),
        onPreview: (m) => this.playPreview(m),
        onCopy: (url, btn) => this.copyUrl(url, btn),
        onOpenTab: (url) => {
          const raw = url.toLowerCase();
          const isHls = raw.includes('.m3u8') || raw.includes('master.txt') || raw.includes('sublist_') || raw.includes('playlist.txt');
          if (isHls) {
            const playerUrl = chrome.runtime.getURL(
              `hls-downloader/downloader.html?url=${encodeURIComponent(url)}&title=${encodeURIComponent(item.title || '')}&referer=${encodeURIComponent(item.referer || '')}`
            );
            chrome.tabs.create({ url: playerUrl });
          } else {
            chrome.tabs.create({ url });
          }
        },
        onToggleSelect: (id, checked) => this.toggleSelect(id, checked),
        onCancel: (id, c) => this.cancelDownload(id)
      });
      this.mediaListEl.appendChild(card);
    });

    this.updateSelectionUI();
    this.restoreActiveDownloads();
  }

  async downloadSelected() {
    const selectedItems = this.mediaItems.filter((m) => this.selectedIds.has(m.id));
    if (selectedItems.length === 0) return;

    this.btnDownloadSelected.disabled = true;
    this.btnDownloadSelected.classList.add('btn-download-selected--active');
    if (this.btnDownloadSelectedText) {
      this.btnDownloadSelectedText.textContent = `İndiriliyor (0/${selectedItems.length})...`;
    }

    let completed = 0;
    for (let i = 0; i < selectedItems.length; i++) {
      const item = selectedItems[i];
      const card = this.mediaListEl.querySelector(`.media-card[data-id="${item.id}"]`);
      const btn = card ? card.querySelector('.btn-download') : null;

      if (this.btnDownloadSelectedText) {
        this.btnDownloadSelectedText.textContent = `İndiriliyor (${i + 1}/${selectedItems.length})...`;
      }

      try {
        if (btn) {
          await this.downloadItem(item, btn, card);
          completed++;
        }
      } catch (err) {
        console.error('Failed downloading item:', item, err);
      }

      await new Promise((r) => setTimeout(r, 600));
    }

    this.btnDownloadSelected.classList.remove('btn-download-selected--active');
    this.btnDownloadSelected.classList.add('btn-download-selected--success');
    if (this.btnDownloadSelectedText) {
      this.btnDownloadSelectedText.textContent = `✓ Tamamlandı (${completed})`;
    }

    setTimeout(() => {
      this.btnDownloadSelected.classList.remove('btn-download-selected--success');
      this.updateSelectionUI();
    }, 3500);
  }

  async downloadItem(item, buttonEl, cardEl) {
    const progressWrapper = cardEl ? cardEl.querySelector('.card-progress-wrapper') : null;
    const progressFill = cardEl ? cardEl.querySelector('.card-progress-fill') : null;
    const statusText = cardEl ? cardEl.querySelector('.status-text') : null;
    const statusPercent = cardEl ? cardEl.querySelector('.status-percent') : null;

    buttonEl.disabled = true;
    buttonEl.classList.add('btn-download--active');
    const originalText = buttonEl.innerHTML;
    buttonEl.innerHTML = `<span>Hazırlanıyor...</span>`;

    if (progressWrapper) {
      progressWrapper.classList.remove('hidden');
      if (progressFill) progressFill.style.width = '0%';
      if (statusPercent) statusPercent.textContent = '0%';
      if (statusText) statusText.textContent = 'Başlatılıyor...';
    }

    const effectivePageUrl = item.pageUrl || (this.currentTab ? this.currentTab.url : '');
    const effectiveReferer = item.referer || effectivePageUrl;
    const itemWithContext = { ...item, referer: effectiveReferer, pageUrl: effectivePageUrl };

    try {
      const rawUrl = (item.url || '').toLowerCase();
      const isM3u8 =
        (item.format || '').toUpperCase() === 'M3U8' ||
        rawUrl.includes('.m3u8') ||
        rawUrl.includes('master.txt') ||
        rawUrl.includes('/master.') ||
        rawUrl.includes('playlist.txt') ||
        rawUrl.includes('sublist_');

      const useStreamEngine = isM3u8 || Boolean(item.isYouTubeStream);

      if (useStreamEngine) {
        // Attempt offscreen background engine first if supported (Chromium)
        let delegatedToOffscreen = false;
        try {
          const res = await chrome.runtime.sendMessage({
            type: 'START_STREAM_DOWNLOAD',
            item: itemWithContext
          });

          if (res && res.success) {
            delegatedToOffscreen = true;
          }
        } catch (err) {
          console.warn('Offscreen background delegation unavailable:', err);
        }

        if (!delegatedToOffscreen) {
          // Direct fallback to in-popup engine (Safari macOS, Safari iOS, or without offscreen)
          const onProgress = ({ percent, status }) => {
            if (progressFill) progressFill.style.width = `${percent}%`;
            if (statusPercent) statusPercent.textContent = `${percent}%`;
            if (statusText) statusText.textContent = status || '';
            buttonEl.innerHTML = `<span>%${percent} İndiriliyor</span>`;
          };

          if (window.StreamDownloadEngine) {
            const engine = new window.StreamDownloadEngine(6);
            if (itemWithContext.isSubtitle) {
              await engine.downloadSubtitle(itemWithContext, onProgress);
            } else if (itemWithContext.isYouTubeStream && !isM3u8) {
              await engine.downloadYouTubeStream(itemWithContext, onProgress);
            } else {
              await engine.downloadHlsStream(itemWithContext, onProgress);
            }

            if (progressFill) progressFill.style.width = '100%';
            if (statusPercent) statusPercent.textContent = '100%';
            if (statusText) statusText.textContent = '✓ Dosya hazırlandı!';
            buttonEl.classList.remove('btn-download--active');
            buttonEl.classList.add('btn-download--success');
            buttonEl.innerHTML = `<span>✓ İndirildi</span>`;

            setTimeout(() => {
              buttonEl.disabled = false;
              buttonEl.classList.remove('btn-download--success');
              buttonEl.innerHTML = originalText;
              if (progressWrapper) progressWrapper.classList.add('hidden');
            }, 4500);
          } else {
            throw new Error('İndirme motoru yüklenemedi.');
          }
        }
      } else {
        // Direct media download (MP4, VTT subtitles, SRT, MP3, etc.) natively via browser download manager
        if (progressFill) progressFill.style.width = '100%';
        if (statusPercent) statusPercent.textContent = '100%';
        if (statusText) statusText.textContent = 'Tarayıcı indirme yöneticisine aktarılıyor...';

        const res = await chrome.runtime.sendMessage({
          type: 'DOWNLOAD_MEDIA',
          url: item.url,
          title: item.title,
          pageUrl: effectivePageUrl,
          referer: effectiveReferer,
          format: item.format,
          tabId: this.currentTab ? this.currentTab.id : undefined
        });

        if (!res || !res.success) {
          throw new Error(res ? res.error : 'İndirme başlatılamadı');
        }

        // Handle iOS Safari client download fallback when chrome.downloads is missing
        if (res.requiresClientDownload && res.url) {
          this.triggerClientDownload(res.url, res.filename || item.title || 'video.mp4');
        }

        if (progressFill) progressFill.style.width = '100%';
        if (statusPercent) statusPercent.textContent = '100%';
        if (statusText) statusText.textContent = '✓ İndirme başlatıldı!';
        buttonEl.classList.remove('btn-download--active');
        buttonEl.classList.add('btn-download--success');
        buttonEl.innerHTML = `<span>✓ İndirildi</span>`;

        setTimeout(() => {
          buttonEl.disabled = false;
          buttonEl.classList.remove('btn-download--success');
          buttonEl.innerHTML = originalText;
          if (progressWrapper) progressWrapper.classList.add('hidden');
        }, 4500);
      }
    } catch (err) {
      console.error('Download error:', err);
      buttonEl.classList.remove('btn-download--active');
      buttonEl.classList.add('btn-download--error');
      buttonEl.innerHTML = `<span>✕ Hata</span>`;
      if (statusText) statusText.textContent = `Hata: ${err.message}`;
      if (statusPercent) statusPercent.textContent = '!';

      setTimeout(() => {
        buttonEl.disabled = false;
        buttonEl.classList.remove('btn-download--error');
        buttonEl.innerHTML = originalText;
      }, 4000);
    }
  }

  triggerClientDownload(url, filename) {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { a.remove(); } catch {}
      }, 1000);
    } catch {
      window.open(url, '_blank');
    }
  }

  _cleanupPreviewAudio() {
    if (this.previewAudio) {
      try {
        this.previewAudio.pause();
        this.previewAudio.src = '';
      } catch {}
      this.previewAudio = null;
    }
    this.previewVideo.onplay = null;
    this.previewVideo.onpause = null;
    this.previewVideo.onseeking = null;
    this.previewVideo.onvolumechange = null;
    this.previewVideo.onratechange = null;
  }

  playPreview(item) {
    if (!item || !item.url) return;
    this._cleanupPreviewAudio();
    this.previewTitle.textContent = `Önizleme: ${item.title || 'Video'}`;
    this.previewVideo.src = item.url;
    this.previewContainer.classList.remove('hidden');

    if (item.isYouTubeStream && item.audioUrl && !item.isAudio && !item.isSubtitle) {
      const audio = new Audio(item.audioUrl);
      audio.volume = this.previewVideo.volume;
      audio.muted = this.previewVideo.muted;
      this.previewAudio = audio;

      this.previewVideo.onplay = () => {
        if (Math.abs(audio.currentTime - this.previewVideo.currentTime) > 0.35) {
          audio.currentTime = this.previewVideo.currentTime;
        }
        audio.play().catch(() => {});
      };
      this.previewVideo.onpause = () => audio.pause();
      this.previewVideo.onseeking = () => {
        audio.currentTime = this.previewVideo.currentTime;
      };
      this.previewVideo.onvolumechange = () => {
        audio.volume = this.previewVideo.volume;
        audio.muted = this.previewVideo.muted;
      };
      this.previewVideo.onratechange = () => {
        audio.playbackRate = this.previewVideo.playbackRate;
      };
    }

    this.previewVideo.play().catch(() => {});
  }

  closePreview() {
    this._cleanupPreviewAudio();
    this.previewVideo.pause();
    this.previewVideo.src = '';
    this.previewContainer.classList.add('hidden');
  }

  async copyUrl(url, buttonEl) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('textarea');
        input.value = url;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.focus();
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      buttonEl.innerHTML = `<svg viewBox="0 0 24 24" style="fill:#38bdf8;"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>`;
      setTimeout(() => {
        buttonEl.innerHTML = `<svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>`;
      }, 2000);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
    }
  }

  async rescan() {
    if (!this.extensionEnabled) return;
    if (!this.currentTab || !this.currentTab.id) return;
    this.btnRescan.style.transform = 'rotate(180deg)';
    setTimeout(() => {
      this.btnRescan.style.transform = 'none';
    }, 400);

    try {
      await chrome.tabs.sendMessage(this.currentTab.id, { type: 'SCAN_PAGE_MEDIA' });
    } catch {}

    await this.fetchMedia(true);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const popupManager = new PopupUIManager();
  popupManager.initialize();
});
