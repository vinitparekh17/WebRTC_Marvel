// A self-signed certificate for the addresses of this computer, made with Node alone, so nothing else has to be installed.
// The private key stays in .certs (ignored by git, refused by the web server) and is readable by this user only.
import { generateKeyPairSync, sign, randomBytes, X509Certificate, createPrivateKey } from 'node:crypto';
import fs from 'node:fs'; import path from 'node:path';

const DAY = 864e5, LIFE = 365;
const tlv = (tag, ...parts) => { const b = Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))), n = b.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), b]); };
const seq = (...p) => tlv(0x30, ...p), oid = (...b) => tlv(0x06, b), utc = (d) => tlv(0x17, d.toISOString().replace(/[-:T]|\.\d+/g, '').slice(2)), yes = tlv(0x01, [255]);
const extension = (id, critical, value) => seq(oid(0x55, 0x1d, id), ...(critical ? [yes] : []), tlv(0x04, value));
/** {key, cert} as PEM text. */
export function makeCertificate(ips, names = ['localhost'], now = Date.now()) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), algorithm = seq(oid(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02)); // ECDSA with SHA-256
  const serial = randomBytes(16); serial[0] = (serial[0] & 0x7f) | 0x40; const name = seq(tlv(0x31, seq(oid(0x55, 0x04, 0x03), tlv(0x0c, 'Halcyon GP on this network'))));
  const san = seq(...names.map((n) => tlv(0x82, n)), ...ips.map((ip) => tlv(0x87, ip.split('.').map(Number))));
  const body = seq(tlv(0xa0, tlv(0x02, [2])), tlv(0x02, serial), algorithm, name, seq(utc(new Date(now - DAY)), utc(new Date(now + LIFE * DAY))), name, publicKey.export({ type: 'spki', format: 'der' }),
    tlv(0xa3, seq(extension(0x11, false, san), extension(0x13, true, seq()), extension(0x0f, true, tlv(0x03, [7, 0x80])), extension(0x25, false, seq(oid(0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x01)))))); // alternative names, not a CA, signatures only, web servers only
  const der = seq(body, algorithm, tlv(0x03, [0], sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n` };
}
/** The stored pair while it still covers every address and has a month left, otherwise a new one. Keeping it means phones are not asked again. */
export function loadCertificate(root, ips) {
  const dir = path.join(root, '.certs'), keyFile = path.join(dir, 'key.pem'), certFile = path.join(dir, 'cert.pem'), all = ['127.0.0.1', ...ips]; let known = [];
  try {
    const key = fs.readFileSync(keyFile, 'utf8'), cert = fs.readFileSync(certFile, 'utf8'), x = new X509Certificate(cert); known = [...(x.subjectAltName || '').matchAll(/IP Address:([\d.]+)/g)].map((m) => m[1]).slice(0, 12);
    if (all.every((ip) => known.includes(ip)) && Date.parse(x.validTo) - Date.now() > 30 * DAY && x.checkPrivateKey(createPrivateKey(key))) return { key, cert };
  } catch { /* none yet, or unreadable */ }
  const pair = makeCertificate([...new Set([...all, ...known])]);
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(keyFile, pair.key, { mode: 0o600 }); fs.chmodSync(keyFile, 0o600); fs.writeFileSync(certFile, pair.cert); } catch (e) { console.warn(`  The certificate could not be stored (${e.code}), so phones will see the warning again next time.`); }
  return pair;
}
