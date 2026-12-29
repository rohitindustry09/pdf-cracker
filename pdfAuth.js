const crypto = require('crypto');

const PAD = Buffer.from([
  0x28,0xBF,0x4E,0x5E,0x4E,0x75,0x8A,0x41,0x64,0x00,0x4E,0x56,0xFF,0xFA,0x01,0x08,
  0x2E,0x2E,0x00,0xB6,0xD0,0x68,0x3E,0x80,0x2F,0x0C,0xA9,0xFE,0x64,0x53,0x69,0x7A
]);

function rc4(key, data) {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xFF;
    const t = S[i]; S[i] = S[j]; S[j] = t;
  }
  let i = 0; j = 0;
  const out = Buffer.alloc(data.length);
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xFF;
    j = (j + S[i]) & 0xFF;
    const t = S[i]; S[i] = S[j]; S[j] = t;
    out[k] = data[k] ^ S[(S[i] + S[j]) & 0xFF];
  }
  return out;
}

function padPassword(pwBuf) {
  if (pwBuf.length >= 32) return pwBuf.slice(0, 32);
  return Buffer.concat([pwBuf, PAD.slice(0, 32 - pwBuf.length)]);
}

function computeKey(password, enc) {
  const padded = padPassword(Buffer.from(password, 'latin1'));
  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(enc.P, 0);

  const hash = crypto.createHash('md5');
  hash.update(padded);
  hash.update(enc.O);
  hash.update(pBuf);
  hash.update(enc.id);
  if (enc.R >= 4 && !enc.encryptMetadata) hash.update(Buffer.from([0xFF,0xFF,0xFF,0xFF]));
  let digest = hash.digest();

  if (enc.R >= 3) {
    for (let i = 0; i < 50; i++) {
      digest = crypto.createHash('md5').update(digest.slice(0, enc.keyLengthBytes)).digest();
    }
  }
  return digest.slice(0, enc.keyLengthBytes);
}

function computeU(key, enc) {
  const h = crypto.createHash('md5');
  h.update(PAD);
  h.update(enc.id);
  let result = rc4(key, h.digest());
  for (let i = 1; i <= 19; i++) {
    const roundKey = Buffer.alloc(key.length);
    for (let b = 0; b < key.length; b++) roundKey[b] = key[b] ^ i;
    result = rc4(roundKey, result);
  }
  return result;
}

function tryPassword(password, enc) {
  const key = computeKey(password, enc);
  const computedU = computeU(key, enc);
  return computedU.equals(enc.U.slice(0, 16));
}

module.exports = { tryPassword };