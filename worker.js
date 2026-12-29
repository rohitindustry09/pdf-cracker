const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const { parsePdfEncryption } = require('./parsePdf');
const { tryPassword } = require('./pdfAuth');

const { filePath, length, startIndex, endIndex, progressFile, prefix, suffix } = workerData;
const enc = parsePdfEncryption(filePath);

let resumeFrom = startIndex;
if (fs.existsSync(progressFile)) {
  const saved = parseInt(fs.readFileSync(progressFile, 'utf8').trim(), 10);
  if (!isNaN(saved) && saved >= startIndex && saved < endIndex) resumeFrom = saved;
}

let found = null;
let count = 0;

// `length` here is the number of digits THIS worker iterates over - the
// full password length when nothing is fixed, or just the unknown
// (unfixed) digit count when a known prefix and/or suffix is supplied.
// Supports a known prefix, a known suffix, both at once, or neither.
for (let n = resumeFrom; n < endIndex; n++) {
  const digits = n.toString().padStart(length, '0');
  const candidate = (prefix || '') + digits + (suffix || '');
  count++;
  if (tryPassword(candidate, enc)) { found = candidate; break; }
  if (count % 50000 === 0) {
    fs.writeFileSync(progressFile, String(n));
    parentPort.postMessage({ type: 'progress', delta: 50000 });
  }
}

if (!found) fs.writeFileSync(progressFile, String(endIndex));
parentPort.postMessage({ type: 'done', found, count });