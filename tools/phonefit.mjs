// Does the phone layout fit? Runs in the phone page: every preset, both hands, with and without the picture. Returns what is wrong, as text.
// [width, height, { left, right, top, bottom } insets as the phone reports them]. The last one is held upright, where the page turns itself.
export const PHONES = [[568, 320, {}], [640, 360, {}], [667, 331, {}], [800, 360, { left: 32 }], [812, 375, { left: 44, right: 44, bottom: 21 }], [844, 390, { left: 47, right: 47, bottom: 21 }], [852, 393, { left: 59, right: 59, bottom: 21 }], [932, 430, { left: 59, right: 59, bottom: 21 }], [393, 759, { top: 59, bottom: 34 }]];
export const LAYOUTS = ['easy', 'touch', 'tilt', 'pro', 'pro tilt'].flatMap((preset) => [false, true].flatMap((pic) => [false, true].map((swap) => ({ preset, pic, swap }))));

/** Puts the page into one layout, fills in the widest values and measures. Everything happens in one go, so the running game cannot change it in between. */
export function measure({ layouts, insets }) {
  const B = document.body, $ = (s) => document.querySelector(s), F = __pad.frame, out = [], keep = [B.className, B.dataset.preset, B.dataset.steer], texts = { dpos: '12', dtot: '/12', dgear: '8', dspd: '328', dunit: 'km/h', dlap: 'Lap 12/20', dgap: 'Ahead 12.4s' }, was = {};
  const side = F.turn === 90 ? { left: insets.top, right: insets.bottom, bottom: insets.left } : F.turn === 270 ? { left: insets.bottom, right: insets.top, bottom: insets.right } : insets, L = side.left || 0, R = F.w - (side.right || 0), D = F.h - (side.bottom || 0);
  for (const k in texts) { was[k] = $('#' + k).textContent; $('#' + k).textContent = texts[k]; } const drs = $('#drs').className; $('#drs').className = 'act ready'; for (const q of ['#say', '#flag', '#nopic']) $(q).style.visibility = 'hidden';
  const still = document.createElement('style'); still.textContent = '* { transition: none !important; animation: none !important; }'; document.head.append(still);
  for (const { preset, pic, swap } of layouts) {
    const [name, tilt] = preset.split(' '), pro = name === 'pro', steer = tilt || name === 'tilt' ? 'tilt' : 'touch'; B.dataset.preset = name; B.dataset.steer = steer; for (const [k, v] of Object.entries({ pro, arcade: !pro, pic, swap, lean: pro && steer === 'tilt', menu: false })) B.classList.toggle(k, v);
    const at = `${preset}${pic ? ' with picture' : ''}${swap ? ', left hand' : ''}`, seen = (e) => { const s = getComputedStyle(e); return e.getClientRects().length > 0 && s.visibility !== 'hidden' && +s.opacity > 0.05; }, atoms = [];
    const add = (n, e, text, free) => { if (!e || !seen(e)) return; let r; if (text) { const g = document.createRange(); g.selectNodeContents(e); r = F.box({ getBoundingClientRect: () => g.getBoundingClientRect() }); if (!r.width) return; } else r = F.box(e); atoms.push({ n, e, r, text, free }); };
    for (const k of [...Object.keys(texts).map((k) => '#' + k), '#lanes > span', '#brake > span', '#boost > span', '#throttle > span', '#drs > span', '#stream > span', '#chip', '#link b', '.ident', '.paddle.l em', '.paddle.r em']) add(k, $(k), true);
    for (const e of document.querySelectorAll('#tools button')) add('#' + e.id, e); for (const k of ['#lights', '#drs', '#chip', '#cfgbtn svg', '#centre', '#lean .wheelbar', '.paddle.l', '.paddle.r', '#lanes svg', '.dial']) add(k, $(k)); if (pro) add('#boost', $('#boost'));
    for (const k of ['#brake', '#boost', '#throttle']) { add(k + ' plate', pro && !pic ? (k === '#boost' ? null : $(k)) : $(k + ' > .plate'), false, !(pro && !pic)); add(k + ' gauge', $(k + ' > .gauge'), false, true); } // big touch shapes may run off the edge of the glass; what they say may not
    for (const a of atoms) {
      const { r } = a; if (!a.free && (r.left < L - 0.6 || r.right > R + 0.6 || r.bottom > D + 0.6 || r.top < -0.6)) out.push(`${at}: ${a.n} enters an inset by ${Math.round(Math.max(L - r.left, r.right - R, r.bottom - D, -r.top))}`);
      const box = a.text && a.e.closest('button, .paddle'); if (box) { const q = F.box(box); if (r.left < q.left + 1 || r.right > q.right - 1 || r.top < q.top - 1 || r.bottom > q.bottom + 1) out.push(`${at}: ${a.n} is clipped`); }
      for (const b of atoms) { if (b === a || atoms.indexOf(b) < atoms.indexOf(a) || a.e.contains(b.e) || b.e.contains(a.e) || (a.free && b.free) || (a.free || b.free) && a.e.parentElement === b.e.parentElement) continue; const x = Math.min(r.right, b.r.right) - Math.max(r.left, b.r.left), y = Math.min(r.bottom, b.r.bottom) - Math.max(r.top, b.r.top); if (x > 1 && y > 1) out.push(`${at}: ${a.n} over ${b.n} by ${Math.round(x)}x${Math.round(y)}`); }
    }
  }
  still.remove(); [B.className, B.dataset.preset, B.dataset.steer] = keep; $('#drs').className = drs; for (const k in texts) $('#' + k).textContent = was[k]; for (const q of ['#say', '#flag', '#nopic']) $(q).style.visibility = ''; return out;
}
