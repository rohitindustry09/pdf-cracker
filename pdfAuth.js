const crypto = require('crypto');

const PAD = Buffer.from([
  0x28,0xBF,0x4E,0x5E,0x4E,0x75,0x8A,0x41,0x64,0x00,0x4E,0x56,0xFF,0xFA,0x01,0x08,
  0x2E,0x2E,0x00,0xB6,0xD0,0x68,0x3E,0x80,0x2F,0x0C,0xA9,0xFE,0x64,0x53,0x69,0x7A
]);
const METADATA_OFF_FLAG = Buffer.from([0xFF, 0xFF, 0xFF, 0xFF]);

// --- Reusable scratch buffers --------------------------------------------
// This module is only ever driven synchronously, one candidate at a time,
// within a single worker thread (worker.js's for-loop awaits nothing and
// never calls tryPassword re-entrantly). That makes it safe to reuse a few
// scratch buffers across calls instead of allocating fresh ones per
// candidate - at tens of thousands of candidates/sec the original version's
// ~60+ small allocations per candidate (RC4's 256-byte S-box + output
// buffer, 20x per candidate; a fresh roundKey buffer 19x per candidate;
// Buffer.concat for padding) created enough GC pressure to measurably slow
// things down. Each scratch buffer's contents are only valid until the next
// call that writes into it - every caller here consumes its result
// synchronously before that can happen.
const rc4Sbox = new Uint8Array(256);
const rc4OutScratch = Buffer.alloc(64); // real inputs here are always <= 32 bytes
const paddedScratch = Buffer.alloc(32);

function rc4(key, data) {
  const S = rc4Sbox;
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xFF;
    const t = S[i]; S[i] = S[j]; S[j] = t;
  }
  let i = 0; j = 0;
  const len = data.length;
  const out = rc4OutScratch.subarray(0, len);
  for (let k = 0; k < len; k++) {
    i = (i + 1) & 0xFF;
    j = (j + S[i]) & 0xFF;
    const t = S[i]; S[i] = S[j]; S[j] = t;
    // Safe even though `out` and `data` can alias the same backing memory
    // (a chained rc4() call's input is the previous call's output): each
    // index is read before it is overwritten, and no index depends on any
    // other, so in-place overwrite cannot corrupt a value before it's used.
    out[k] = data[k] ^ S[(S[i] + S[j]) & 0xFF];
  }
  return out;
}

function padPassword(pwBuf) {
  if (pwBuf.length >= 32) return pwBuf.subarray(0, 32);
  pwBuf.copy(paddedScratch, 0);
  PAD.copy(paddedScratch, pwBuf.length, 0, 32 - pwBuf.length);
  return paddedScratch;
}

// The parts of computeKey's first hash input that never depend on the
// password - only on the file's /Encrypt dictionary - computed once per
// `enc` object and cached on it, instead of rebuilt on every candidate.
function getStaticKeySuffix(enc) {
  if (enc._staticKeySuffix) return enc._staticKeySuffix;
  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(enc.P, 0);
  const parts = [enc.O, pBuf, enc.id];
  if (enc.R >= 4 && !enc.encryptMetadata) parts.push(METADATA_OFF_FLAG);
  enc._staticKeySuffix = Buffer.concat(parts);
  return enc._staticKeySuffix;
}

// computeU's MD5(PAD + id) step never depends on the password either -
// cache it once per `enc` instead of recomputing it for every candidate.
function getPadIdDigest(enc) {
  if (enc._padIdDigest) return enc._padIdDigest;
  const h = crypto.createHash('md5');
  h.update(PAD);
  h.update(enc.id);
  enc._padIdDigest = h.digest();
  return enc._padIdDigest;
}

function computeKey(password, enc) {
  const padded = padPassword(Buffer.from(password, 'latin1'));
  const staticSuffix = getStaticKeySuffix(enc);

  const hash = crypto.createHash('md5');
  hash.update(padded);
  hash.update(staticSuffix);
  let digest = hash.digest();

  if (enc.R >= 3) {
    for (let i = 0; i < 50; i++) {
      digest = crypto.createHash('md5').update(digest.subarray(0, enc.keyLengthBytes)).digest();
    }
  }
  return digest.subarray(0, enc.keyLengthBytes);
}

function computeU(key, enc) {
  let result = rc4(key, getPadIdDigest(enc));
  const roundKey = Buffer.alloc(key.length);
  for (let i = 1; i <= 19; i++) {
    for (let b = 0; b < key.length; b++) roundKey[b] = key[b] ^ i;
    result = rc4(roundKey, result);
  }
  return result;
}

function tryPassword(password, enc) {
  const key = computeKey(password, enc);
  const computedU = computeU(key, enc);
  return computedU.equals(enc.U.subarray(0, 16));
}

module.exports = { tryPassword };
