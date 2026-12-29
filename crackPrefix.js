const { runPartialCrack } = require('./partialCrack');

const filePath = process.argv[2];
const knownPrefix = process.argv[3];
const totalLength = parseInt(process.argv[4] || '11', 10);
const numWorkers = parseInt(process.argv[5] || '10', 10);
const rangeStart = process.argv[6] !== undefined ? parseInt(process.argv[6], 10) : undefined;
const rangeEnd = process.argv[7] !== undefined ? parseInt(process.argv[7], 10) : undefined;

if (!filePath || !knownPrefix) {
  console.error('Usage: node crackPrefix.js <path-to-pdf> <known-first-digits> [totalLength=11] [numWorkers=10] [rangeStart] [rangeEnd]');
  console.error('  rangeStart/rangeEnd operate over the UNKNOWN suffix only (0 to 10^unknownDigits).');
  process.exit(1);
}

runPartialCrack({
  filePath,
  knownDigits: knownPrefix,
  position: 'prefix',
  totalLength,
  numWorkers,
  rangeStart,
  rangeEnd,
});
