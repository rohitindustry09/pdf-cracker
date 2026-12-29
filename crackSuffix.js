const { parsePdfEncryption } = require('./parsePdf');
const { tryPassword } = require('./pdfAuth');

const filePath = process.argv[2];
const knownSuffix = process.argv[3];

if (!filePath || !knownSuffix) {
  console.error('Usage: node crackSuffix.js <path-to-pdf> <known-last-digits>');
  process.exit(1);
}

const enc = parsePdfEncryption(filePath);
const unknownLen = 11 - knownSuffix.length;
const total = Math.pow(10, unknownLen);

console.log('Trying ' + total + ' combinations, suffix fixed as "' + knownSuffix + '"...');

let found = null;
for (let n = 0; n < total; n++) {
  const prefix = n.toString().padStart(unknownLen, '0');
  const candidate = prefix + knownSuffix;
  if (tryPassword(candidate, enc)) { found = candidate; break; }
}

console.log(found ? ('\n*** PASSWORD FOUND: ' + found + ' ***') : '\nNo match found in this range.');