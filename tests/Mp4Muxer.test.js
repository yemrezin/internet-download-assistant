import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const muxerCode = fs.readFileSync('popup/services/Mp4Muxer.js', 'utf8');
vm.runInThisContext(muxerCode);
const Mp4Muxer = globalThis.Mp4Muxer;

function u32(val) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, val >>> 0, false);
  return b;
}

function concatBytes(...arrays) {
  let len = 0;
  for (const a of arrays) len += a.byteLength;
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.byteLength;
  }
  return out;
}

function buildSyntheticFmp4({
  isVideo = true,
  movieTimescale,
  mediaTimescale,
  durationInMovieTs,
  sampleDuration,
  sampleDecodeTimes,
  samplePayloadByte
}) {
  const ftyp = Mp4Muxer.makeBox('ftyp', [new Uint8Array([0x64, 0x61, 0x73, 0x68, 0, 0, 0, 0])]); // 'dash'

  const mvhdPayload = new Uint8Array(100);
  const mvhdView = new DataView(mvhdPayload.buffer);
  mvhdView.setUint32(12, movieTimescale, false);
  mvhdView.setUint32(16, durationInMovieTs, false);
  mvhdView.setUint32(96, 2, false);
  const mvhd = Mp4Muxer.makeBox('mvhd', [mvhdPayload]);

  const tkhdPayload = new Uint8Array(84);
  const tkhdView = new DataView(tkhdPayload.buffer);
  tkhdView.setUint32(12, 1, false);
  tkhdView.setUint32(20, durationInMovieTs, false);
  const tkhd = Mp4Muxer.makeBox('tkhd', [tkhdPayload]);

  const mdhdPayload = new Uint8Array(24);
  const mdhdView = new DataView(mdhdPayload.buffer);
  mdhdView.setUint32(12, mediaTimescale, false);
  mdhdView.setUint32(16, durationInMovieTs, false);
  const mdhd = Mp4Muxer.makeBox('mdhd', [mdhdPayload]);

  const hdlr = Mp4Muxer.makeBox('hdlr', [new Uint8Array(24)]);
  const mediaHeader = isVideo
    ? Mp4Muxer.makeBox('vmhd', [new Uint8Array(12)])
    : Mp4Muxer.makeBox('smhd', [new Uint8Array(8)]);
  const dinf = Mp4Muxer.makeBox('dinf', [new Uint8Array(12)]);
  const codecTag = isVideo ? 'avc1' : 'mp4a';
  const stsdEntry = Mp4Muxer.makeBox(codecTag, [new Uint8Array(16)]);
  const stsd = Mp4Muxer.makeBox('stsd', [concatBytes(u32(0), u32(1), stsdEntry)]);
  const stbl = Mp4Muxer.makeBox('stbl', [stsd]);
  const minf = Mp4Muxer.makeBox('minf', [mediaHeader, dinf, stbl]);
  const mdia = Mp4Muxer.makeBox('mdia', [mdhd, hdlr, minf]);
  const trak = Mp4Muxer.makeBox('trak', [tkhd, mdia]);

  const trexPayload = new Uint8Array(24);
  const trexView = new DataView(trexPayload.buffer);
  trexView.setUint32(4, 1, false);
  trexView.setUint32(8, 1, false);
  const mvex = Mp4Muxer.makeBox('mvex', [Mp4Muxer.makeBox('trex', [trexPayload])]);

  const moov = Mp4Muxer.makeBox('moov', [mvhd, mvex, trak]);
  const parts = [ftyp, moov];

  sampleDecodeTimes.forEach((dt, idx) => {
    const mfhd = Mp4Muxer.makeBox('mfhd', [concatBytes(u32(0), u32(idx + 1))]);
    // tfhd with default-base-is-moof (0x020000) | default-sample-duration (0x08) | default-sample-size (0x10)
    const tfhd = Mp4Muxer.makeBox('tfhd', [concatBytes(u32(0x020018), u32(1), u32(sampleDuration), u32(16))]);
    const tfdt = Mp4Muxer.makeBox('tfdt', [concatBytes(u32(0), u32(dt))]);
    // trun with data-offset-present (0x001) | sample-flags-present (0x400) | cto-present (0x800), 2 samples
    // moof size = 8 + mfhd(16) + traf(8 + tfhd(24) + tfdt(16) + trun(8 + 12 + 2*8=36)) = 108 -> mdat payload at 116
    const s0Flags = 0x00000000; // sync sample
    const s1Flags = 0x00010000; // non-sync sample
    const trun = Mp4Muxer.makeBox('trun', [
      concatBytes(u32(0x000c01), u32(2), u32(116), u32(s0Flags), u32(isVideo ? 256 : 0), u32(s1Flags), u32(0))
    ]);
    const traf = Mp4Muxer.makeBox('traf', [tfhd, tfdt, trun]);
    const moof = Mp4Muxer.makeBox('moof', [mfhd, traf]);
    const payload = new Uint8Array(32).fill(samplePayloadByte);
    const mdat = Mp4Muxer.makeBox('mdat', [payload]);
    parts.push(moof, mdat);
  });

  return concatBytes(...parts);
}

test('Mp4Muxer converts fragmented DASH video+audio into a non-fragmented progressive fast-start MP4 with full stbl tables', async () => {
  const videoStream = buildSyntheticFmp4({
    isVideo: true,
    movieTimescale: 15000,
    mediaTimescale: 15000,
    durationInMovieTs: 30000,
    sampleDuration: 7500,
    sampleDecodeTimes: [0, 15000], // 2 chunks x 2 samples = 4 video samples
    samplePayloadByte: 0xaa
  });

  const audioStream = buildSyntheticFmp4({
    isVideo: false,
    movieTimescale: 44100,
    mediaTimescale: 44100,
    durationInMovieTs: 88200,
    sampleDuration: 14700,
    sampleDecodeTimes: [0, 29400, 58800], // 3 chunks x 2 samples = 6 audio samples
    samplePayloadByte: 0xbb
  });

  const blob = Mp4Muxer.muxToBlob(videoStream, audioStream);
  const merged = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);

  // Must be pure progressive fast-start MP4: [ftyp, moov, mdat] — NO moof, NO mvex, NO 'dash' brand!
  const topBoxes = Mp4Muxer.parseBoxes(merged);
  assert.deepEqual(
    topBoxes.map((b) => b.type),
    ['ftyp', 'moov', 'mdat'],
    'Progressive MP4 must only have ftyp, moov, and single mdat'
  );

  const majorBrand = String.fromCharCode(...merged.subarray(topBoxes[0].payloadStart, topBoxes[0].payloadStart + 4));
  assert.equal(majorBrand, 'isom', 'Major brand must be standard progressive isom (not dash)');

  const moovChildren = Mp4Muxer.parseBoxes(merged, topBoxes[1].payloadStart, topBoxes[1].end);
  assert.deepEqual(
    moovChildren.map((b) => b.type),
    ['mvhd', 'trak', 'trak'],
    'Progressive moov must contain mvhd + 2 traks and no mvex'
  );

  const mvhd = moovChildren[0];
  assert.equal(view.getUint32(mvhd.start + 104, false), 3, 'next_track_ID must be 3');

  // Verify populated sample tables inside both tracks and verify stco chunk offsets point to actual sample bytes inside mdat!
  const vMinf = Mp4Muxer.findBox(
    merged,
    'minf',
    Mp4Muxer.findBox(merged, 'mdia', moovChildren[1].payloadStart, moovChildren[1].end).payloadStart,
    moovChildren[1].end
  );
  const vStbl = Mp4Muxer.findBox(merged, 'stbl', vMinf.payloadStart, vMinf.end);
  const vStblTypes = Mp4Muxer.parseBoxes(merged, vStbl.payloadStart, vStbl.end).map((b) => b.type);
  assert.deepEqual(vStblTypes, ['stsd', 'stts', 'ctts', 'stss', 'stsc', 'stsz', 'stco']);

  const vStco = Mp4Muxer.findBox(merged, 'stco', vStbl.payloadStart, vStbl.end);
  assert.equal(view.getUint32(vStco.payloadStart + 4, false), 2, 'Video must have 2 chunk offsets');
  for (let i = 0; i < 2; i++) {
    const off = view.getUint32(vStco.payloadStart + 8 + i * 4, false);
    assert.equal(merged[off], 0xaa, 'Video stco offset must point directly to 0xaa video sample data in mdat');
  }

  const aMinf = Mp4Muxer.findBox(
    merged,
    'minf',
    Mp4Muxer.findBox(merged, 'mdia', moovChildren[2].payloadStart, moovChildren[2].end).payloadStart,
    moovChildren[2].end
  );
  const aStbl = Mp4Muxer.findBox(merged, 'stbl', aMinf.payloadStart, aMinf.end);
  const aStco = Mp4Muxer.findBox(merged, 'stco', aStbl.payloadStart, aStbl.end);
  assert.equal(view.getUint32(aStco.payloadStart + 4, false), 3, 'Audio must have 3 chunk offsets');
  for (let i = 0; i < 3; i++) {
    const off = view.getUint32(aStco.payloadStart + 8 + i * 4, false);
    assert.equal(merged[off], 0xbb, 'Audio stco offset must point directly to 0xbb audio sample data in mdat');
  }
});

test('Mp4Muxer.remuxSingleTrackToBlob converts DASH audio stream into standard progressive M4A', async () => {
  const audioStream = buildSyntheticFmp4({
    isVideo: false,
    movieTimescale: 44100,
    mediaTimescale: 44100,
    durationInMovieTs: 29400,
    sampleDuration: 14700,
    sampleDecodeTimes: [0],
    samplePayloadByte: 0xcc
  });

  const m4aBlob = Mp4Muxer.remuxSingleTrackToBlob(audioStream, { isAudioOnly: true });
  const bytes = new Uint8Array(await m4aBlob.arrayBuffer());
  const topBoxes = Mp4Muxer.parseBoxes(bytes);
  assert.deepEqual(
    topBoxes.map((b) => b.type),
    ['ftyp', 'moov', 'mdat']
  );
  const majorBrand = String.fromCharCode(...bytes.subarray(topBoxes[0].payloadStart, topBoxes[0].payloadStart + 4));
  assert.equal(majorBrand, 'M4A ');
});
