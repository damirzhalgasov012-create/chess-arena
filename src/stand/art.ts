// Original drawings for The World's attacks, each facing right. To use a ready-made picture or
// sound instead, put the file in public/stand/ and name it here, e.g. fist: 'fist.png'.
export type SpriteName = 'fist' | 'knife' | 'roller';
export const PICTURES: Partial<Record<SpriteName, string>> = {};
export const RECORDINGS: Partial<Record<'zw' | 'mb' | 'kn' | 'dp' | 'rr' | 'ze', string>> = {};

const finger = (y: number) => `
  <path d="M92 ${y} h34 q15 0 15 13 q0 13 -15 13 h-34 z" fill="url(#s)"/><path d="M98 ${y + 21} h27" stroke="#5d6c7d" stroke-width="3"/>
  <circle cx="106" cy="${y + 12}" r="11" fill="url(#o)" stroke-width="2.500"/>`;
const svg: Record<SpriteName, [string, string]> = {
  fist: ['0 0 150 124', `
    <path d="M2 34 L46 24 V102 L2 92 Z" fill="url(#g)"/><path d="M14 32 V94 M26 29 V97" stroke="#7a5510" stroke-width="3"/>
    <path d="M42 14 h50 q12 0 12 12 v74 q0 12 -12 12 h-50 q-8 -48 0 -98 z" fill="url(#g)"/>
    ${finger(10)}${finger(35)}${finger(60)}${finger(85)}
    <path d="M44 109 q28 -11 54 -1 q11 4 7 9 q-4 5 -16 5 h-38 z" fill="url(#s)"/>
    <g transform="translate(70 56)"><path d="M0 -25 l5 6 8 -3 2 8 8 1 -1 8 6 5 -6 5 1 8 -8 1 -2 8 -8 -3 -5 6 -5 -6 -8 3 -2 -8 -8 -1 1 -8 -6 -5 6 -5 -1 -8 8 -1 2 -8 8 3 z" fill="#b98a22"/>
      <circle r="15" fill="#fff6d8"/><path d="M0 -10 V0 L8 5" stroke-width="3" fill="none"/><path d="M0 -13 v2 M13 0 h-2 M0 13 v-2 M-13 0 h2" stroke-width="2"/></g>`],
  knife: ['0 0 170 40', `
    <path d="M64 5 H138 L167 31 L160 35 H64 Z" fill="url(#b)"/><path d="M66 28 H152 L164 32 L159 34 H66 Z" fill="#f6f9fc" stroke="none"/><path d="M68 10 H134" stroke="#aebccb" stroke-width="2"/>
    <path d="M52 4 h13 v32 h-13 z" fill="url(#m)"/><circle cx="58.500" cy="20" r="3.500" fill="#e8edf3" stroke-width="1.500"/>
    <path fill-rule="evenodd" d="M4 7 H53 V33 H4 L1 20 Z M7 20 L16 13 V27 Z M21 16 h6 v8 h-6 z M32 16 h6 v8 h-6 z M43 16 h6 v8 h-6 z" fill="#33251d" stroke-width="2"/><path d="M19 10 H50 M19 30 H50" stroke="#6d5242" stroke-width="2"/>`],
  roller: ['0 0 260 210', `
    <path d="M96 38 h84 l10 58 h-100 z" fill="#3a3327"/><path d="M80 26 h116 v16 h-116 z" fill="url(#y)"/><path d="M94 42 V98 M184 42 V98" stroke="#f2bd12" stroke-width="9"/>
    <path d="M112 96 l-8 -30 M126 96 l2 -32 M140 96 l8 -28" stroke="#c9ced6" stroke-width="5"/><circle cx="104" cy="64" r="5" fill="#d6483f"/><circle cx="128" cy="62" r="5" fill="#d6483f"/><circle cx="149" cy="66" r="5" fill="#d6483f"/>
    <path d="M66 92 H232 L244 112 V158 H66 Z" fill="url(#y)"/><path d="M80 104 H226 M80 150 H236" stroke="#a87916" stroke-width="4"/>
    <text x="187" y="125" font-family="Arial Black,Impact,sans-serif" font-weight="900" font-size="17" text-anchor="middle" fill="#2c2107" stroke="none">ROLLER</text>
    <circle cx="204" cy="164" r="38" fill="#55595f"/><circle cx="204" cy="164" r="22" fill="#8b9097"/><circle cx="204" cy="164" r="7" fill="#33373c"/>
    
    <circle cx="66" cy="148" r="56" fill="url(#d)"/><circle cx="66" cy="148" r="42" fill="none" stroke="#6c7279" stroke-width="4"/><circle cx="66" cy="148" r="14" fill="url(#g)"/>
    <path d="M30 122 q14 -22 38 -24" fill="none" stroke="#f3f5f7" stroke-width="5"/>
    <path d="M58 138 L128 100 L136 114 L74 158 Z" fill="url(#y)"/><g fill="#7a5a08" stroke="none"><circle cx="72" cy="146" r="3.500"/><circle cx="90" cy="134" r="3.500"/><circle cx="108" cy="122" r="3.500"/><circle cx="125" cy="110" r="3.500"/><circle cx="88" cy="34" r="3"/><circle cx="188" cy="34" r="3"/><circle cx="226" cy="114" r="3"/></g>`],
};
const DEFS = `<defs>
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffeaa6"/><stop offset=".45" stop-color="#e5b94c"/><stop offset="1" stop-color="#a87916"/></linearGradient>
  <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6d2df"/><stop offset="1" stop-color="#7d8ea1"/></linearGradient>
  <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#48535f"/><stop offset=".6" stop-color="#7b8895"/><stop offset="1" stop-color="#b9c4cf"/></linearGradient>
  <linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe5ec"/><stop offset="1" stop-color="#77828e"/></linearGradient>
  <linearGradient id="y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe93b"/><stop offset=".5" stop-color="#ffcf0f"/><stop offset="1" stop-color="#d99a00"/></linearGradient>
  <radialGradient id="o" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fffbe6"/><stop offset=".4" stop-color="#f3c64f"/><stop offset="1" stop-color="#8f6410"/></radialGradient>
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
