const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { HttpError } = require('../httpError');

const UPLOAD_DIR = path.join(__dirname, '../../uploads');
const MIME_EXT = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

function parseDataUrl(dataUrl) {
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl || '');
  if (!match) throw new HttpError(400, 'Upload must be a base64 data URL');
  const mime = match[1].toLowerCase();
  if (!MIME_EXT[mime]) throw new HttpError(400, 'Only PDF, PNG, JPEG, or WebP uploads are allowed');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length < 8) throw new HttpError(400, 'File is empty');
  if (buffer.length > 5 * 1024 * 1024) throw new HttpError(400, 'File exceeds 5 MB');
  const head = buffer.subarray(0, 12);
  const pdf = head.subarray(0, 4).toString() === '%PDF';
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const webp = head.subarray(0, 4).toString() === 'RIFF' && head.subarray(8, 12).toString() === 'WEBP';
  const matches = (mime === 'application/pdf' && pdf) || (mime === 'image/png' && png) || (mime === 'image/jpeg' && jpeg) || (mime === 'image/webp' && webp);
  if (!matches) throw new HttpError(400, 'File contents do not match the declared type');
  return { mime, buffer };
}

function saveDataUrl(dataUrl) {
  const { mime, buffer } = parseDataUrl(dataUrl);
  const filename = `${randomUUID()}${MIME_EXT[mime]}`;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
  return { filename, mime, size: buffer.length };
}

function readUpload(filename) {
  if (!/^[\w.-]+$/.test(filename || '')) throw new HttpError(400, 'Invalid file name');
  const full = path.join(UPLOAD_DIR, filename);
  if (!full.startsWith(UPLOAD_DIR)) throw new HttpError(400, 'Invalid file name');
  if (!fs.existsSync(full)) throw new HttpError(404, 'File not found');
  return { full, buffer: fs.readFileSync(full) };
}

module.exports = { parseDataUrl, saveDataUrl, readUpload, MIME_EXT };
