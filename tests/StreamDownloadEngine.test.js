import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { setupChromeMock } from './chrome-mock.js';

globalThis.window = globalThis;
setupChromeMock();

const muxerCode = fs.readFileSync('popup/services/Mp4Muxer.js', 'utf8');
vm.runInThisContext(muxerCode);
const scriptCode = fs.readFileSync('popup/services/StreamDownloadEngine.js', 'utf8');
vm.runInThisContext(scriptCode);
const StreamDownloadEngine = globalThis.StreamDownloadEngine;

test('StreamDownloadEngine.resolveUrl handles absolute and relative URLs', () => {
  assert.equal(
    StreamDownloadEngine.resolveUrl('segment1.ts', 'https://cdn.example.com/hls/master.m3u8'),
    'https://cdn.example.com/hls/segment1.ts'
  );
  assert.equal(
    StreamDownloadEngine.resolveUrl('/vod/seg1.ts', 'https://cdn.example.com/hls/master.m3u8'),
    'https://cdn.example.com/vod/seg1.ts'
  );
  assert.equal(
    StreamDownloadEngine.resolveUrl('https://other.com/seg1.ts', 'https://cdn.example.com/hls/master.m3u8'),
    'https://other.com/seg1.ts'
  );
});

test('StreamDownloadEngine.parsePlaylist correctly parses master playlist and finds highest quality stream', async () => {
  setupChromeMock();

  const mockMaster = `
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
360p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720
720p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
1080p.m3u8
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Turkish",DEFAULT=YES,URI="audio_tr.m3u8"
`;

  globalThis.fetch = async (url) => {
    return {
      ok: true,
      status: 200,
      async text() {
        return mockMaster;
      }
    };
  };

  const result = await StreamDownloadEngine.parsePlaylist('https://example.com/live/master.m3u8');
  assert.equal(result.isMaster, true);
  assert.equal(result.videoStreams.length, 3);
  assert.equal(result.audioTracks.length, 1);
  assert.equal(result.audioTracks[0].label, 'Turkish');
  // Highest bandwidth must be selected as bestStreamUrl
  assert.equal(result.bestStreamUrl, 'https://example.com/live/1080p.m3u8');
});

test('StreamDownloadEngine.extractSegments extracts segment URLs including EXT-X-MAP initialization segment', async () => {
  setupChromeMock();

  const mockFmp4Playlist = `
#EXTM3U
#EXT-X-VERSION:7
#EXT-X-TARGETDURATION:6
#EXT-X-MAP:URI="init.mp4"
#EXTINF:6.000,
chunk_001.m4s
#EXTINF:6.000,
chunk_002.m4s
#EXTINF:6.000,
chunk_003.m4s
#EXT-X-ENDLIST
`;

  globalThis.fetch = async (url) => {
    return {
      ok: true,
      status: 200,
      async text() {
        return mockFmp4Playlist;
      }
    };
  };

  const segments = await StreamDownloadEngine.extractSegments('https://example.com/vod/stream.m3u8');
  // Should include init.mp4 as the first segment so fMP4 plays properly
  assert.equal(segments[0], 'https://example.com/vod/init.mp4', 'First segment must be init.mp4 from EXT-X-MAP');
  assert.equal(segments.length, 4);
});

test('StreamDownloadEngine.downloadYouTubeStream fetches byte ranges and bridges SAVE_BLOB_URL in offscreen mode', async () => {
  setupChromeMock();
  const originalDownloads = chrome.downloads;
  delete chrome.downloads; // Simulate MV3 Offscreen document where chrome.downloads is undefined

  let bridgedSaveMsg = null;
  chrome.runtime.sendMessage = async (msg) => {
    if (msg.type === 'SAVE_BLOB_URL') {
      bridgedSaveMsg = msg;
      return { success: true, downloadId: 999 };
    }
    return { success: true };
  };

  globalThis.fetch = async (url) => {
    const u = new URL(url);
    const range = u.searchParams.get('range');
    assert.ok(range, 'Must append range query param');
    const [start, end] = range.split('-').map(Number);
    const sliceLen = end - start + 1;
    const payload = new Uint8Array(sliceLen).fill(u.pathname.includes('audio') ? 2 : 1);
    return {
      ok: true,
      status: 200,
      async arrayBuffer() {
        return payload.buffer;
      }
    };
  };

  try {
    const engine = new StreamDownloadEngine(4);
    const progressEvents = [];
    const res = await engine.downloadYouTubeStream(
      {
        id: 'yt_test_137',
        isYouTubeStream: true,
        url: 'https://rr1.googlevideo.com/video',
        videoSize: 3 * 1024 * 1024, // 3 MB -> 2 chunks (2MB + 1MB)
        audioUrl: 'https://rr1.googlevideo.com/audio',
        audioSize: 512 * 1024, // 512 KB -> 1 chunk
        title: 'YouTube Test Video',
        quality: '1080p Full HD',
        format: 'MP4'
      },
      (p) => progressEvents.push(p)
    );

    assert.equal(res.success, true);
    assert.equal(res.downloadId, 999);
    assert.ok(bridgedSaveMsg, 'Must bridge blob save to Service Worker via SAVE_BLOB_URL');
    assert.match(bridgedSaveMsg.filename, /YouTube Test Video \[1080p\]\.mp4$/);
    assert.equal(progressEvents.at(-1).percent, 100);
  } finally {
    chrome.downloads = originalDownloads;
  }
});
