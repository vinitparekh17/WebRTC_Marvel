// LAN address detection and the optional self-signed certificate.
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { execFileSync } from 'node:child_process';

const VIRTUAL = /^(docker|br-|veth|virbr|vmnet|vboxnet|vEthernet|utun|tun|tap|wg|tailscale|zt|lxc|cni|flannel|llw|awdl|bridge)/i;
const score = (name, ip) => (VIRTUAL.test(name) ? -10 : 0) + (/^192\.168\./.test(ip) ? 3 : /^10\./.test(ip) ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 1 : /^169\.254\./.test(ip) ? -20 : 0) + (/^(en|eth|wl|wi-?fi|ethernet)/i.test(name) ? 2 : 0);
/** Private IPv4 addresses, most likely home-network one first. */
export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push({ name, ip: a.address, score: score(name, a.address) });
  return out.sort((a, b) => b.score - a.score).map((a) => a.ip).filter((ip, i, l) => l.indexOf(ip) === i).slice(0, 4);
}
/** Self-signed certificate for the current addresses, cached in .certs. Returns null when openssl is unavailable. */
export function selfSigned(root, ips) {
  const dir = path.join(root, '.certs'), key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem'), tag = path.join(dir, 'hosts.txt');
  const san = ['DNS:localhost', 'IP:127.0.0.1', ...ips.map((ip) => 'IP:' + ip)].join(',');
  try {
    const fresh = fs.existsSync(cert) && fs.existsSync(key) && fs.readFileSync(tag, 'utf8') === san && Date.now() - fs.statSync(cert).mtimeMs < 300 * 864e5;
    if (!fresh) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-subj', '/CN=Halcyon GP local', '-addext', 'subjectAltName=' + san, '-addext', 'extendedKeyUsage=serverAuth', '-keyout', key, '-out', cert], { stdio: 'ignore' });
      fs.chmodSync(key, 0o600); fs.writeFileSync(tag, san);
    }
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  } catch { return null; }
}
