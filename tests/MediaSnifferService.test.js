import test from 'node:test';
import assert from 'node:assert/strict';
import { setupChromeMock } from './chrome-mock.js';
import { StorageService } from '../background/services/StorageService.js';
import { MediaSnifferService } from '../background/services/MediaSnifferService.js';

test('MediaSnifferService filters segment chunks and tiny non-manifest files', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const sniffer = new MediaSnifferService(storage);

  chrome.tabs.tabsMap.set(1, { id: 1, title: 'Test Video Page', url: 'https://example.com/watch' });

  // 1. Should reject segment chunk
  await sniffer.registerMedia(1, {
    url: 'https://cdn.example.com/hls/segment_001.ts',
    mimeType: 'video/mp2t',
    format: 'TS'
  });
  let media = await storage.getTabMedia(1);
  assert.equal(media.length, 0, 'Must ignore segment chunks');

  // 2. Should reject tiny non-manifest video (< 150KB)
  await sniffer.registerMedia(1, {
    url: 'https://cdn.example.com/ad-button-hover.mp4',
    mimeType: 'video/mp4',
    format: 'MP4',
    size: 50 * 1024 // 50 KB
  });
  media = await storage.getTabMedia(1);
  assert.equal(media.length, 0, 'Must ignore tiny ad/button video files');

  // 3. Should accept legitimate video (> 150KB)
  await sniffer.registerMedia(1, {
    url: 'https://cdn.example.com/main-movie.mp4',
    mimeType: 'video/mp4',
    format: 'MP4',
    size: 25 * 1024 * 1024 // 25 MB
  });
  media = await storage.getTabMedia(1);
  assert.equal(media.length, 1);
  assert.equal(media[0].format, 'MP4');
});

test('MediaSnifferService handles multiple distinct videos on the same page/CDN path', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const sniffer = new MediaSnifferService(storage);

  chrome.tabs.tabsMap.set(2, { id: 2, title: 'Multi Video Page', url: 'https://news.example.com/stories' });

  // Video A
  await sniffer.registerMedia(2, {
    url: 'https://cdn.example.com/videos/interview1.m3u8',
    format: 'M3U8',
    mimeType: 'application/x-mpegurl',
    title: 'Interview 1'
  });

  // Video B on the same CDN directory
  await sniffer.registerMedia(2, {
    url: 'https://cdn.example.com/videos/interview2.m3u8',
    format: 'M3U8',
    mimeType: 'application/x-mpegurl',
    title: 'Interview 2'
  });

  const media = await storage.getTabMedia(2);
  assert.equal(media.length, 2, 'Should keep both distinct videos even if sharing CDN directory path');
});

test('MediaSnifferService handles concurrent registrations without dropping items', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const sniffer = new MediaSnifferService(storage);

  chrome.tabs.tabsMap.set(3, { id: 3, title: 'Parallel Load Page', url: 'https://example.com/video' });

  // Simulate 4 concurrent network events firing at the same tick
  await Promise.all([
    sniffer.registerMedia(3, { url: 'https://example.com/vid1.mp4', format: 'MP4', size: 5000000 }),
    sniffer.registerMedia(3, { url: 'https://example.com/vid2.mp4', format: 'MP4', size: 6000000 }),
    sniffer.registerMedia(3, { url: 'https://example.com/sub.vtt', format: 'VTT', isSubtitle: true }),
    sniffer.registerMedia(3, { url: 'https://example.com/dub.mp3', format: 'MP3', size: 2000000 })
  ]);

  const media = await storage.getTabMedia(3);
  assert.equal(media.length, 4, `Expected 4 items from concurrent registration, got ${media.length}`);
});

test('MediaSnifferService bypasses media registration when extension is disabled', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const sniffer = new MediaSnifferService(storage);

  chrome.tabs.tabsMap.set(4, { id: 4, title: 'Disabled Page', url: 'https://example.com/video' });

  // Disable extension
  sniffer.extensionEnabled = false;

  await sniffer.registerMedia(4, {
    url: 'https://cdn.example.com/movie.mp4',
    format: 'MP4',
    size: 50000000
  });

  const media = await storage.getTabMedia(4);
  assert.equal(media.length, 0, 'Should not register any media when extension is disabled');
});

