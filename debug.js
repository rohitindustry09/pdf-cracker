const { parsePdfEncryption } = require('./parsePdf');

const filePath = process.argv[2];
const enc = parsePdfEncryption(filePath);

console.log('V:', enc.V);
console.log('R:', enc.R);
console.log('P:', enc.P);
console.log('keyLengthBytes:', enc.keyLengthBytes);
console.log('encryptMetadata:', enc.encryptMetadata);
console.log('ID (hex):', enc.id.toString('hex'));
console.log('O (hex):', enc.O.toString('hex'), '- length:', enc.O.length);
console.log('U (hex):', enc.U.toString('hex'), '- length:', enc.U.length);