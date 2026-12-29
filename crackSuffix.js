const { parsePdfEncryption } = require('./parsePdf');
const { tryPassword } = require('./pdfAuth');

const filePath = process.argv[2];
const knownSuffix = process.argv[3];
const totalLength = parseInt(process.argv[4] || '11', 10);

if (!filePath || !knownSuffix) {
  console.error('Usage: node crackSuffix.js <path-to-pdf> <known-last-digits> [totalLength=11]');
  process.exit(1);
}

if (!Number.isInteger(totalLength) || totalLength < 1 || totalLength > 15) {
  console.error('Invalid totalLength: ' + process.argv[4] + '. Must be an integer from 1 to 15.');
  process.exit(1);
}
if (!/^\d+$/.test(knownSuffix)) {
  console.error('Known suffix must contain only digits, got: "' + knownSuffix + '"');
  process.exit(1);
}

const unknownLen = totalLength - knownSuffix.length;
if (unknownLen < 0) {
  console.error('Known suffix (' + knownSuffix.length + ' digits) is longer than totalLength (' + totalLength + ').');
  process.exit(1);
}

const enc = parsePdfEncryption(filePath);
const total = Math.pow(10, unknownLen);

console.log('Trying ' + total + ' combinations, suffix fixed as "' + knownSuffix + '"...');

let found = null;
for (let n = 0; n < total; n++) {
  const prefix = n.toString().padStart(unknownLen, '0');
  const candidate = prefix + knownSuffix;
  if (tryPassword(candidate, enc)) { found = candidate; break; }
}

console.log(found ? ('\n*** PASSWORD FOUND: ' + found + ' ***') : '\nNo match found in this range.');