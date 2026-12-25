/**
 * Mp4Muxer
 * Single Responsibility: De-fragments and multiplexes separate ISO BMFF Fragmented MP4 (fMP4 / DASH)
 * video and audio streams (such as YouTube adaptive video/mp4 + audio/mp4) into a 100% standard,
 * non-fragmented, fast-start progressive .mp4 / .m4a file (`ftyp` + `moov` with full `stts`, `ctts`,
 * `stss`, `stsc`, `stsz`, `stco`/`co64` sample tables + single interleaved `mdat`) playable natively
 * in Windows Media Player, Movies & TV, VLC, QuickTime, macOS/iOS, browsers, and NLE editors.
 */
class Mp4Muxer {
  /**
   * Parses direct child boxes within [start, end) of a Uint8Array
   * @param {Uint8Array} bytes
   * @param {number} [start=0]
   * @param {number} [end=bytes.length]
   * @returns {Array<{type: string, start: number, headerSize: number, payloadStart: number, end: number, size: number}>}
   */
  static parseBoxes(bytes, start = 0, end = bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const boxes = [];
    let offset = start;

    while (offset + 8 <= end) {
      let size = view.getUint32(offset, false);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      let headerSize = 8;

      if (size === 1) {
        if (offset + 16 > end) break;
        const hi = view.getUint32(offset + 8, false);
        const lo = view.getUint32(offset + 12, false);
        size = hi * 4294967296 + lo;
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }

      if (size < headerSize || offset + size > end) {
        break;
      }

      boxes.push({
        type,
        start: offset,
        headerSize,
        payloadStart: offset + headerSize,
        end: offset + size,
        size
      });

      offset += size;
    }

    return boxes;
  }

  /**
   * Finds the first direct child box matching type
   */
  static findBox(bytes, type, start = 0, end = bytes.length) {
    const boxes = Mp4Muxer.parseBoxes(bytes, start, end);
    return boxes.find((b) => b.type === type) || null;
  }

  /**
   * Constructs a new ISO BMFF box wrapping one or more Uint8Array payloads
   * @param {string} type - 4-character box type
   * @param {Uint8Array[]} payloads
   * @returns {Uint8Array}
   */
  static makeBox(type, payloads) {
    let payloadLength = 0;
    for (const p of payloads) {
      payloadLength += p.byteLength;
    }
    const totalSize = 8 + payloadLength;
    const out = new Uint8Array(totalSize);
    const view = new DataView(out.buffer);
    view.setUint32(0, totalSize, false);
    out[4] = type.charCodeAt(0);
    out[5] = type.charCodeAt(1);
    out[6] = type.charCodeAt(2);
    out[7] = type.charCodeAt(3);

    let offset = 8;
    for (const p of payloads) {
      out.set(p, offset);
      offset += p.byteLength;
    }
    return out;
  }

  /**
   * Builds an mdat box header (supports 32-bit standard and 64-bit extended largesize >= 4 GiB)
   */
  static makeMdatHeader(payloadByteLength) {
    if (payloadByteLength + 8 <= 0xffffffff) {
      const hdr = new Uint8Array(8);
      new DataView(hdr.buffer).setUint32(0, payloadByteLength + 8, false);
      hdr[4] = 0x6d; // m
      hdr[5] = 0x64; // d
      hdr[6] = 0x61; // a
      hdr[7] = 0x74; // t
      return hdr;
    }
    const hdr = new Uint8Array(16);
    const view = new DataView(hdr.buffer);
    view.setUint32(0, 1, false);
    hdr[4] = 0x6d;
    hdr[5] = 0x64;
    hdr[6] = 0x61;
    hdr[7] = 0x74;
    Mp4Muxer.writeUint64(view, 8, payloadByteLength + 16);
    return hdr;
  }

  /**
   * Builds a clean progressive ftyp box (strips DASH-only brands so Windows Media Player / QuickTime treat as local file)
   */
  static makeProgressiveFtyp({ isAudioOnly = false, codec = 'avc1' } = {}) {
    const brands = isAudioOnly
      ? ['M4A ', 'mp42', 'isom', '\0\0\0\0']
      : ['isom', 'iso2', codec === 'av01' ? 'av01' : 'avc1', 'mp41'];
    const major = isAudioOnly ? 'M4A ' : 'isom';
    const payload = new Uint8Array(8 + brands.length * 4);
    const view = new DataView(payload.buffer);
    for (let i = 0; i < 4; i++) payload[i] = major.charCodeAt(i);
    view.setUint32(4, 0x00000200, false); // minor_version = 512
    brands.forEach((b, idx) => {
      const base = 8 + idx * 4;
      for (let i = 0; i < 4; i++) payload[base + i] = b.charCodeAt(i);
    });
    return Mp4Muxer.makeBox('ftyp', [payload]);
  }

  static readUint64(view, offset) {
    const hi = view.getUint32(offset, false);
    const lo = view.getUint32(offset + 4, false);
    return hi * 4294967296 + lo;
  }

  static writeUint64(view, offset, value) {
    const hi = Math.floor(value / 4294967296);
    const lo = value >>> 0;
    view.setUint32(offset, hi, false);
    view.setUint32(offset + 4, lo, false);
  }

  /**
   * Reads mvhd timescale and patches duration + next_track_ID
   */
  static buildPatchedMvhd(mvhdBytes, movieDuration, nextTrackId) {
    const copy = new Uint8Array(mvhdBytes);
    const view = new DataView(copy.buffer);
    const version = copy[8];
    const timescale = version === 1 ? view.getUint32(28, false) : view.getUint32(20, false);

    if (movieDuration !== null && movieDuration >= 0) {
      if (version === 1) {
        Mp4Muxer.writeUint64(view, 32, movieDuration);
      } else {
        view.setUint32(24, Math.min(0xffffffff, movieDuration), false);
      }
    }

    if (nextTrackId !== null) {
      const nextTrackOffset = version === 1 ? 108 : 104;
      if (copy.byteLength >= nextTrackOffset + 4) {
        view.setUint32(nextTrackOffset, nextTrackId, false);
      }
    }
    return { bytes: copy, timescale: timescale || 1000 };
  }

  /**
   * Reads default sample values from moov -> mvex -> trex
   */
  static parseTrexDefaults(streamBytes, moovBox) {
    const defaults = {
      sampleDescIdx: 1,
      duration: 0,
      size: 0,
      flags: 0
    };
    const mvex = Mp4Muxer.findBox(streamBytes, 'mvex', moovBox.payloadStart, moovBox.end);
    if (!mvex) return defaults;
    const trex = Mp4Muxer.findBox(streamBytes, 'trex', mvex.payloadStart, mvex.end);
    if (!trex || trex.payloadStart + 24 > trex.end) return defaults;

    const view = new DataView(streamBytes.buffer, streamBytes.byteOffset, streamBytes.byteLength);
    defaults.sampleDescIdx = view.getUint32(trex.payloadStart + 8, false) || 1;
    defaults.duration = view.getUint32(trex.payloadStart + 12, false);
    defaults.size = view.getUint32(trex.payloadStart + 16, false);
    defaults.flags = view.getUint32(trex.payloadStart + 20, false);
    return defaults;
  }

  /**
   * Parses all fMP4 (moof + mdat) fragments of a single-track stream into contiguous media chunks
   * and flat per-sample metadata ready for progressive ISO BMFF sample tables (`stbl`).
   */
  static extractProgressiveTrackData(streamBytes, topBoxes, moovBox, trackId, priorityOrder) {
    const view = new DataView(streamBytes.buffer, streamBytes.byteOffset, streamBytes.byteLength);
    const trakBox = Mp4Muxer.findBox(streamBytes, 'trak', moovBox.payloadStart, moovBox.end);
    if (!trakBox) return null;

    const mdiaBox = Mp4Muxer.findBox(streamBytes, 'mdia', trakBox.payloadStart, trakBox.end);
    if (!mdiaBox) return null;
    const mdhdBox = Mp4Muxer.findBox(streamBytes, 'mdhd', mdiaBox.payloadStart, mdiaBox.end);
    const minfBox = Mp4Muxer.findBox(streamBytes, 'minf', mdiaBox.payloadStart, mdiaBox.end);
    if (!mdhdBox || !minfBox) return null;

    const mdhdVer = streamBytes[mdhdBox.payloadStart];
    const mediaTimescale =
      (mdhdVer === 1
        ? view.getUint32(mdhdBox.payloadStart + 20, false)
        : view.getUint32(mdhdBox.payloadStart + 12, false)) || 1;

    const isVideo = Boolean(Mp4Muxer.findBox(streamBytes, 'vmhd', minfBox.payloadStart, minfBox.end));
    const stblBox = Mp4Muxer.findBox(streamBytes, 'stbl', minfBox.payloadStart, minfBox.end);
    if (!stblBox) return null;
    const stsdBox = Mp4Muxer.findBox(streamBytes, 'stsd', stblBox.payloadStart, stblBox.end);
    if (!stsdBox) return null;

    let codec = 'avc1';
    if (stsdBox.payloadStart + 16 <= stsdBox.end) {
      codec = String.fromCharCode(
        streamBytes[stsdBox.payloadStart + 12],
        streamBytes[stsdBox.payloadStart + 13],
        streamBytes[stsdBox.payloadStart + 14],
        streamBytes[stsdBox.payloadStart + 15]
      );
    }

    const trex = Mp4Muxer.parseTrexDefaults(streamBytes, moovBox);
    const chunks = [];
    const sampleDurations = [];
    const sampleSizes = [];
    const sampleCtos = [];
    const syncSamples = [];
    let hasNonZeroCto = false;
    let hasNegativeCto = false;
    let totalMediaDuration = 0;
    let totalSampleCount = 0;

    for (let i = 0; i < topBoxes.length; i++) {
      const box = topBoxes[i];
      if (box.type !== 'moof') continue;

      // Locate immediately following mdat box(es)
      let firstMdat = null;
      let j = i + 1;
      while (j < topBoxes.length && topBoxes[j].type === 'mdat') {
        if (!firstMdat) firstMdat = topBoxes[j];
        j++;
      }
      if (!firstMdat) continue;

      const trafBoxes = Mp4Muxer.parseBoxes(streamBytes, box.payloadStart, box.end).filter(
        (b) => b.type === 'traf'
      );

      for (const traf of trafBoxes) {
        const tfhd = Mp4Muxer.findBox(streamBytes, 'tfhd', traf.payloadStart, traf.end);
        if (!tfhd) continue;

        const tfhdFlags = view.getUint32(tfhd.payloadStart, false) & 0xffffff;
        let cursor = tfhd.payloadStart + 8;

        let baseDataOffset = box.start;
        if (tfhdFlags & 0x000001) {
          baseDataOffset = Mp4Muxer.readUint64(view, cursor);
          cursor += 8;
        }
        let sampleDescIdx = trex.sampleDescIdx;
        if (tfhdFlags & 0x000002) {
          sampleDescIdx = view.getUint32(cursor, false) || 1;
          cursor += 4;
        }
        let defDuration = trex.duration;
        if (tfhdFlags & 0x000008) {
          defDuration = view.getUint32(cursor, false);
          cursor += 4;
        }
        let defSize = trex.size;
        if (tfhdFlags & 0x000010) {
          defSize = view.getUint32(cursor, false);
          cursor += 4;
        }
        let defFlags = trex.flags;
        if (tfhdFlags & 0x000020) {
          defFlags = view.getUint32(cursor, false);
          cursor += 4;
        }

        let decodeTime = totalMediaDuration;
        const tfdt = Mp4Muxer.findBox(streamBytes, 'tfdt', traf.payloadStart, traf.end);
        if (tfdt) {
          const tfdtVer = streamBytes[tfdt.payloadStart];
          decodeTime =
            tfdtVer === 1
              ? Mp4Muxer.readUint64(view, tfdt.payloadStart + 4)
              : view.getUint32(tfdt.payloadStart + 4, false);
        }

        const trunBoxes = Mp4Muxer.parseBoxes(streamBytes, traf.payloadStart, traf.end).filter(
          (b) => b.type === 'trun'
        );
        let implicitDataCursor = firstMdat.payloadStart;

        for (const trun of trunBoxes) {
          const trunVer = streamBytes[trun.payloadStart];
          const trunFlags = view.getUint32(trun.payloadStart, false) & 0xffffff;
          const count = view.getUint32(trun.payloadStart + 4, false);
          if (count === 0) continue;

          let tpos = trun.payloadStart + 8;
          let dataOffset = null;
          if (trunFlags & 0x000001) {
            dataOffset = view.getInt32(tpos, false);
            tpos += 4;
          }
          let firstSampleFlags = null;
          if (trunFlags & 0x000004) {
            firstSampleFlags = view.getUint32(tpos, false);
            tpos += 4;
          }

          let runBytesLength = 0;
          for (let s = 0; s < count; s++) {
            let sDur = defDuration;
            if (trunFlags & 0x000100) {
              sDur = view.getUint32(tpos, false);
              tpos += 4;
            }
            let sSize = defSize;
            if (trunFlags & 0x000200) {
              sSize = view.getUint32(tpos, false);
              tpos += 4;
            }
            let sFlags = defFlags;
            if (trunFlags & 0x000400) {
              sFlags = view.getUint32(tpos, false);
              tpos += 4;
            } else if (s === 0 && firstSampleFlags !== null) {
              sFlags = firstSampleFlags;
            }
            let sCto = 0;
            if (trunFlags & 0x000800) {
              sCto = trunVer === 0 ? view.getUint32(tpos, false) : view.getInt32(tpos, false);
              tpos += 4;
            }

            totalSampleCount++;
            sampleDurations.push(sDur);
            sampleSizes.push(sSize);
            sampleCtos.push(sCto);
            if (sCto !== 0) hasNonZeroCto = true;
            if (sCto < 0) hasNegativeCto = true;

            if (isVideo) {
              const isNonSync = (sFlags & 0x00010000) !== 0;
              if (!isNonSync) {
                syncSamples.push(totalSampleCount);
              }
            }

            totalMediaDuration += sDur;
            runBytesLength += sSize;
          }

          const byteStart = dataOffset !== null ? baseDataOffset + dataOffset : implicitDataCursor;
          const byteEnd = Math.min(streamBytes.byteLength, byteStart + runBytesLength);
          implicitDataCursor = byteEnd;

          if (byteEnd > byteStart) {
            chunks.push({
              trackId,
              priorityOrder,
              timeSec: decodeTime / mediaTimescale,
              sampleCount: count,
              sampleDescIdx,
              bytes: streamBytes.subarray(byteStart, byteEnd),
              fileOffset: 0
            });
          }
        }
      }

      i = j - 1;
    }

    return {
      trackId,
      isVideo,
      codec,
      mediaTimescale,
      totalMediaDuration,
      totalSampleCount,
      trakBox,
      mdiaBox,
      mdhdBox,
      minfBox,
      stblBox,
      stsdBytes: streamBytes.subarray(stsdBox.start, stsdBox.end),
      streamBytes,
      chunks,
      sampleDurations,
      sampleSizes,
      sampleCtos,
      hasNonZeroCto,
      hasNegativeCto,
      syncSamples
    };
  }

  /**
   * Builds stts (Decoding Time-to-Sample) box via run-length encoding
   */
  static buildStts(durations) {
    const entries = [];
    for (let i = 0; i < durations.length; i++) {
      const d = durations[i];
      const last = entries[entries.length - 1];
      if (last && last.delta === d) {
        last.count++;
      } else {
        entries.push({ count: 1, delta: d });
      }
    }
    const payload = new Uint8Array(8 + entries.length * 8);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 0, false); // version=0, flags=0
    view.setUint32(4, entries.length, false);
    for (let i = 0; i < entries.length; i++) {
      view.setUint32(8 + i * 8, entries[i].count, false);
      view.setUint32(12 + i * 8, entries[i].delta, false);
    }
    return Mp4Muxer.makeBox('stts', [payload]);
  }

  /**
   * Builds ctts (Composition Time-to-Sample) box via run-length encoding
   */
  static buildCtts(ctos, useSignedV1) {
    const entries = [];
    for (let i = 0; i < ctos.length; i++) {
      const c = ctos[i];
      const last = entries[entries.length - 1];
      if (last && last.offset === c) {
        last.count++;
      } else {
        entries.push({ count: 1, offset: c });
      }
    }
    const payload = new Uint8Array(8 + entries.length * 8);
    const view = new DataView(payload.buffer);
    view.setUint32(0, useSignedV1 ? 0x01000000 : 0, false);
    view.setUint32(4, entries.length, false);
    for (let i = 0; i < entries.length; i++) {
      view.setUint32(8 + i * 8, entries[i].count, false);
      if (useSignedV1) {
        view.setInt32(12 + i * 8, entries[i].offset, false);
      } else {
        view.setUint32(12 + i * 8, entries[i].offset, false);
      }
    }
    return Mp4Muxer.makeBox('ctts', [payload]);
  }

  /**
   * Builds stss (Sync Sample / Keyframe) box
   */
  static buildStss(syncSampleNumbers) {
    const payload = new Uint8Array(8 + syncSampleNumbers.length * 4);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 0, false);
    view.setUint32(4, syncSampleNumbers.length, false);
    for (let i = 0; i < syncSampleNumbers.length; i++) {
      view.setUint32(8 + i * 4, syncSampleNumbers[i], false);
    }
    return Mp4Muxer.makeBox('stss', [payload]);
  }

  /**
   * Builds stsc (Sample-to-Chunk) box with run-length compression
   */
  static buildStsc(chunks) {
    const entries = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const prev = entries[entries.length - 1];
      if (!prev || prev.samplesPerChunk !== c.sampleCount || prev.sampleDescIdx !== c.sampleDescIdx) {
        entries.push({
          firstChunk: i + 1,
          samplesPerChunk: c.sampleCount,
          sampleDescIdx: c.sampleDescIdx
        });
      }
    }
    const payload = new Uint8Array(8 + entries.length * 12);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 0, false);
    view.setUint32(4, entries.length, false);
    for (let i = 0; i < entries.length; i++) {
      const base = 8 + i * 12;
      view.setUint32(base, entries[i].firstChunk, false);
      view.setUint32(base + 4, entries[i].samplesPerChunk, false);
      view.setUint32(base + 8, entries[i].sampleDescIdx, false);
    }
    return Mp4Muxer.makeBox('stsc', [payload]);
  }

  /**
   * Builds stsz (Sample Size) box
   */
  static buildStsz(sizes) {
    const payload = new Uint8Array(12 + sizes.length * 4);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 0, false); // version=0, flags=0
    view.setUint32(4, 0, false); // sample_size=0 (variable per sample)
    view.setUint32(8, sizes.length, false);
    for (let i = 0; i < sizes.length; i++) {
      view.setUint32(12 + i * 4, sizes[i], false);
    }
    return Mp4Muxer.makeBox('stsz', [payload]);
  }

  /**
   * Builds stco (32-bit) or co64 (64-bit) Chunk Offset box
   */
  static buildChunkOffsetsBox(chunks, use64Bit) {
    if (!use64Bit) {
      const payload = new Uint8Array(8 + chunks.length * 4);
      const view = new DataView(payload.buffer);
      view.setUint32(0, 0, false);
      view.setUint32(4, chunks.length, false);
      for (let i = 0; i < chunks.length; i++) {
        view.setUint32(8 + i * 4, chunks[i].fileOffset, false);
      }
      return Mp4Muxer.makeBox('stco', [payload]);
    }
    const payload = new Uint8Array(8 + chunks.length * 8);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 0, false);
    view.setUint32(4, chunks.length, false);
    for (let i = 0; i < chunks.length; i++) {
      Mp4Muxer.writeUint64(view, 8 + i * 8, chunks[i].fileOffset);
    }
    return Mp4Muxer.makeBox('co64', [payload]);
  }

  /**
   * Assembles a complete progressive trak box with populated stbl and exact tkhd/elst/mdhd durations
   */
  static buildProgressiveTrak(trackData, dstMovieTimescale, use64BitOffsets) {
    const { streamBytes, trakBox, mdiaBox, mdhdBox, minfBox } = trackData;
    const trackMovieDuration = Math.round(
      (trackData.totalMediaDuration / trackData.mediaTimescale) * dstMovieTimescale
    );

    // 1. Patch tkhd (track_ID, flags |= 0x03 enabled+in_movie, duration)
    const tkhdBox = Mp4Muxer.findBox(streamBytes, 'tkhd', trakBox.payloadStart, trakBox.end);
    const tkhdCopy = new Uint8Array(streamBytes.subarray(tkhdBox.start, tkhdBox.end));
    const tkhdView = new DataView(tkhdCopy.buffer);
    const tkhdVer = tkhdCopy[tkhdBox.headerSize];
    // Ensure track_enabled (0x1) | track_in_movie (0x2)
    tkhdCopy[tkhdBox.headerSize + 3] = tkhdCopy[tkhdBox.headerSize + 3] | 0x03;
    if (tkhdVer === 1) {
      tkhdView.setUint32(tkhdBox.headerSize + 20, trackData.trackId, false);
      Mp4Muxer.writeUint64(tkhdView, tkhdBox.headerSize + 28, trackMovieDuration);
    } else {
      tkhdView.setUint32(tkhdBox.headerSize + 12, trackData.trackId, false);
      tkhdView.setUint32(tkhdBox.headerSize + 20, Math.min(0xffffffff, trackMovieDuration), false);
    }

    // 2. Patch optional edts -> elst segment_duration to dstMovieTimescale while preserving media_time
    let edtsBytes = null;
    const edtsBox = Mp4Muxer.findBox(streamBytes, 'edts', trakBox.payloadStart, trakBox.end);
    if (edtsBox) {
      edtsBytes = new Uint8Array(streamBytes.subarray(edtsBox.start, edtsBox.end));
      const elst = Mp4Muxer.findBox(edtsBytes, 'elst', 8, edtsBytes.byteLength);
      if (elst) {
        const elstView = new DataView(edtsBytes.buffer);
        const elstVer = edtsBytes[elst.payloadStart];
        const entryCount = elstView.getUint32(elst.payloadStart + 4, false);
        if (entryCount === 1) {
          if (elstVer === 1 && elst.payloadStart + 28 <= elst.end) {
            Mp4Muxer.writeUint64(elstView, elst.payloadStart + 8, trackMovieDuration);
          } else if (elstVer === 0 && elst.payloadStart + 20 <= elst.end) {
            elstView.setUint32(elst.payloadStart + 8, Math.min(0xffffffff, trackMovieDuration), false);
          }
        }
      }
    }

    // 3. Patch mdhd duration
    const mdhdCopy = new Uint8Array(streamBytes.subarray(mdhdBox.start, mdhdBox.end));
    const mdhdView = new DataView(mdhdCopy.buffer);
    const mdhdVer = mdhdCopy[mdhdBox.headerSize];
    if (mdhdVer === 1) {
      Mp4Muxer.writeUint64(mdhdView, mdhdBox.headerSize + 24, trackData.totalMediaDuration);
    } else {
      mdhdView.setUint32(mdhdBox.headerSize + 16, Math.min(0xffffffff, trackData.totalMediaDuration), false);
    }

    // 4. Build progressive stbl
    const stblChildren = [trackData.stsdBytes, Mp4Muxer.buildStts(trackData.sampleDurations)];
    if (trackData.hasNonZeroCto) {
      stblChildren.push(Mp4Muxer.buildCtts(trackData.sampleCtos, trackData.hasNegativeCto));
    }
    if (trackData.isVideo && trackData.syncSamples.length > 0) {
      stblChildren.push(Mp4Muxer.buildStss(trackData.syncSamples));
    }
    stblChildren.push(
      Mp4Muxer.buildStsc(trackData.chunks),
      Mp4Muxer.buildStsz(trackData.sampleSizes),
      Mp4Muxer.buildChunkOffsetsBox(trackData.chunks, use64BitOffsets)
    );
    const newStbl = Mp4Muxer.makeBox('stbl', stblChildren);

    // 5. Rebuild minf preserving vmhd/smhd and dinf
    const minfKids = Mp4Muxer.parseBoxes(streamBytes, minfBox.payloadStart, minfBox.end);
    const minfPayloads = [];
    for (const k of minfKids) {
      if (k.type === 'stbl') {
        minfPayloads.push(newStbl);
      } else {
        minfPayloads.push(streamBytes.subarray(k.start, k.end));
      }
    }
    const newMinf = Mp4Muxer.makeBox('minf', minfPayloads);

    // 6. Rebuild mdia preserving hdlr and optional elng
    const mdiaKids = Mp4Muxer.parseBoxes(streamBytes, mdiaBox.payloadStart, mdiaBox.end);
    const mdiaPayloads = [];
    for (const k of mdiaKids) {
      if (k.type === 'mdhd') mdiaPayloads.push(mdhdCopy);
      else if (k.type === 'minf') mdiaPayloads.push(newMinf);
      else mdiaPayloads.push(streamBytes.subarray(k.start, k.end));
    }
    const newMdia = Mp4Muxer.makeBox('mdia', mdiaPayloads);

    // 7. Rebuild trak ([tkhd, optional edts, mdia])
    const trakPayloads = [tkhdCopy];
    if (edtsBytes) trakPayloads.push(edtsBytes);
    trakPayloads.push(newMdia);
    return {
      bytes: Mp4Muxer.makeBox('trak', trakPayloads),
      trackMovieDuration
    };
  }

  /**
   * Core progressive builder supporting 1 track (de-fragmenting audio/video) or 2 tracks (muxing video + audio)
   * @param {Array<{bytes: Uint8Array, boxes: Array, moov: Object}>} rawStreams
   * @param {Object} [options]
   * @param {boolean} [options.isAudioOnly=false]
   * @returns {Uint8Array[]}
   */
  static _buildProgressiveChunks(rawStreams, { isAudioOnly = false } = {}) {
    const primary = rawStreams[0];
    const pMvhdBox = Mp4Muxer.findBox(primary.bytes, 'mvhd', primary.moov.payloadStart, primary.moov.end);
    if (!pMvhdBox) return [primary.bytes];

    const { timescale: dstMovieTimescale } = Mp4Muxer.buildPatchedMvhd(
      primary.bytes.subarray(pMvhdBox.start, pMvhdBox.end),
      null,
      null
    );

    const parsedTracks = [];
    for (let idx = 0; idx < rawStreams.length; idx++) {
      const s = rawStreams[idx];
      const tData = Mp4Muxer.extractProgressiveTrackData(s.bytes, s.boxes, s.moov, idx + 1, idx);
      if (tData && tData.chunks.length > 0) {
        parsedTracks.push(tData);
      }
    }

    // If input had no fMP4 moof fragments (already progressive), return untouched
    if (parsedTracks.length === 0) {
      return [primary.bytes];
    }

    // Interleave all media chunks chronologically so audio and video sit side-by-side on disk
    const interleavedChunks = [];
    for (const t of parsedTracks) {
      for (const c of t.chunks) interleavedChunks.push(c);
    }
    interleavedChunks.sort((a, b) => {
      if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
      return a.priorityOrder - b.priorityOrder;
    });

    let mdatPayloadBytes = 0;
    for (const c of interleavedChunks) {
      mdatPayloadBytes += c.bytes.byteLength;
    }

    const videoTrack = parsedTracks.find((t) => t.isVideo);
    const ftyp = Mp4Muxer.makeProgressiveFtyp({
      isAudioOnly,
      codec: videoTrack ? videoTrack.codec : 'avc1'
    });

    // Estimate whether 64-bit co64 offsets are needed (>= 3.9 GiB)
    const use64Bit = mdatPayloadBytes > 0xefffffff;

    // Pass 1: Build moov with placeholder 0 offsets to determine exact moov byte length
    let maxMovieDuration = 0;
    const dummyTraks = parsedTracks.map((t) => {
      const built = Mp4Muxer.buildProgressiveTrak(t, dstMovieTimescale, use64Bit);
      if (built.trackMovieDuration > maxMovieDuration) {
        maxMovieDuration = built.trackMovieDuration;
      }
      return built.bytes;
    });

    const { bytes: finalMvhd } = Mp4Muxer.buildPatchedMvhd(
      primary.bytes.subarray(pMvhdBox.start, pMvhdBox.end),
      maxMovieDuration,
      parsedTracks.length + 1
    );

    const exactMoovLength =
      8 + finalMvhd.byteLength + dummyTraks.reduce((acc, b) => acc + b.byteLength, 0);
    const mdatHeader = Mp4Muxer.makeMdatHeader(mdatPayloadBytes);
    let currentFileOffset = ftyp.byteLength + exactMoovLength + mdatHeader.byteLength;

    for (const c of interleavedChunks) {
      c.fileOffset = currentFileOffset;
      currentFileOffset += c.bytes.byteLength;
    }

    // Pass 2: Build final trak boxes with exact absolute file offsets
    const finalTraks = parsedTracks.map(
      (t) => Mp4Muxer.buildProgressiveTrak(t, dstMovieTimescale, use64Bit).bytes
    );
    const finalMoov = Mp4Muxer.makeBox('moov', [finalMvhd, ...finalTraks]);

    const output = [ftyp, finalMoov, mdatHeader];
    for (const c of interleavedChunks) {
      output.push(c.bytes);
    }
    return output;
  }

  /**
   * Multiplexes video fMP4 and audio fMP4 into an ordered array of Uint8Array chunks
   * representing a 100% standard progressive fast-start .mp4 file.
   * @param {Uint8Array|ArrayBuffer} videoInput
   * @param {Uint8Array|ArrayBuffer} audioInput
   * @returns {Uint8Array[]}
   */
  static muxToChunks(videoInput, audioInput) {
    const videoBytes = videoInput instanceof Uint8Array ? videoInput : new Uint8Array(videoInput);
    const audioBytes = audioInput instanceof Uint8Array ? audioInput : new Uint8Array(audioInput);

    const videoBoxes = Mp4Muxer.parseBoxes(videoBytes);
    const audioBoxes = Mp4Muxer.parseBoxes(audioBytes);

    const videoMoov = videoBoxes.find((b) => b.type === 'moov');
    const audioMoov = audioBoxes.find((b) => b.type === 'moov');

    if (!videoMoov || !audioMoov) {
      return [videoBytes];
    }

    return Mp4Muxer._buildProgressiveChunks(
      [
        { bytes: videoBytes, boxes: videoBoxes, moov: videoMoov },
        { bytes: audioBytes, boxes: audioBoxes, moov: audioMoov }
      ],
      { isAudioOnly: false }
    );
  }

  /**
   * Multiplexes video fMP4 and audio fMP4 directly into a playable progressive MP4 Blob
   * @param {Uint8Array|ArrayBuffer} videoInput
   * @param {Uint8Array|ArrayBuffer} audioInput
   * @returns {Blob}
   */
  static muxToBlob(videoInput, audioInput) {
    const chunks = Mp4Muxer.muxToChunks(videoInput, audioInput);
    return new Blob(chunks, { type: 'video/mp4' });
  }

  /**
   * Converts a single-track DASH fMP4 stream (e.g. YouTube standalone M4A audio or video-only MP4)
   * into a clean, non-fragmented progressive .m4a / .mp4 Blob.
   * @param {Uint8Array|ArrayBuffer} streamInput
   * @param {Object} [options]
   * @param {boolean} [options.isAudioOnly=false]
   * @returns {Blob}
   */
  static remuxSingleTrackToBlob(streamInput, { isAudioOnly = false } = {}) {
    const bytes = streamInput instanceof Uint8Array ? streamInput : new Uint8Array(streamInput);
    const boxes = Mp4Muxer.parseBoxes(bytes);
    const moov = boxes.find((b) => b.type === 'moov');
    if (!moov) {
      return new Blob([bytes], { type: isAudioOnly ? 'audio/mp4' : 'video/mp4' });
    }
    const chunks = Mp4Muxer._buildProgressiveChunks([{ bytes, boxes, moov }], { isAudioOnly });
    return new Blob(chunks, { type: isAudioOnly ? 'audio/mp4' : 'video/mp4' });
  }
}

if (typeof window !== 'undefined') {
  window.Mp4Muxer = Mp4Muxer;
}
if (typeof globalThis !== 'undefined') {
  globalThis.Mp4Muxer = Mp4Muxer;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Mp4Muxer };
}
