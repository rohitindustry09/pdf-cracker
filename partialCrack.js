// Shared multi-worker brute-force orchestration for when some digits of
// the password are already known, either at the start (prefix) or the end
// (suffix). crackPrefix.js and crackSuffix.js are thin CLI wrappers around
// this, so the worker/progress/validation logic exists in exactly one place.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const { renderProgress, endProgressLine } = require('./progressBar');

// position: 'prefix' (known digits come first, unknown digits follow) or
// 'suffix' (unknown digits come first, known digits follow).
function runPartialCrack({ filePath, knownDigits, position, totalLength, numWorkers, rangeStart, rangeEnd }) {
  if (!/^\d+$/.test(knownDigits)) {
    console.error('Known digits must contain only digits, got: "' + knownDigits + '"');
    process.exit(1);
  }
  if (!Number.isInteger(totalLength) || totalLength < 1 || totalLength > 15) {
    console.error('Invalid totalLength: ' + totalLength + '. Must be an integer from 1 to 15 (10^length must fit in a safe JS integer).');
    process.exit(1);
  }

  const unknownLen = totalLength - knownDigits.length;
  if (unknownLen < 0) {
    console.error('Known ' + position + ' (' + knownDigits.length + ' digits) is longer than totalLength (' + totalLength + ').');
    process.exit(1);
  }
  if (!Number.isInteger(numWorkers) || numWorkers < 1) {
    console.error('Invalid numWorkers: ' + numWorkers);
    process.exit(1);
  }

  const start = rangeStart !== undefined ? rangeStart : 0;
  const end = rangeEnd !== undefined ? rangeEnd : Math.pow(10, unknownLen);

  if (
    !Number.isFinite(end) ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > Math.pow(10, unknownLen) ||
    start >= end
  ) {
    console.error('Invalid range [' + start + ', ' + end + ') for ' + unknownLen + ' unknown digit(s).');
    process.exit(1);
  }

  const progressDir = path.join(__dirname, 'progress');
  fs.mkdirSync(progressDir, { recursive: true });
  const foundFile = path.join(__dirname, 'found-password.txt');

  // Namespace progress files per target PDF + which side is known + the
  // known digits + unknown length, so a prefix guess, a suffix guess, and
  // a different PDF never share or skip each other's progress.
  const fileId = crypto.createHash('sha1').update(path.resolve(filePath)).digest('hex').slice(0, 10);
  const tag = fileId + '_' + position + knownDigits + '_len' + unknownLen;

  const totalRange = end - start;
  const chunk = Math.ceil(totalRange / numWorkers);

  let alreadyDone = 0;
  const chunkInfo = [];
  for (let c = 0; c < numWorkers; c++) {
    const startIndex = start + c * chunk;
    const endIndex = Math.min(startIndex + chunk, end);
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

  const candidateShape = position === 'prefix' ? knownDigits + 'x'.repeat(unknownLen) : 'x'.repeat(unknownLen) + knownDigits;
  console.log(
    'Brute forcing ' + unknownLen + ' unknown digit(s), known ' + position + ' "' + knownDigits + '" (total length ' + totalLength +
      ', pattern ' + candidateShape + '), range [' + start.toLocaleString() + ' - ' + end.toLocaleString() + ') = ' +
      totalRange.toLocaleString() + ' combinations across ' + chunkInfo.length + ' workers...'
  );
  console.log('Already completed from previous runs: ' + alreadyDone.toLocaleString() + ' (' + ((alreadyDone / totalRange) * 100).toFixed(2) + '%)');

  let finished = 0;
  let totalTried = alreadyDone;
  let found = null;
  const workers = [];
  const startTime = Date.now();

  for (const info of chunkInfo) {
    const workerData = {
      filePath,
      length: unknownLen,
      startIndex: info.startIndex,
      endIndex: info.endIndex,
      progressFile: info.progressFile,
    };
    if (position === 'prefix') workerData.prefix = knownDigits;
    else workerData.suffix = knownDigits;

    const w = new Worker(path.join(__dirname, 'worker.js'), { workerData });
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
    renderProgress({ done: totalTried, total: totalRange, startTime, baseDone: alreadyDone, label: position + ' "' + knownDigits + '"' });
  }, 250);
  interval.unref();
}

module.exports = { runPartialCrack };
