import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { setupChromeMock } from './chrome-mock.js';

globalThis.window = globalThis;
setupChromeMock();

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
