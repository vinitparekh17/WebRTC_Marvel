// LAN address detection.
import os from 'node:os';

const VIRTUAL = /^(docker|br-|veth|virbr|vmnet|vboxnet|vEthernet|utun|tun|tap|wg|tailscale|zt|lxc|cni|flannel|llw|awdl|bridge)/i;
const score = (name, ip) => (VIRTUAL.test(name) ? -10 : 0) + (/^192\.168\./.test(ip) ? 3 : /^10\./.test(ip) ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 1 : /^169\.254\./.test(ip) ? -20 : 0) + (/^(en|eth|wl|wi-?fi|ethernet)/i.test(name) ? 2 : 0);
/** Private IPv4 addresses, most likely home-network one first. */
export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push({ name, ip: a.address, score: score(name, a.address) });
  return out.sort((a, b) => b.score - a.score).map((a) => a.ip).filter((ip, i, l) => l.indexOf(ip) === i).slice(0, 4);
}
