// Halcyon GP identity: a diving kingfisher (the halcyon of the name) reduced to two strokes, plus the drawn icons.
export const MARK = `<svg class="mark" viewBox="0 0 72 40" aria-hidden="true"><path fill="var(--teal)" d="M72 24.5 38 11C27 6.6 14 5.6 0 0c3.2 9.4 10.4 15.6 20.5 18.4Z"/><path fill="var(--orange)" d="M70 26.4 21.6 20.6C24.2 31 33 37.4 43.6 34.6c8.6-2.3 16-7.3 26.4-8.2Z"/></svg>`;
export const WORDMARK = `<span class="wordmark" role="img" aria-label="Halcyon GP">Halcyon<b>GP</b></span>`;
const svg = (d, extra = '') => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" ${extra}>${d}</svg>`;
export const ICON = {
  centre: svg('<path d="M12 4v6M12 14v6M4.500 12h5M14.500 12h5"/><circle cx="12" cy="12" r="2.600"/>'),
  buzz: svg('<rect x="8" y="4" width="8" height="16" rx="1.500"/><path d="M4.500 8v8M1.500 10v4M19.500 8v8M22.500 10v4"/>'),
  camera: svg('<path d="M3 7.5h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="3.6"/>'),
  look: svg('<path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 6 6v3"/>'),
  auto: svg('<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="2.4"/><path d="M3.6 10.5c5-1 6-1 8.4-1s3.4 0 8.4 1M12 14.4v6"/>'),
  pause: svg('<path d="M8.5 5v14M15.5 5v14" stroke-width="2.6"/>'),
  gear: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
  up: svg('<path d="m5 15 7-7 7 7" stroke-width="2.4"/>'), down: svg('<path d="m5 9 7 7 7-7" stroke-width="2.4"/>'), left: svg('<path d="m15 5-7 7 7 7" stroke-width="2.4"/>'), right: svg('<path d="m9 5 7 7-7 7" stroke-width="2.4"/>'),
  phone: svg('<rect x="2.5" y="6.5" width="19" height="11" rx="1.6"/><path d="M5.4 10.4v3.2M18.6 12h.01"/>'),
  pad: svg('<path d="M7.5 7h9c3 0 4.6 3 4.9 8.200.2 3.4-3 4-4.600 1.300L15.700 15H8.300l-1.100 1.500C5.600 19.200 2.400 18.600 2.600 15.200 2.900 10 4.500 7 7.500 7z"/><path d="M8.500 9.500v3M7 11h3M15.800 11h.01"/>'),
  keys: svg('<rect x="2.500" y="6" width="19" height="12" rx="1.200"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7.500 14.300h9"/>'),
  full: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'), reset: svg('<path d="M5.500 8.500A8 8 0 1 1 4 13"/><path d="M5 3.500v5.500h5.500"/>'), live: svg('<path d="M3 7.500h18V19H3z"/><path d="m8 3.500 4 4 4-4"/><path d="m10.500 10.800 4 2.450-4 2.450z" fill="currentColor"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
};
