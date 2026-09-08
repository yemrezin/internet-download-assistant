import test from 'node:test';
import assert from 'node:assert/strict';
import { MediaClassifier } from '../background/services/MediaClassifier.js';

test('MediaClassifier.detectFormat correctly identifies media formats', () => {
  assert.equal(MediaClassifier.detectFormat('https://example.com/sub.vtt', 'text/vtt'), 'VTT');
  assert.equal(MediaClassifier.detectFormat('https://example.com/sub.srt', 'application/x-subrip'), 'SRT');
  assert.equal(MediaClassifier.detectFormat('https://www.youtube.com/api/timedtext?v=123'), 'VTT');
  assert.equal(MediaClassifier.detectFormat('https://example.com/stream.m3u8', 'application/x-mpegurl'), 'M3U8');
  assert.equal(MediaClassifier.detectFormat('https://example.com/hls/master.txt'), 'M3U8');
  assert.equal(MediaClassifier.detectFormat('https://example.com/sublist_1.txt'), 'M3U8');
  assert.equal(MediaClassifier.detectFormat('https://example.com/manifest.mpd', 'application/dash+xml'), 'MPD');
  assert.equal(MediaClassifier.detectFormat('https://example.com/video.mp4', 'video/mp4'), 'MP4');
  assert.equal(MediaClassifier.detectFormat('https://example.com/video.webm', 'video/webm'), 'WEBM');
  assert.equal(MediaClassifier.detectFormat('https://example.com/audio.mp3', 'audio/mpeg'), 'MP3');
  assert.equal(MediaClassifier.detectFormat('https://example.com/audio.aac', 'audio/aac'), 'AAC');
  assert.equal(MediaClassifier.detectFormat('https://example.com/audio.m4a', 'audio/mp4'), 'M4A');
});

test('MediaClassifier.isSubtitle correctly detects subtitle formats', () => {
  assert.equal(MediaClassifier.isSubtitle('VTT'), true);
  assert.equal(MediaClassifier.isSubtitle('SRT'), true);
  assert.equal(MediaClassifier.isSubtitle('TTML'), true);
  assert.equal(MediaClassifier.isSubtitle('', 'text/vtt'), true);
  assert.equal(MediaClassifier.isSubtitle('MP4'), false);
  assert.equal(MediaClassifier.isSubtitle('M3U8'), false);
});

test('MediaClassifier.isHlsStream detects HLS streams and playlists', () => {
  assert.equal(MediaClassifier.isHlsStream('M3U8'), true);
  assert.equal(MediaClassifier.isHlsStream('', 'https://cdn.site.com/video/master.m3u8'), true);
  assert.equal(MediaClassifier.isHlsStream('', 'https://cdn.site.com/hls/stream.txt'), true);
  assert.equal(MediaClassifier.isHlsStream('', 'https://cdn.site.com/master.txt'), true);
  assert.equal(MediaClassifier.isHlsStream('', 'https://cdn.site.com/sublist_2.txt'), true);
  assert.equal(MediaClassifier.isHlsStream('MP4', 'https://cdn.site.com/video.mp4'), false);
});

test('MediaClassifier.isBlobUrl detects MSE blob URLs', () => {
  assert.equal(MediaClassifier.isBlobUrl('blob:https://youtube.com/abc-123'), true);
  assert.equal(MediaClassifier.isBlobUrl('https://example.com/video.mp4'), false);
  assert.equal(MediaClassifier.isBlobUrl(''), false);
});

test('MediaClassifier.isSegmentChunk identifies chunks and TS fragments', () => {
  assert.equal(MediaClassifier.isSegmentChunk('https://cdn.site.com/seg-123.ts'), true);
  assert.equal(MediaClassifier.isSegmentChunk('https://cdn.site.com/chunk_1.m4s'), true);
  assert.equal(MediaClassifier.isSegmentChunk('https://cdn.site.com/image2_0.jpg', 'image/jpeg'), true);
  assert.equal(MediaClassifier.isSegmentChunk('https://cdn.site.com/master.m3u8'), false);
  assert.equal(MediaClassifier.isSegmentChunk('https://cdn.site.com/video.mp4'), false);
});

test('MediaClassifier.estimateHlsSize returns single concrete file sizes without ranges', () => {
  // Exact bandwidth (2.5 Mbps) and duration (3600s = 1 hour)
  // 2,500,000 / 8 * 3600 = 1,125,000,000 bytes = ~1.05 GB
  const exactSize = MediaClassifier.estimateHlsSize(2500000, 3600, '1080p');
  assert.match(exactSize, /GB/);
  assert.equal(exactSize.includes('-'), false, 'Should not contain hyphen ranges');
  assert.equal(exactSize.includes('~'), false, 'Should not contain tilde ranges');

  // Fallback checks
  assert.equal(MediaClassifier.estimateHlsSize(0, 0, '720p'), '1.24 GB');
  assert.equal(MediaClassifier.estimateHlsSize(0, 0, '480p'), '680 MB');
  assert.equal(MediaClassifier.estimateHlsSize(0, 0, '4K'), '6.40 GB');
  assert.equal(MediaClassifier.estimateHlsSize(0, 0, '1080p'), '2.14 GB');
});

test('MediaClassifier.formatBytes correctly formats byte sizes and handles boundaries', () => {
  assert.equal(MediaClassifier.formatBytes(0), 'Bilinmiyor');
  assert.equal(MediaClassifier.formatBytes(-500), 'Bilinmiyor');
  assert.equal(MediaClassifier.formatBytes(null), 'Bilinmiyor');
  assert.equal(MediaClassifier.formatBytes(NaN), 'Bilinmiyor');
  assert.equal(MediaClassifier.formatBytes(1024), '1 KB');
  assert.equal(MediaClassifier.formatBytes(1024 * 1024 * 5.5), '5.5 MB');
  assert.equal(MediaClassifier.formatBytes(1024 * 1024 * 1024 * 2), '2 GB');
});

test('MediaClassifier.sanitizeFilename handles filenames, special characters and dots', () => {
  // Dangerous characters
  const cleaned = MediaClassifier.sanitizeFilename('Video /:*?"<>| Test', 'mp4');
  assert.equal(cleaned.includes('/'), false);
  assert.equal(cleaned.includes(':'), false);
  assert.equal(cleaned.includes('*'), false);
  assert.equal(cleaned.includes('?'), false);
  assert.equal(cleaned.includes('"'), false);
  assert.equal(cleaned.includes('<'), false);
  assert.equal(cleaned.includes('>'), false);
  assert.equal(cleaned.includes('|'), false);

  // Title with dot (e.g. Dr. Stone or Movie.2024.1080p) must retain valid video extension (.mp4)
  const drStone = MediaClassifier.sanitizeFilename('Dr. Stone S03E01', 'mp4');
  assert.match(drStone, /\.mp4$/, `Expected "${drStone}" to end with .mp4`);

  const movieWithDots = MediaClassifier.sanitizeFilename('Inception.2010.1080p', 'mp4');
  assert.match(movieWithDots, /\.mp4$/, `Expected "${movieWithDots}" to end with .mp4`);

  // Empty or invalid input
  const defaultFile = MediaClassifier.sanitizeFilename('', 'mp4');
  assert.match(defaultFile, /^media_\d+\.mp4$/);
});
