import test from 'node:test';
import assert from 'node:assert/strict';
import { setupChromeMock } from './chrome-mock.js';
import { HeaderRuleService } from '../background/services/HeaderRuleService.js';

test('HeaderRuleService applies scoped rules and protects YouTube/Google', async () => {
  setupChromeMock();
  const service = new HeaderRuleService();

  // Test YouTube protection - should NOT add dynamic rules for YouTube domains
  await service.applyRefererRule('https://rr1---sn-4g5ednss.googlevideo.com/videoplayback', 'https://www.youtube.com/');
  let rules = await chrome.declarativeNetRequest.getDynamicRules();
  assert.equal(rules.length, 0, 'Must NOT register rules for googlevideo.com');

  await service.applyRefererRule('https://www.youtube.com/api/timedtext', 'https://www.youtube.com/');
  rules = await chrome.declarativeNetRequest.getDynamicRules();
  assert.equal(rules.length, 0, 'Must NOT register rules for youtube.com');

  await service.applyRefererRule('https://www.netflix.com/play', 'https://www.netflix.com/');
  rules = await chrome.declarativeNetRequest.getDynamicRules();
  assert.equal(rules.length, 0, 'Must NOT register rules for netflix.com');

  // Test external media CDN - SHOULD add scoped rule
  await service.applyRefererRule('https://video-cdn.example.com/hls/master.m3u8', 'https://movie-site.tv/watch/123');
  rules = await chrome.declarativeNetRequest.getDynamicRules();
  assert.equal(rules.length, 1, 'Should register 1 rule for media CDN');

  const rule = rules[0];
  assert.equal(rule.action.type, 'modifyHeaders');
  assert.equal(rule.condition.requestDomains.includes('video-cdn.example.com'), true);
  assert.equal(rule.action.requestHeaders.some((h) => h.header === 'Referer' && h.value === 'https://movie-site.tv/watch/123'), true);

  // Test clearRules removes all rules
  await service.clearRules();
  rules = await chrome.declarativeNetRequest.getDynamicRules();
  assert.equal(rules.length, 0, 'clearRules must purge all rules');
});
