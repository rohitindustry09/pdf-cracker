const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const { renderProgress, endProgressLine } = require('./progressBar');

const filePath = process.argv[2];
const knownSuffix = process.argv[3];
const totalLength = parseInt(process.argv[4] || '11', 10);
const numWorkers = parseInt(process.argv[5] || '10', 10);

if (!filePath || !knownSuffix) {
  console.error('Usage: node crackSuffix.js <path-to-pdf> <known-last-digits> [totalLength=11] [numWorkers=10] [rangeStart] [rangeEnd]');
  console.error('  rangeStart/rangeEnd operate over the UNKNOWN prefix only (0 to 10^unknownDigits).');
  process.exit(1);
}
if (!/^\d+$/.test(knownSuffix)) {
  console.error('Known suffix must contain only digits, got: "' + knownSuffix + '"');
  process.exit(1);
}
if (!Number.isInteger(totalLength) || totalLength < 1 || totalLength > 15) {
  console.error('Invalid totalLength: ' + process.argv[4] + '. Must be an integer from 1 to 15 (10^length must fit in a safe JS integer).');
  process.exit(1);
}

const unknownLen = totalLength - knownSuffix.length;
if (unknownLen < 0) {
  console.error('Known suffix (' + knownSuffix.length + ' digits) is longer than totalLength (' + totalLength + ').');
  process.exit(1);
}
if (!Number.isInteger(numWorkers) || numWorkers < 1) {
  console.error('Invalid numWorkers: ' + process.argv[5]);
  process.exit(1);
}

const rangeStart = process.argv[6] !== undefined ? parseInt(process.argv[6], 10) : 0;
const rangeEnd = process.argv[7] !== undefined ? parseInt(process.argv[7], 10) : Math.pow(10, unknownLen);

if (
  !Number.isFinite(rangeEnd) ||
  !Number.isInteger(rangeStart) ||
  !Number.isInteger(rangeEnd) ||
  rangeStart < 0 ||
  rangeEnd > Math.pow(10, unknownLen) ||
  rangeStart >= rangeEnd
) {
  console.error('Invalid range [' + rangeStart + ', ' + rangeEnd + ') for ' + unknownLen + ' unknown digit(s).');
  process.exit(1);
}

const progressDir = path.join(__dirname, 'progress');
fs.mkdirSync(progressDir, { recursive: true });
const foundFile = path.join(__dirname, 'found-password.txt');

// Namespace progress files per target PDF + known suffix + unknown length,
// so different PDFs or different known-suffix guesses never share or skip
// each other's progress.
const fileId = crypto
  .createHash('sha1')
  .update(path.resolve(filePath))
  .digest('hex')
  .slice(0, 10);
const tag = fileId + '_suffix' + knownSuffix + '_len' + unknownLen;

const totalRange = rangeEnd - rangeStart;
const chunk = Math.ceil(totalRange / numWorkers);

let alreadyDone = 0;
const chunkInfo = [];
for (let c = 0; c < numWorkers; c++) {
  const startIndex = rangeStart + c * chunk;
  const endIndex = Math.min(startIndex + chunk, rangeEnd);
  if (startIndex >= endIndex) continue;
  const progressFile = path.join(progressDir, tag + '_worker' + c + '.txt');
  let resumeFrom = startIndex;
  if (fs.existsSync(progressFile)) {
    const saved = parseInt(fs.readFileSync(progressFile, 'utf8').trim(), 10);
    if (!isNaN(saved) && saved >= startIndex && saved < endIndex) resumeFrom = saved;
  }
  alreadyDone += resumeFrom - startIndex;
  chunkInfo.push({ c, startIndex, endIndex, progressFile });
}

console.log(
  'Brute forcing ' + unknownLen + ' unknown digit(s), suffix fixed as "' + knownSuffix + '" (total length ' + totalLength + '), range [' +
    rangeStart.toLocaleString() + ' - ' + rangeEnd.toLocaleString() + ') = ' + totalRange.toLocaleString() +
    ' combinations across ' + chunkInfo.length + ' workers...'
);
console.log('Already completed from previous runs: ' + alreadyDone.toLocaleString() + ' (' + ((alreadyDone / totalRange) * 100).toFixed(2) + '%)');

let finished = 0;
let totalTried = alreadyDone;
let found = null;
const workers = [];
const startTime = Date.now();

for (const info of chunkInfo) {
  const w = new Worker(path.join(__dirname, 'worker.js'), {
    workerData: {
      filePath,
      length: unknownLen,
      startIndex: info.startIndex,
      endIndex: info.endIndex,
      progressFile: info.progressFile,
      suffix: knownSuffix,
    },
  });
  workers.push(w);

  w.on('message', (msg) => {
    if (msg.type === 'progress') {
      totalTried += msg.delta;
    } else if (msg.type === 'done') {
      if (msg.found && !found) {
        found = msg.found;
        endProgressLine();
        console.log('*** PASSWORD FOUND: ' + found + ' ***');
        fs.writeFileSync(foundFile, 'PDF: ' + filePath + '\nPassword: ' + found + '\nFound at: ' + new Date().toString() + '\n');
        console.log('Saved to: ' + foundFile);
        workers.forEach((x) => x.terminate());
      }
    }
  });
  w.on('error', (err) => {
    endProgressLine();
    console.error('[worker ' + info.c + ' crashed] ' + (err && err.stack ? err.stack : err));
  });
  w.on('exit', (code) => {
    if (code !== 0) {
      endProgressLine();
      console.error('[worker ' + info.c + ' exited with code ' + code + ']');
    }
    finished++;
    if (finished === workers.length) {
      clearInterval(interval);
      if (!found) {
        endProgressLine();
        console.log('All workers finished this range. Password not found here.');
      }
      process.exit(found ? 0 : 1);
    }
  });
}

const interval = setInterval(() => {
  renderProgress({ done: totalTried, total: totalRange, startTime, baseDone: alreadyDone, label: 'suffix "' + knownSuffix + '"' });
}, 250);
interval.unref();
