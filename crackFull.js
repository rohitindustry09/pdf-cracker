const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const { renderProgress, endProgressLine } = require('./progressBar');

const filePath = process.argv[2];
const length = parseInt(process.argv[3] || '11', 10);
const numWorkers = parseInt(process.argv[4] || '10', 10);
const rangeStart = process.argv[5] !== undefined ? parseInt(process.argv[5], 10) : 0;
const rangeEnd = process.argv[6] !== undefined ? parseInt(process.argv[6], 10) : Math.pow(10, length);

if (!filePath) {
  console.error('Usage: node crackFull.js <path-to-pdf> [length] [numWorkers] [rangeStart] [rangeEnd]');
  process.exit(1);
}

// Guard against invalid/absurd arguments silently producing NaN/Infinity
// math downstream, which previously made every worker's loop never run a
// single iteration while still reporting "Password not found here" - a
// false negative that looked like a completed, exhaustive search.
if (!Number.isInteger(length) || length < 1 || length > 15) {
  console.error('Invalid length: ' + process.argv[3] + '. Must be an integer from 1 to 15 (10^length must fit in a safe JS integer).');
  process.exit(1);
}
if (!Number.isFinite(rangeEnd) || !Number.isInteger(rangeStart) || !Number.isInteger(rangeEnd) || rangeStart < 0 || rangeEnd > Math.pow(10, length) || rangeStart >= rangeEnd) {
  console.error('Invalid range [' + rangeStart + ', ' + rangeEnd + ') for length ' + length + '.');
  process.exit(1);
}
if (!Number.isInteger(numWorkers) || numWorkers < 1) {
  console.error('Invalid numWorkers: ' + process.argv[4]);
  process.exit(1);
}

const progressDir = path.join(__dirname, 'progress');
fs.mkdirSync(progressDir, { recursive: true });
const foundFile = path.join(__dirname, 'found-password.txt');

// Namespace progress files per target PDF (by resolved absolute path), so
// switching to a different PDF never reuses or skips another file's progress.
const fileId = crypto
  .createHash('sha1')
  .update(path.resolve(filePath))
  .digest('hex')
  .slice(0, 10);

const totalRange = rangeEnd - rangeStart;
const chunk = Math.ceil(totalRange / numWorkers);

// Read already-completed progress so the display reflects true cumulative total
let alreadyDone = 0;
const chunkInfo = [];
for (let c = 0; c < numWorkers; c++) {
  const startIndex = rangeStart + c * chunk;
  const endIndex = Math.min(startIndex + chunk, rangeEnd);
  if (startIndex >= endIndex) continue;
  const progressFile = path.join(progressDir, fileId + '_len' + length + '_worker' + c + '.txt');
  let resumeFrom = startIndex;
  if (fs.existsSync(progressFile)) {
    const saved = parseInt(fs.readFileSync(progressFile, 'utf8').trim(), 10);
    if (!isNaN(saved) && saved >= startIndex && saved < endIndex) resumeFrom = saved;
  }
  alreadyDone += (resumeFrom - startIndex);
  chunkInfo.push({ c, startIndex, endIndex, progressFile });
}

console.log('Brute forcing length ' + length + ', range [' + rangeStart.toLocaleString() + ' - ' + rangeEnd.toLocaleString() + ') = ' + totalRange.toLocaleString() + ' combinations across ' + numWorkers + ' workers...');
console.log('Already completed from previous runs: ' + alreadyDone.toLocaleString() + ' (' + ((alreadyDone / totalRange) * 100).toFixed(2) + '%)');

let finished = 0;
let totalTried = alreadyDone;
let found = null;
const workers = [];
const startTime = Date.now();

for (const info of chunkInfo) {
  const w = new Worker(path.join(__dirname, 'worker.js'), {
    workerData: { filePath, length, startIndex: info.startIndex, endIndex: info.endIndex, progressFile: info.progressFile }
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
        workers.forEach(x => x.terminate());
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
      clearInterval(progressTimer);
      if (!found) {
        endProgressLine();
        console.log('All workers finished this range. Password not found here.');
      }
      process.exit(found ? 0 : 1);
    }
  });
}

const progressTimer = setInterval(() => {
  renderProgress({ done: totalTried, total: totalRange, startTime, baseDone: alreadyDone, label: length + '-digit' });
}, 250);