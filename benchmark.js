// Measures raw single-thread tryPassword() throughput against a real PDF's
// parsed /Encrypt dictionary, so optimization claims are backed by numbers
// instead of guesses. Does NOT search for the real password - just times
// how fast candidates can be tested.
const { parsePdfEncryption } = require('./parsePdf');
const { tryPassword } = require('./pdfAuth');

const filePath = process.argv[2];
const n = parseInt(process.argv[3] || '20000', 10);

if (!filePath) {
  console.error('Usage: node benchmark.js <path-to-pdf> [count=20000]');
  process.exit(1);
}

const enc = parsePdfEncryption(filePath);

// Warm up the JIT first so the timed section reflects steady-state speed.
for (let i = 0; i < 2000; i++) {
  tryPassword(i.toString().padStart(11, '0'), enc);
}

const start = process.hrtime.bigint();
for (let i = 0; i < n; i++) {
  tryPassword(i.toString().padStart(11, '0'), enc);
}
const end = process.hrtime.bigint();

const seconds = Number(end - start) / 1e9;
const rate = n / seconds;
console.log(n.toLocaleString() + ' candidates in ' + seconds.toFixed(3) + 's = ' + Math.round(rate).toLocaleString() + ' candidates/sec (single thread)');
