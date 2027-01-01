// Original drawings for The World's attacks, each facing right. To use a ready-made picture or
// sound instead, put the file in public/stand/ and name it here, e.g. fist: 'fist.png'.
export type SpriteName = 'fist' | 'knife' | 'roller';
export const PICTURES: Partial<Record<SpriteName, string>> = {};
export const RECORDINGS: Partial<Record<'zw' | 'mb' | 'kn' | 'dp' | 'rr' | 'ze', string>> = {};

const finger = (y: number) => `
  <path d="M92 ${y} h34 q15 0 15 13 q0 13 -15 13 h-34 z" fill="url(#s)"/><path d="M98 ${y + 21} h27" stroke="#5d6c7d" stroke-width="3"/>
  <path d="M121 ${y + 1} h8 q16 1 16 12 q0 11 -16 12 h-8 q6 -12 0 -24 z" fill="url(#g)"/>`;
const svg: Record<SpriteName, [string, string]> = {
  fist: ['0 0 150 124', `
    <path d="M2 34 L46 24 V102 L2 92 Z" fill="url(#g)"/><path d="M14 32 V94 M26 29 V97" stroke="#7a5510" stroke-width="3"/>
    <path d="M42 14 h50 q12 0 12 12 v74 q0 12 -12 12 h-50 q-8 -48 0 -98 z" fill="url(#g)"/>
    ${finger(10)}${finger(35)}${finger(60)}${finger(85)}
    <path d="M44 104 q30 -22 62 -12 q12 5 8 14 q-4 9 -18 8 l-46 4 z" fill="url(#s)"/>
    <g transform="translate(70 56)"><path d="M0 -25 l5 6 8 -3 2 8 8 1 -1 8 6 5 -6 5 1 8 -8 1 -2 8 -8 -3 -5 6 -5 -6 -8 3 -2 -8 -8 -1 1 -8 -6 -5 6 -5 -1 -8 8 -1 2 -8 8 3 z" fill="#b98a22"/>
      <circle r="15" fill="#fff6d8"/><path d="M0 -10 V0 L8 5" stroke-width="3" fill="none"/><path d="M0 -13 v2 M13 0 h-2 M0 13 v-2 M-13 0 h2" stroke-width="2"/></g>`],
  knife: ['0 0 170 40', `
    <path d="M62 8 H140 L167 20 L140 32 H62 Z" fill="url(#b)"/><path d="M66 20 H150" stroke="#8e9aa8" stroke-width="2"/><path d="M66 12 H138" stroke="#fff" stroke-width="2.5"/>
    <path d="M54 3 h9 v34 h-9 q-4 -17 0 -34 z" fill="url(#g)"/><circle cx="58.500" cy="20" r="3" fill="#fff6d8" stroke-width="1.500"/>
    <path d="M6 9 H54 V31 H6 q-4 -5 3 -11 q-7 -6 -3 -11 z" fill="#2c2420"/><g fill="#8d8379" stroke-width="1.500"><circle cx="20" cy="20" r="3.500"/><circle cx="32" cy="20" r="3.500"/><circle cx="44" cy="20" r="3.500"/></g>`],
  roller: ['0 0 260 210', `
    <path d="M96 38 h84 l10 58 h-100 z" fill="#3a3327"/><path d="M84 30 h108 v12 h-108 z" fill="url(#g)"/><path d="M94 42 V98 M184 42 V98" stroke="url(#g)" stroke-width="9"/>
    <path d="M112 96 l-8 -30 M126 96 l2 -32 M140 96 l8 -28" stroke="#c9ced6" stroke-width="5"/><circle cx="104" cy="64" r="5" fill="#d6483f"/><circle cx="128" cy="62" r="5" fill="#d6483f"/><circle cx="149" cy="66" r="5" fill="#d6483f"/>
    <path d="M66 92 H232 L244 112 V158 H66 Z" fill="url(#g)"/><path d="M80 104 H226 M80 150 H236" stroke="#a87916" stroke-width="4"/>
    <text x="155" y="136" font-family="Arial Black,Impact,sans-serif" font-weight="900" font-size="23" text-anchor="middle" fill="#2c2107" stroke="none">ROLLER</text>
    <circle cx="204" cy="164" r="38" fill="#55595f"/><circle cx="204" cy="164" r="22" fill="#8b9097"/><circle cx="204" cy="164" r="7" fill="#33373c"/>
    <path d="M58 108 L92 118 L70 158 L40 158 Z" fill="url(#g)"/>
    <circle cx="66" cy="148" r="56" fill="url(#d)"/><circle cx="66" cy="148" r="42" fill="none" stroke="#6c7279" stroke-width="4"/><circle cx="66" cy="148" r="14" fill="url(#g)"/>
    <path d="M30 122 q14 -22 38 -24" fill="none" stroke="#f3f5f7" stroke-width="5"/>`],
};
const DEFS = `<defs>
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffeaa6"/><stop offset=".45" stop-color="#e5b94c"/><stop offset="1" stop-color="#a87916"/></linearGradient>
  <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6d2df"/><stop offset="1" stop-color="#7d8ea1"/></linearGradient>
  <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f9fc"/><stop offset=".5" stop-color="#c4ccd6"/><stop offset="1" stop-color="#8f9aa8"/></linearGradient>
  <linearGradient id="d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d5d9de"/><stop offset=".5" stop-color="#8b9097"/><stop offset="1" stop-color="#54595f"/></linearGradient></defs>`;

export const RATIO: Record<SpriteName, number> = { fist: 150 / 124, knife: 170 / 40, roller: 260 / 210 };
export const spriteUrl = (name: SpriteName) => (PICTURES[name]
  ? `${import.meta.env.BASE_URL}stand/${PICTURES[name]}`
  : `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${svg[name][0]}" width="${Number(svg[name][0].split(' ')[2]) * 2}" height="${Number(svg[name][0].split(' ')[3]) * 2}">${DEFS}<g stroke="#241a06" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${svg[name][1]}</g></svg>`)}`);

/** Ready-to-draw pictures: rasterised once, then copied many times per frame. */
const ready: Partial<Record<SpriteName, HTMLCanvasElement>> = {};
let asked = false;
export function loadSprites() {
  if (asked) return;
  asked = true;
  for (const name of ['fist', 'knife', 'roller'] as const) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 320 / RATIO[name];
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      ready[name] = c;
    };
    img.src = spriteUrl(name);
  }
}
/** Draws a sprite centred on (x, y); sizes are in the canvas's current units. */
export function sprite(g: CanvasRenderingContext2D, name: SpriteName, x: number, y: number, width: number, angle = 0, alpha = 1, flip = false) {
  const img = ready[name];
  if (!img || alpha <= 0) return;
  const h = width / RATIO[name];
  g.save();
  g.globalAlpha = Math.min(1, alpha);
  g.translate(x, y);
  g.rotate(angle);
  if (flip) g.scale(1, -1);
  g.drawImage(img, -width / 2, -h / 2, width, h);
  g.restore();
}
