const fs = require('fs');

function hexStringToBuffer(hex) {
  hex = hex.replace(/\s+/g, '');
  if (hex.length % 2 === 1) hex += '0';
  return Buffer.from(hex, 'hex');
}

function parseLiteralString(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '\\') {
      const n = raw[i + 1];
      if (n === 'n') { out.push(0x0A); i++; }
      else if (n === 'r') { out.push(0x0D); i++; }
      else if (n === 't') { out.push(0x09); i++; }
      else if (n === 'b') { out.push(0x08); i++; }
      else if (n === 'f') { out.push(0x0C); i++; }
      else if (n === '(') { out.push(0x28); i++; }
      else if (n === ')') { out.push(0x29); i++; }
      else if (n === '\\') { out.push(0x5C); i++; }
      else if (n === '\n') { i++; }
      else if (/[0-7]/.test(n)) {
        let oct = n, j = i + 2, k = 0;
        while (k < 2 && /[0-7]/.test(raw[j])) { oct += raw[j]; j++; k++; }
        out.push(parseInt(oct, 8) & 0xFF);
        i = j - 1;
      } else { out.push(n.charCodeAt(0)); i++; }
    } else out.push(c.charCodeAt(0));
  }
  return Buffer.from(out);
}

function extractBalancedParens(str, startIdx) {
  let depth = 1, i = startIdx;
  for (; i < str.length; i++) {
    if (str[i] === '\\') { i++; continue; }
    if (str[i] === '(') depth++;
    else if (str[i] === ')') { depth--; if (depth === 0) break; }
  }
  return str.slice(startIdx, i);
}

function findDictValue(dictStr, key) {
  const idx = dictStr.indexOf('/' + key);
  if (idx === -1) return null;
  let i = idx + key.length + 1;
  while (/\s/.test(dictStr[i])) i++;
  if (dictStr[i] === '<') {
    const end = dictStr.indexOf('>', i);
    return { type: 'hex', value: dictStr.slice(i + 1, end) };
  } else if (dictStr[i] === '(') {
    return { type: 'literal', value: extractBalancedParens(dictStr, i + 1) };
  } else {
    const m = dictStr.slice(i).match(/^[^\/>\s]+(\s+\d+\s+R)?/);
    return { type: 'raw', value: m ? m[0].trim() : null };
  }
}

function parsePdfEncryption(filePath) {
  const buf = fs.readFileSync(filePath);
  const str = buf.toString('latin1');

  const trailerMatches = [...str.matchAll(/trailer\s*<<([\s\S]*?)>>/g)];
  let trailerBody = trailerMatches.length ? trailerMatches[trailerMatches.length - 1][1] : null;

  if (!trailerBody) {
    const xrefMatches = [...str.matchAll(/\d+\s+\d+\s+obj([\s\S]*?)stream/g)];
    for (const m of xrefMatches) {
      if (m[1].includes('/Type') && m[1].includes('/XRef') && m[1].includes('/Encrypt')) {
        trailerBody = m[1]; break;
      }
    }
  }
  if (!trailerBody) throw new Error('Could not locate trailer or XRef stream dictionary.');

  const encRef = findDictValue(trailerBody, 'Encrypt');
  if (!encRef || encRef.type !== 'raw') throw new Error('Could not find /Encrypt reference.');
  const refMatch = encRef.value.match(/^(\d+)\s+(\d+)\s+R/);
  if (!refMatch) throw new Error('Could not parse /Encrypt reference.');
  const [, objNum, genNum] = refMatch;

  let idBuf;
  const arrMatch = trailerBody.match(/\/ID\s*\[\s*(<[0-9A-Fa-f]+>|\([\s\S]*?\))/);
  if (arrMatch) {
    const first = arrMatch[1];
    idBuf = first.startsWith('<')
      ? hexStringToBuffer(first.slice(1, -1))
      : parseLiteralString(first.slice(1, -1));
  }
  if (!idBuf) throw new Error('Could not find /ID in trailer.');

  const objRegex = new RegExp(`(^|[^0-9])${objNum}\\s+${genNum}\\s+obj([\\s\\S]*?)endobj`);
  const objMatch = str.match(objRegex);
  if (!objMatch) throw new Error(`Could not find encrypt object ${objNum} ${genNum} obj.`);
  const encDict = objMatch[2];
  const get = (key) => findDictValue(encDict, key);

  const V = parseInt((get('V') || {}).value || '1', 10);
  const R = parseInt((get('R') || {}).value || '2', 10);
  const lengthBits = parseInt((get('Length') || {}).value || '40', 10);
  const P = parseInt((get('P') || {}).value, 10);
  const emVal = get('EncryptMetadata');
  const encryptMetadata = emVal ? emVal.value !== 'false' : true;

  const Oentry = get('O'), Uentry = get('U');
  if (!Oentry || !Uentry) throw new Error('Could not find /O or /U.');
  const O = Oentry.type === 'hex' ? hexStringToBuffer(Oentry.value) : parseLiteralString(Oentry.value);
  const U = Uentry.type === 'hex' ? hexStringToBuffer(Uentry.value) : parseLiteralString(Uentry.value);

  return { V, R, keyLengthBytes: lengthBits / 8, P, encryptMetadata, id: idBuf, O, U };
}

module.exports = { parsePdfEncryption };