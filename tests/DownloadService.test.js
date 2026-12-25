import test from 'node:test';
import assert from 'node:assert/strict';
import { setupChromeMock } from './chrome-mock.js';
import { StorageService } from '../background/services/StorageService.js';
import { HeaderRuleService } from '../background/services/HeaderRuleService.js';
import { DownloadService } from '../background/services/DownloadService.js';

test('DownloadService.resolveActiveTabMedia prioritizes video streams over audio and subtitles', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const headerRule = new HeaderRuleService();
  const downloadService = new DownloadService(headerRule, storage);

  // Tab with subtitle, audio dub, and main video stream
  await storage.saveTabMedia(10, [
    { id: 'sub', url: 'https://example.com/sub.vtt', isSubtitle: true, format: 'VTT' },
    { id: 'aud', url: 'https://example.com/dub.aac', isAudio: true, format: 'AAC' },
    { id: 'vid', url: 'https://example.com/movie.mp4', format: 'MP4' }
  ]);

  const resolved = await downloadService.resolveActiveTabMedia(10);
  assert.notEqual(resolved, null);
  assert.equal(resolved.id, 'vid', 'Must prioritize video stream over audio and subtitles');
});

test('DownloadService.executeDownload triggers chrome.downloads for direct MP4 videos', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const headerRule = new HeaderRuleService();
  const downloadService = new DownloadService(headerRule, storage);

  const result = await downloadService.executeDownload({
    url: 'https://cdn.example.com/video.mp4',
    title: 'Dr. Stone S03E01',
    format: 'MP4',
    pageUrl: 'https://example.com/watch'
  });

  assert.equal(result.success, true);
  assert.equal(chrome.downloads.downloadsHistory.length, 1);
  const dl = chrome.downloads.downloadsHistory[0];
  assert.equal(dl.url, 'https://cdn.example.com/video.mp4');
  assert.match(dl.filename, /\.mp4$/, 'Filename must have .mp4 extension');
  assert.equal(dl.filename.includes('Dr. Stone'), true);
});

test('DownloadService.executeDownload falls back to client download when chrome.downloads is unavailable (iOS Safari mode)', async () => {
  setupChromeMock();
  const originalDownloads = chrome.downloads;
  delete chrome.downloads; // Simulate iOS Safari where chrome.downloads API does not exist

  try {
    const storage = new StorageService();
    const headerRule = new HeaderRuleService();
    const downloadService = new DownloadService(headerRule, storage);

    const result = await downloadService.executeDownload({
      url: 'https://cdn.example.com/mobile-video.mp4',
      title: 'iPhone Safari Video',
      format: 'MP4',
      pageUrl: 'https://example.com/watch'
    });

    assert.equal(result.success, true);
    assert.equal(result.requiresClientDownload, true);
    assert.equal(result.url, 'https://cdn.example.com/mobile-video.mp4');
    assert.match(result.filename, /\.mp4$/);
    assert.equal(result.filename.includes('iPhone Safari Video'), true);
  } finally {
    chrome.downloads = originalDownloads;
  }
});
