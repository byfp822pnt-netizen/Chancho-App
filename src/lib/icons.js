/**
 * Clean inline SVG icons (Lucide-inspired, 100% offline).
 */
function svg(paths, size = 20, cls = '') {
  return `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

export const icons = {
  home: (size = 22) => svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5"/>', size),
  list: (size = 22) => svg('<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>', size),
  pie: (size = 22) => svg('<path d="M12 2v10l8.5 5"/><circle cx="12" cy="12" r="9"/>', size),
  settings: (size = 22) => svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>', size),
  plus: (size = 24) => svg('<path d="M12 5v14"/><path d="M5 12h14"/>', size),
  sun: (size = 18) => svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>', size),
  moon: (size = 18) => svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>', size),
  swap: (size = 16) => svg('<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>', size),
  card: (size = 18) => svg('<rect width="20" height="14" x="2" y="5" rx="3"/><path d="M2 10h20"/>', size),
  wallet: (size = 18) => svg('<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>', size),
  banknote: (size = 20) => svg('<rect width="20" height="12" x="2" y="6" rx="2.5"/><path d="M12 9v6"/><path d="M14 10.3a2 2 0 0 0-2-.8c-1.1 0-2 .6-2 1.3s.9 1.1 2 1.2c1.1.1 2 .5 2 1.3s-.9 1.2-2 1.2a2 2 0 0 1-2-.8"/><path d="M6 10h.01"/><path d="M18 14h.01"/>', size),
  chevLeft: (size = 18) => svg('<path d="m15 18-6-6 6-6"/>', size),
  chevRight: (size = 18) => svg('<path d="m9 18 6-6-6-6"/>', size),
  search: (size = 18) => svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', size),
  close: (size = 20) => svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', size),
  trash: (size = 18) => svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>', size),
  zap: (size = 16) => svg('<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>', size),
  download: (size = 18) => svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>', size),
  upload: (size = 18) => svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>', size),
  edit: (size = 16) => svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', size),
  alert: (size = 16) => svg('<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>', size),
  chanchoLogo: (size = 38) => `
    <svg width="${size}" height="${size}" viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        <radialGradient id="chancho-inline-bg" cx="50%" cy="48%" r="58%">
          <stop offset="0%" stop-color="#41305F"/>
          <stop offset="52%" stop-color="#251E31"/>
          <stop offset="100%" stop-color="#191422"/>
        </radialGradient>
      </defs>
      <rect width="512" height="512" fill="url(#chancho-inline-bg)"/>
      <circle cx="260" cy="126" r="52" fill="none" stroke="#E8A5BC" stroke-width="15"/>
      <path d="M 260 90 V 162" fill="none" stroke="#E8A5BC" stroke-width="12" stroke-linecap="round"/>
      <path d="M 277 109 C 277 98 244 97 244 111 C 244 123 278 124 278 139 C 278 152 243 152 243 140" fill="none" stroke="#E8A5BC" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 226 232 Q 260 223 294 232" fill="none" stroke="#E8A5BC" stroke-width="16" stroke-linecap="round"/>
      <path d="M 170 224 L 166 184 Q 186 184 208 204 C 245 190 296 193 328 216 C 356 236 364 274 358 308 C 353 334 338 352 326 362 L 326 382 Q 309 388 292 382 L 292 364 Q 254 370 216 364 L 216 382 Q 198 388 184 382 L 184 360 C 166 346 156 332 152 320 L 132 318 Q 124 316 124 304 L 124 282 Q 124 270 132 268 L 146 264 C 152 246 160 234 170 224 Z" fill="none" stroke="#F5F1FA" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 358 296 C 378 298 394 286 392 272 C 390 262 377 264 378 275 C 379 285 392 287 398 276" fill="none" stroke="#F5F1FA" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `.trim(),
};
