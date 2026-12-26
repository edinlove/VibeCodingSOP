// 音频格式与 ffmpeg：mp3/wav/ogg 直传；m4a 先直传（45000151 再转码）；aac/amr/spx 强制转 mp3（与 Python 原版一致）。
// ffmpeg 只在本机做格式转换/截取；识别由云端 AI 完成。ffmpegPath 来自“设置 → 配置 → voice2md”。
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const AUDIO_EXTS = ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.amr', '.spx'];
const DIRECT_FORMATS = new Set(['mp3', 'wav', 'ogg']);
const DIRECT_TRY_FORMATS = new Set(['m4a']);
const IGNORED_FILES = new Set(['.DS_Store', 'Thumbs.db']);

function extOf(file) { return path.extname(file).toLowerCase(); }
function isAudio(file) { return AUDIO_EXTS.includes(extOf(file)); }
// 返回 'direct' | 'm4a' | 'transcode' | null
function classify(file) {
  const f = extOf(file).slice(1);
  if (DIRECT_FORMATS.has(f)) return 'direct';
  if (DIRECT_TRY_FORMATS.has(f)) return 'm4a';
  if (AUDIO_EXTS.includes('.' + f)) return 'transcode';
  return null;
}
function which(name) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? String(process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').concat(['.exe']) : [''];
  for (const d of dirs) {
    for (const e of exts) {
      const p = path.join(d, name + e);
      try { if (fs.statSync(p).isFile()) return p; } catch (_) { /* 继续 */ }
    }
  }
  return null;
}
// ffmpeg 解析：设置里填 ffmpeg.exe 绝对路径优先；否则 PATH 里的 ffmpeg
function resolveFfmpeg(configured) {
  const c = String(configured || '').trim();
  if (c) {
    let p = c;
    try { if (fs.statSync(p).isDirectory()) p = path.join(p, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'); } catch (_) { /* 不存在 */ }
    try { if (fs.statSync(p).isFile()) return { ffmpeg: p, ffprobe: ffprobeSibling(p), source: '设置' }; } catch (_) { return { ffmpeg: null, ffprobe: null, source: '设置路径不存在：' + c }; }
  }
  const w = which('ffmpeg');
  return { ffmpeg: w, ffprobe: w ? ffprobeSibling(w) : which('ffprobe'), source: w ? 'PATH' : '未找到' };
}
function ffprobeSibling(ffmpeg) {
  const d = path.dirname(ffmpeg), n = path.basename(ffmpeg).replace(/ffmpeg/i, 'ffprobe');
  const p = path.join(d, n);
  try { if (fs.statSync(p).isFile()) return p; } catch (_) { /* 无 */ }
  return which('ffprobe');
}
// 不依赖 ffmpeg 的时长估算：mp3（CBR/Xing）/ wav / m4a（mvhd）
function probeFast(file) {
  try {
    const ext = extOf(file);
    if (ext === '.wav') return probeWav(file);
    if (ext === '.m4a' || ext === '.mp4') return probeMp4(file);
    if (ext === '.mp3') return probeMp3(file);
    if (ext === '.ogg') return probeOgg(file);
  } catch (_) { /* 读不出 */ }
  return null;
}
function probeWav(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(4096); const n = fs.readSync(fd, b, 0, b.length, 0);
    if (n < 44 || b.toString('ascii', 0, 4) !== 'RIFF') return null;
    let off = 12, byteRate = 0, dataSize = 0;
    while (off + 8 <= n) {
      const id = b.toString('ascii', off, off + 4); const sz = b.readUInt32LE(off + 4);
      if (id === 'fmt ' && off + 20 <= n) byteRate = b.readUInt32LE(off + 16);
      if (id === 'data') { dataSize = sz; break; }
      off += 8 + sz + (sz % 2);
    }
    if (!byteRate || !dataSize || dataSize === 0xFFFFFFFF) return null;
    return dataSize / byteRate;
  } finally { fs.closeSync(fd); }
}
function probeMp3(file) {
  const fd = fs.openSync(file, 'r');
  let start = 0, len = 0, b;
  try {
    const st = fs.fstatSync(fd); len = st.size;
    b = Buffer.alloc(Math.min(len, 64 * 1024));
    fs.readSync(fd, b, 0, b.length, 0);
  } finally { fs.closeSync(fd); }
  if (b.toString('ascii', 0, 3) === 'ID3') start = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) + (b[5] & 0x10 ? 10 : 0);
  const rates = { 1: [32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448], 2: [32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384] };
  const srs = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  for (let i = start; i < b.length - 4; i++) {
    if (b[i] !== 0xFF || (b[i + 1] & 0xE0) !== 0xE0) continue;
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, bri = b[i + 2] >> 4, sri = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) continue;
    const table = ver === 3 ? rates[1] : rates[2];
    const kbps = table[bri - 1]; const sr = srs[ver][sri];
    const samplesPerFrame = 1152;
    const frameLen = Math.floor((ver === 3 ? 144000 : 72000) * kbps / sr) + pad;
    // Xing/Info 帧：帧数 → 精确时长
    const tag = b.toString('ascii', i + 4 + (ver === 3 ? (pad ? 15 : 13) : (pad ? 15 : 13)), i + 4 + 20);
    const x = b.indexOf('Xing', i + 4); const xi = b.indexOf('Info', i + 4);
    const q = x >= 0 && x < i + 200 ? x : (xi >= 0 && xi < i + 200 ? xi : -1);
    if (q >= 0) {
      const flags = b.readUInt32BE(q + 4);
      if (flags & 1) { const frames = b.readUInt32BE(q + 8); return frames * samplesPerFrame / sr; }
    }
    return (len - start - (i - start)) * 8 / (kbps * 1000);
  }
  return null;
}
function probeMp4(file) {
  const st = fs.statSync(file); const size = st.size;
  const readAt = (off, n) => { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(n); const k = fs.readSync(fd, b, 0, n, off); return b.slice(0, k); } finally { fs.closeSync(fd); } };
  const chunks = [];
  const head = readAt(0, Math.min(size, 2 * 1024 * 1024)); chunks.push(head);
  if (size > 4 * 1024 * 1024) chunks.push(readAt(Math.max(0, size - 1024 * 1024), 1024 * 1024));
  for (const b of chunks) {
    let i = 0;
    while ((i = b.indexOf('mvhd', i)) >= 0) {
      if (i + 20 > b.length) break;
      const ver = b[i + 4];
      let timescale, dur;
      if (ver === 1) { if (i + 32 > b.length) break; timescale = b.readUInt32BE(i + 24); dur = Number(b.readBigUInt64BE(i + 28)); }
      else { timescale = b.readUInt32BE(i + 16); dur = b.readUInt32BE(i + 20); }
      if (timescale && dur) return dur / timescale;
      i += 4;
    }
  }
  return null;
}
function probeOgg() { return null; } // ogg 直传，时长显示“—”
// ffprobe：转码时保持一致采样率/声道/码率
function ffprobeAudio(ffprobe, file) {
  return new Promise(resolve => {
    if (!ffprobe) return resolve({});
    const args = ['-v', 'quiet', '-print_format', 'json', '-show_streams', '-show_format', '-select_streams', 'a:0', file];
    const p = cp.spawn(ffprobe, args, { windowsHide: true });
    let out = ''; p.stdout.on('data', d => { out += d; });
    const t = setTimeout(() => { try { p.kill(); } catch (_) {} resolve({}); }, 30000);
    p.on('close', () => {
      clearTimeout(t);
      try {
        const data = JSON.parse(out || '{}'); const s = (data.streams || [])[0] || {}; const f = data.format || {};
        resolve({ sample_rate: Number(s.sample_rate) || null, channels: Number(s.channels) || null, bit_rate: Number(s.bit_rate) || null, duration: f.duration ? Number(f.duration) : null });
      } catch (_) { resolve({}); }
    });
    p.on('error', () => { clearTimeout(t); resolve({}); });
  });
}
// 转码：ffmpeg -y -i src [-ar] [-ac] [-b:a] -c:a libmp3lame dst（与 Python 相同参数）
function transcode(ffmpeg, ffprobe, src, dst, opts) {
  const o = opts || {};
  return new Promise((resolve, reject) => {
    if (!ffmpeg) return reject(new Error('转码需要 ffmpeg，但未检测到。请在“设置 → 配置 → voice2md”填写 ffmpeg 路径，或安装后加入 PATH'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    ffprobeAudio(ffprobe, src).then(info => {
      const args = ['-y', '-i', src, '-progress', 'pipe:1', '-nostats'];
      if (info.sample_rate) args.push('-ar', String(info.sample_rate));
      if (info.channels) args.push('-ac', String(info.channels));
      if (info.bit_rate) args.push('-b:a', String(info.bit_rate));
      args.push('-c:a', 'libmp3lame', dst);
      const p = cp.spawn(ffmpeg, args, { windowsHide: true });
      let err = ''; let buf = '';
      p.stdout.on('data', d => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (line.startsWith('out_time_ms=') && o.onProgress && info.duration) o.onProgress(Math.min(1, Number(line.slice(12)) / 1e6 / info.duration));
        }
      });
      p.stderr.on('data', d => { err += d; if (err.length > 8000) err = err.slice(-4000); });
      p.on('error', e => reject(new Error('ffmpeg 启动失败：' + e.message)));
      p.on('close', code => {
        if (code === 0) resolve(dst);
        else reject(new Error('ffmpeg 转码失败：' + (err.slice(-500) || 'exit ' + code)));
      });
    }, reject);
  });
}
// 截取前 N 秒转 mp3（付费试识别用；无 ffmpeg 时调用方改整段上传）
function clipToMp3(ffmpeg, src, dst, seconds) {
  return new Promise((resolve, reject) => {
    if (!ffmpeg) return reject(new Error('截取需要 ffmpeg'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const p = cp.spawn(ffmpeg, ['-y', '-i', src, '-t', String(seconds), '-ac', '1', '-ar', '16000', '-b:a', '64k', '-c:a', 'libmp3lame', dst], { windowsHide: true });
    let err = '';
    p.stderr.on('data', d => { err += d; if (err.length > 8000) err = err.slice(-4000); });
    p.on('error', e => reject(new Error('ffmpeg 启动失败：' + e.message)));
    p.on('close', code => (code === 0 ? resolve(dst) : reject(new Error('ffmpeg 截取失败：' + (err.slice(-400) || 'exit ' + code)))));
  });
}
function durationText(sec) {
  if (!sec || !isFinite(sec) || sec <= 0) return '—';
  const t = Math.round(sec);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
module.exports = {
  AUDIO_EXTS, IGNORED_FILES, extOf, isAudio, classify, which, resolveFfmpeg, ffprobeSibling,
  probeFast, ffprobeAudio, transcode, clipToMp3, durationText,
};
