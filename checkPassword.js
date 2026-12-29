const { parsePdfEncryption } = require('./parsePdf');
const { tryPassword } = require('./pdfAuth');

const filePath = process.argv[2];
const password = process.argv[3];

if (!filePath || password === undefined) {
  console.error('Usage: node checkPassword.js <path-to-pdf> <password>');
  process.exit(1);
}

const enc = parsePdfEncryption(filePath);
const ok = tryPassword(password, enc);

console.log(ok ? ('*** MATCH: "' + password + '" is correct ***') : ('No match: "' + password + '" is not the password.'));
process.exit(ok ? 0 : 1);
