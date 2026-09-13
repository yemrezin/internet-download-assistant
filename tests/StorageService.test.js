import test from 'node:test';
import assert from 'node:assert/strict';
import { setupChromeMock } from './chrome-mock.js';
import { StorageService } from '../background/services/StorageService.js';

test('StorageService correctly stores, retrieves, and clears tab media and updates badges', async () => {
  setupChromeMock();
  const service = new StorageService();

  // Tab 100 with no media
  let media = await service.getTabMedia(100);
  assert.deepEqual(media, []);

  // Save 2 items to Tab 100
  const items = [
    { id: '1', title: 'Video 1', url: 'https://example.com/1.mp4' },
    { id: '2', title: 'Video 2', url: 'https://example.com/2.mp4' }
  ];
  await service.saveTabMedia(100, items);

  media = await service.getTabMedia(100);
  assert.equal(media.length, 2);
  assert.equal(chrome.action.badgeText, '2');

  // Tab 200 should be isolated
  const media200 = await service.getTabMedia(200);
  assert.deepEqual(media200, []);

  // Clear Tab 100
  await service.clearTabMedia(100);
  media = await service.getTabMedia(100);
  assert.deepEqual(media, []);
  assert.equal(chrome.action.badgeText, '');
});

test('StorageService.getSettings provides sensible defaults', async () => {
  setupChromeMock();
  const service = new StorageService();

  const settings = await service.getSettings();
  assert.equal(settings.extensionEnabled, true);
  assert.equal(settings.enableFloatingButton, true);
  assert.equal(settings.minFileSize, '153600');
  assert.equal(settings.namingPattern, 'title');
});

test('StorageService handles extensionEnabled toggle and badge states', async () => {
  setupChromeMock();
  const service = new StorageService();

  // Initially enabled
  let settings = await service.getSettings();
  assert.equal(settings.extensionEnabled, true);

  // Disable extension
  await service.setExtensionEnabled(false);
  settings = await service.getSettings();
  assert.equal(settings.extensionEnabled, false);

  // Update badge while disabled sets 'OFF'
  await service.updateBadge(101, 5);
  assert.equal(chrome.action.badgeText, 'OFF');
  assert.equal(chrome.action.badgeBgColor, '#64748b');

  // Re-enable extension
  await service.setExtensionEnabled(true);
  settings = await service.getSettings();
  assert.equal(settings.extensionEnabled, true);

  // Update badge while enabled sets count
  await service.updateBadge(101, 5);
  assert.equal(chrome.action.badgeText, '5');
  assert.equal(chrome.action.badgeBgColor, '#0284c7');
});
