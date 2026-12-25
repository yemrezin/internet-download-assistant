import test from 'node:test';
import assert from 'node:assert/strict';
import { setupChromeMock } from './chrome-mock.js';
import { StorageService } from '../background/services/StorageService.js';
import { HeaderRuleService } from '../background/services/HeaderRuleService.js';
import { DownloadService } from '../background/services/DownloadService.js';
import { YouTubeService } from '../background/services/YouTubeService.js';

test('YouTubeService.extractVideoId supports watch, shorts, embed, live, mobile, and youtu.be URLs', () => {
  assert.equal(YouTubeService.extractVideoId('https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=15s'), 'aqz-KE-bpKQ');
  assert.equal(YouTubeService.extractVideoId('https://m.youtube.com/watch?v=jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(YouTubeService.extractVideoId('https://music.youtube.com/watch?v=eRsGyueVLvQ'), 'eRsGyueVLvQ');
  assert.equal(YouTubeService.extractVideoId('https://www.youtube.com/shorts/4czjS9h4Fpg'), '4czjS9h4Fpg');
  assert.equal(YouTubeService.extractVideoId('https://www.youtube.com/embed/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(YouTubeService.extractVideoId('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(YouTubeService.extractVideoId('https://www.youtube.com/live/aqz-KE-bpKQ?si=123'), 'aqz-KE-bpKQ');
  assert.equal(YouTubeService.extractVideoId('https://youtu.be/aqz-KE-bpKQ?t=5'), 'aqz-KE-bpKQ');

  // Non-video pages
  assert.equal(YouTubeService.extractVideoId('https://www.youtube.com/'), null);
  assert.equal(YouTubeService.extractVideoId('https://www.youtube.com/results?search_query=test'), null);
  assert.equal(YouTubeService.extractVideoId('https://example.com/watch?v=aqz-KE-bpKQ'), null);
});

test('YouTubeService.buildMediaItems pairs MP4 video tiers with best AAC audio, selects 1080p quick default, and normalizes VTT captions', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const downloadService = new DownloadService(new HeaderRuleService(), storage);

  const mockExtracted = {
    ok: true,
    videoDetails: {
      videoId: 'aqz-KE-bpKQ',
      title: 'Big Buck Bunny 60fps 4K',
      lengthSeconds: '634',
      isLiveContent: false
    },
    streamingData: {
      formats: [],
      adaptiveFormats: [
        {
          itag: 401,
          url: 'https://rr1.googlevideo.com/videoplayback?itag=401',
          mimeType: 'video/mp4; codecs="av01.0.13M.08"',
          height: 2160,
          fps: 60,
          bitrate: 18000000,
          qualityLabel: '2160p60',
          contentLength: '700000000'
        },
        {
          itag: 399,
          url: 'https://rr1.googlevideo.com/videoplayback?itag=399',
          mimeType: 'video/mp4; codecs="av01.0.09M.08"',
          height: 1080,
          fps: 60,
          bitrate: 3500000,
          qualityLabel: '1080p60',
          contentLength: '135000000'
        },
        {
          itag: 299,
          url: 'https://rr1.googlevideo.com/videoplayback?itag=299',
          mimeType: 'video/mp4; codecs="avc1.64002a"',
          height: 1080,
          fps: 60,
          bitrate: 5500000,
          qualityLabel: '1080p60',
          contentLength: '280000000'
        },
        {
          itag: 136,
          url: 'https://rr1.googlevideo.com/videoplayback?itag=136',
          mimeType: 'video/mp4; codecs="avc1.4d401f"',
          height: 720,
          fps: 30,
          bitrate: 2200000,
          qualityLabel: '720p',
          contentLength: '90000000'
        },
        {
          itag: 139,
          url: 'https://rr1.googlevideo.com/videoplayback?itag=139',
          mimeType: 'audio/mp4; codecs="mp4a.40.5"',
          bitrate: 49000,
          contentLength: '3800000'
        },
        {
          itag: 140,
          url: 'https://rr1.googlevideo.com/videoplayback?itag=140',
          mimeType: 'audio/mp4; codecs="mp4a.40.2"',
          bitrate: 130000,
          contentLength: '10200000',
          audioTrack: { id: 'orig', displayName: 'Original', audioIsDefault: true }
        }
      ]
    },
    captionTracks: [
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=aqz-KE-bpKQ&lang=tr&fmt=srv3',
        languageCode: 'tr',
        vssId: '.tr',
        name: 'Türkçe'
      }
    ]
  };

  const items = YouTubeService.buildMediaItems(mockExtracted, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');

  // Expect: 2160p (401), 1080p (299 preferred over 399 because avc1 > av01 at <=1080p), 720p (136), M4A audio (140), VTT subtitle (tr)
  assert.equal(items.length, 5);
  assert.equal(items[0].id, 'yt_aqz-KE-bpKQ_401');
  assert.equal(items[1].id, 'yt_aqz-KE-bpKQ_299', 'Must prefer H.264 avc1 over av01 for 1080p universal compatibility');
  assert.equal(items[1].audioUrl, 'https://rr1.googlevideo.com/videoplayback?itag=140');
  assert.equal(items[1].size, 280000000 + 10200000, 'Combined size must equal video + audio bytes');
  assert.equal(items[1].isDefaultQuickDownload, true, '1080p must be flagged as default quick download');

  const audioCard = items.find((i) => i.isAudio);
  assert.ok(audioCard);
  assert.equal(audioCard.format, 'M4A');

  const subCard = items.find((i) => i.isSubtitle);
  assert.ok(subCard);
  assert.equal(new URL(subCard.url).searchParams.get('fmt'), 'vtt', 'Caption URL must force fmt=vtt');

  // Verify DownloadService.resolveActiveTabMedia picks 1080p default quick stream over 4K
  await storage.saveTabMedia(55, items);
  const resolvedQuick = await downloadService.resolveActiveTabMedia(55);
  assert.equal(resolvedQuick.id, 'yt_aqz-KE-bpKQ_299');
});

test('YouTubeService.extractAndRegisterForTab replaces previous SPA video items and clears on home navigation', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const ytService = new YouTubeService(storage);

  ytService.fetchPlayerDataFromTab = async (tabId, videoId) => ({
    ok: true,
    videoDetails: { videoId, title: `Video ${videoId}`, lengthSeconds: '30' },
    streamingData: {
      formats: [],
      adaptiveFormats: [
        {
          itag: 137,
          url: `https://rr1.googlevideo.com/videoplayback?id=${videoId}&itag=137`,
          mimeType: 'video/mp4; codecs="avc1.640028"',
          height: 1080,
          fps: 30,
          contentLength: '10000000'
        },
        {
          itag: 140,
          url: `https://rr1.googlevideo.com/videoplayback?id=${videoId}&itag=140`,
          mimeType: 'audio/mp4; codecs="mp4a.40.2"',
          bitrate: 128000,
          contentLength: '500000'
        }
      ]
    },
    captionTracks: []
  });

  // Navigate to Video A
  await ytService.extractAndRegisterForTab(77, 'https://www.youtube.com/watch?v=AAAAAAAAAAA');
  let media = await storage.getTabMedia(77);
  assert.equal(media.length, 2);
  assert.equal(media.every((m) => m.youtubeVideoId === 'AAAAAAAAAAA'), true);

  // SPA Navigate to Video B on the same tab
  await ytService.extractAndRegisterForTab(77, 'https://www.youtube.com/watch?v=BBBBBBBBBBB');
  media = await storage.getTabMedia(77);
  assert.equal(media.length, 2);
  assert.equal(media.every((m) => m.youtubeVideoId === 'BBBBBBBBBBB'), true, 'Stale Video A items must be replaced');

  // SPA Navigate back to YouTube Home
  await ytService.extractAndRegisterForTab(77, 'https://www.youtube.com/');
  media = await storage.getTabMedia(77);
  assert.equal(media.length, 0, 'Home page without videoId must clear previous YouTube video entries');
});

test('YouTubeService.extractAndRegisterForTab automatically refreshes stale legacy cached entries without ytExtractorVersion=2', async () => {
  setupChromeMock();
  const storage = new StorageService();
  const ytService = new YouTubeService(storage);

  // Seed legacy cached item lacking ytExtractorVersion: 2
  await storage.saveTabMedia(88, [
    {
      id: 'yt_3jS_yEK8qVI_135',
      youtubeVideoId: '3jS_yEK8qVI',
      url: 'https://stale-android-url.googlevideo.com/videoplayback?c=ANDROID',
      format: 'MP4'
    }
  ]);

  let fetchedFresh = false;
  ytService.fetchPlayerDataFromTab = async (tabId, videoId) => {
    fetchedFresh = true;
    return {
      ok: true,
      videoDetails: { videoId, title: 'Dünyanın En Tehlikeli Kaçış Odası!', lengthSeconds: '490' },
      streamingData: {
        formats: [],
        adaptiveFormats: [
          {
            itag: 135,
            url: 'https://fresh-ios-producer.googlevideo.com/videoplayback?c=IOS_PRODUCER',
            mimeType: 'video/mp4; codecs="avc1.4d401e"',
            height: 480,
            fps: 30,
            contentLength: '42301631'
          },
          {
            itag: 140,
            url: 'https://fresh-ios-producer.googlevideo.com/videoplayback?c=IOS_PRODUCER&itag=140',
            mimeType: 'audio/mp4; codecs="mp4a.40.2"',
            bitrate: 128000,
            contentLength: '7785374'
          }
        ]
      },
      captionTracks: []
    };
  };

  await ytService.extractAndRegisterForTab(88, 'https://www.youtube.com/watch?v=3jS_yEK8qVI');
  assert.equal(fetchedFresh, true, 'Must discard stale v1 cache and fetch fresh IOS_PRODUCER streams');
  const refreshed = await storage.getTabMedia(88);
  assert.equal(refreshed[0].ytExtractorVersion, 2);
  assert.equal(refreshed[0].url.includes('c=IOS_PRODUCER'), true);
});
