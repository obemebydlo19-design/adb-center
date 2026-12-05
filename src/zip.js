'use strict';

/**
 * Минимальный ZIP-ридер без внешних зависимостей.
 * Поддерживает store/deflate, ZIP64, проверку размера при распаковке.
 * Нужен для .xapk / .apks / .apkm (это ZIP-контейнеры с APK и OBB внутри).
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_EOCD64_LOC = 0x07064b50;
const SIG_CD = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function readZipEntries(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 22) throw new Error('Файл слишком мал для ZIP: ' + path.basename(file));
    const maxBack = Math.min(size, 22 + 65535 + 20);
    const tail = Buffer.alloc(maxBack);
    fs.readSync(fd, tail, 0, maxBack, size - maxBack);
    let eocd = -1;
    for (let i = maxBack - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === SIG_EOCD) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Не ZIP-архив (не найден EOCD): ' + path.basename(file));
    let totalEntries = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    if (totalEntries === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) {
      const locPos = eocd - 20;
      if (locPos >= 0 && tail.readUInt32LE(locPos) === SIG_EOCD64_LOC) {
        const eocd64Offset = Number(tail.readBigUInt64LE(locPos + 8));
        const hdr = Buffer.alloc(56);
        fs.readSync(fd, hdr, 0, 56, eocd64Offset);
        if (hdr.readUInt32LE(0) === SIG_EOCD64) {
          totalEntries = Number(hdr.readBigUInt64LE(32));
          cdSize = Number(hdr.readBigUInt64LE(40));
          cdOffset = Number(hdr.readBigUInt64LE(48));
        }
      }
    }
    if (!totalEntries || !cdSize) throw new Error('Пустой ZIP-архив');
    const cd = Buffer.alloc(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOffset);
    const entries = [];
    let p = 0;
    while (p + 46 <= cd.length && cd.readUInt32LE(p) === SIG_CD) {
      const method = cd.readUInt16LE(p + 10);
      const crc = cd.readUInt32LE(p + 16);
      let compSize = cd.readUInt32LE(p + 20);
      let uncompSize = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      let localOffset = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/');
      const extraStart = p + 46 + nameLen;
      const extra = cd.slice(extraStart, extraStart + extraLen);
      if (compSize === 0xFFFFFFFF || uncompSize === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) {
        let q = 0;
        while (q + 4 <= extra.length) {
          const id = extra.readUInt16LE(q);
          const sz = extra.readUInt16LE(q + 2);
          if (id === 0x0001) {
            let r = q + 4;
            if (uncompSize === 0xFFFFFFFF) { uncompSize = Number(extra.readBigUInt64LE(r)); r += 8; }
            if (compSize === 0xFFFFFFFF) { compSize = Number(extra.readBigUInt64LE(r)); r += 8; }
            if (localOffset === 0xFFFFFFFF) { localOffset = Number(extra.readBigUInt64LE(r)); r += 8; }
            break;
          }
          q += 4 + sz;
        }
      }
      entries.push({ name, method, crc, compSize, uncompSize, localOffset, isDir: name.endsWith('/') });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

function readEntryBuffer(file, entry, limit) {
  const max = limit || 8 * 1024 * 1024;
  if (entry.uncompSize > max) throw new Error('Файл в архиве слишком большой: ' + entry.name);
  const fd = fs.openSync(file, 'r');
  try {
    const hdr = Buffer.alloc(30);
    fs.readSync(fd, hdr, 0, 30, entry.localOffset);
    if (hdr.readUInt32LE(0) !== SIG_LOCAL) throw new Error('Повреждён заголовок записи: ' + entry.name);
    const nameLen = hdr.readUInt16LE(26);
    const extraLen = hdr.readUInt16LE(28);
    const start = entry.localOffset + 30 + nameLen + extraLen;
    const comp = Buffer.alloc(entry.compSize);
    fs.readSync(fd, comp, 0, entry.compSize, start);
    if (entry.method === 0) return comp;
    if (entry.method === 8) return zlib.inflateRawSync(comp, { maxOutputLength: max });
    throw new Error('Неподдерживаемый метод сжатия ZIP: ' + entry.method);
  } finally {
    fs.closeSync(fd);
  }
}

async function extractEntry(file, entry, destPath) {
  const fd = fs.openSync(file, 'r');
  try {
    const hdr = Buffer.alloc(30);
    fs.readSync(fd, hdr, 0, 30, entry.localOffset);
    if (hdr.readUInt32LE(0) !== SIG_LOCAL) throw new Error('Повреждён заголовок записи: ' + entry.name);
    const nameLen = hdr.readUInt16LE(26);
    const extraLen = hdr.readUInt16LE(28);
    const start = entry.localOffset + 30 + nameLen + extraLen;
    const end = start + entry.compSize;
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const rs = fs.createReadStream(file, { start, end: end - 1 });
    if (entry.method === 0) {
      await pipeline(rs, fs.createWriteStream(destPath));
    } else if (entry.method === 8) {
      await pipeline(rs, zlib.createInflateRaw(), fs.createWriteStream(destPath));
    } else {
      throw new Error('Неподдерживаемый метод сжатия ZIP: ' + entry.method);
    }
    const outSize = fs.statSync(destPath).size;
    if (entry.uncompSize && outSize !== entry.uncompSize) {
      throw new Error('Ошибка распаковки (размер не совпал): ' + entry.name);
    }
    return destPath;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { readZipEntries, readEntryBuffer, extractEntry };
