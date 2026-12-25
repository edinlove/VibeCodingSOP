// 2026-12-25 阶段 C（Slide）：交付物 deck.zip（store-only zip，UTF-8 文件名），与 scripts/vcsop-data.js 的 buildZip 同格式。
// 放在 js/ 下是因为发布包里不包含 scripts/（迁移工具只在源码仓使用）。CommonJS。
(function () {
  'use strict';
  const zlib = require('zlib');
  let CRC_TABLE = null;
  function makeCrcTable() {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
    return t;
  }
  function crc32(buf) {
    if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
    if (!CRC_TABLE) CRC_TABLE = makeCrcTable();
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xFF];
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function dosDateTime(d) {
    d = d instanceof Date && !isNaN(d) ? d : new Date();
    const y = Math.max(d.getFullYear(), 1980);
    return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
  }
  function buildZip(entries) {
    if (!Array.isArray(entries) || entries.length > 65535) throw new Error('too many zip entries');
    const chunks = [];
    const central = [];
    let offset = 0;
    for (const e of entries) {
      if (!e || typeof e.path !== 'string' || !Buffer.isBuffer(e.data)) throw new Error('bad zip entry');
      const nameBuf = Buffer.from(e.path, 'utf8');
      if (nameBuf.length > 0xFFFF) throw new Error('zip entry name too long: ' + e.path);
      const data = e.data;
      if (data.length > 0xFFFFFFF0) throw new Error('zip entry too large (2GB+): ' + e.path);
      const crc = crc32(data);
      const dt = dosDateTime(e.mtime);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0);
      lh.writeUInt16LE(20, 4);
      lh.writeUInt16LE(0x0800, 6);
      lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(dt.time, 10);
      lh.writeUInt16LE(dt.date, 12);
      lh.writeUInt32LE(crc, 14);
      lh.writeUInt32LE(data.length, 18);
      lh.writeUInt32LE(data.length, 22);
      lh.writeUInt16LE(nameBuf.length, 26);
      lh.writeUInt16LE(0, 28);
      chunks.push(lh, nameBuf, data);
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0);
      cd.writeUInt16LE(20, 4);
      cd.writeUInt16LE(20, 6);
      cd.writeUInt16LE(0x0800, 8);
      cd.writeUInt16LE(0, 10);
      cd.writeUInt16LE(dt.time, 12);
      cd.writeUInt16LE(dt.date, 14);
      cd.writeUInt32LE(crc, 16);
      cd.writeUInt32LE(data.length, 20);
      cd.writeUInt32LE(data.length, 24);
      cd.writeUInt16LE(nameBuf.length, 28);
      cd.writeUInt16LE(0, 30);
      cd.writeUInt16LE(0, 32);
      cd.writeUInt16LE(0, 34);
      cd.writeUInt16LE(0, 36);
      cd.writeUInt32LE(0, 38);
      cd.writeUInt32LE(offset, 42);
      central.push(cd, nameBuf);
      offset += 30 + nameBuf.length + data.length;
    }
    const cdStart = offset;
    for (const c of central) offset += c.length;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(offset - cdStart, 12);
    end.writeUInt32LE(cdStart, 16);
    end.writeUInt16LE(0, 20);
    return Buffer.concat(chunks.concat(central, [end]));
  }
  module.exports = { crc32: crc32, buildZip: buildZip };
})();
