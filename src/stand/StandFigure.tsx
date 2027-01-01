import type { StandId } from './game.ts';

export function StandFigure({ id = 'd4c', gold }: { id?: StandId; gold?: boolean }) {
  return id === 'tw' ? <WorldFigure /> : <D4CFigure gold={gold} />;
}

/** Original drawing: a horned, stitched spirit that fades into mist below the waist. */
function D4CFigure({ gold }: { gold?: boolean }) {
  const id = gold ? 'g' : 'v';
  const [light, mid, dark, line] = gold ? ['#FFF8DF', '#FFE7A0', '#F5C542', '#7a5510'] : ['#F4EDFF', '#DDD7F5', '#A78BFA', '#33205F'];
  const arm = (
    <g>
      <path d="M62 104 C40 102 27 88 24 66 L36 60 C41 76 50 84 68 86 Z" fill={`url(#sf-${id})`} />
      <path d="M22 70 L17 50 M27 64 L25 42 M34 62 L36 41 M39 66 L46 48" strokeWidth="6" />
      <path d="M30 84 l9 -5 M37 93 l8 -7" strokeWidth="2" />
    </g>
  );
  return (
    <svg className="stand-figure" viewBox="0 0 200 240" aria-hidden="true">
      <defs>
        <linearGradient id={`sf-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} /><stop offset=".6" stopColor={mid} /><stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={`sm-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={mid} /><stop offset="1" stopColor={dark} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g stroke={line} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <g className="sf-mist" stroke="none" fill={`url(#sm-${id})`}>
          <path d="M66 150 C52 182 84 196 62 236 C88 222 84 196 92 176 Z" />
          <path d="M84 152 C76 190 116 204 98 240 C128 218 112 194 118 152 Z" />
          <path d="M134 150 C148 182 116 196 138 236 C112 222 116 196 108 176 Z" />
        </g>
        <g className="sf-arm">{arm}</g>
        <g className="sf-arm right"><g transform="translate(200 0) scale(-1 1)">{arm}</g></g>
        <path d="M58 88 C76 78 124 78 142 88 C146 112 134 130 130 158 C112 170 88 170 70 158 C66 130 54 112 58 88 Z" fill={`url(#sf-${id})`} />
        <path d="M58 88 C50 78 62 70 74 80 M142 88 C150 78 138 70 126 80" fill={mid} />
        <path d="M100 96 L104 107 L116 107 L106 114 L110 126 L100 118 L90 126 L94 114 L84 107 L96 107 Z" fill={gold ? '#A87916' : '#344E91'} />
        <path d="M72 138 H128 M74 148 H126" stroke={gold ? '#A87916' : '#C74755'} strokeWidth="5" />
        <path d="M78 52 C68 34 70 14 60 4 C84 10 92 28 92 44 Z M122 52 C132 34 130 14 140 4 C116 10 108 28 108 44 Z" fill={dark} />
        <path d="M76 48 C80 34 120 34 124 48 C126 66 114 82 100 86 C86 82 74 66 76 48 Z" fill={`url(#sf-${id})`} />
        <path d="M100 38 V54 M92 74 H108 M95 71 V77 M100 71 V77 M105 71 V77 M94 44 H106 M94 50 H106" strokeWidth="2" />
        <path className="sf-eyes" d="M82 56 L96 61 L84 65 Z M118 56 L104 61 L116 65 Z" fill={gold ? '#fff' : '#ff5a6e'} strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/** Original drawing: a golden, crested giant with clocks on its fists and green hearts. */
function WorldFigure() {
  const heart = (x: number, y: number, k: number) => <path d="M0 8 C-14 -2 -9 -13 0 -6 C9 -13 14 -2 0 8 Z" transform={`translate(${x} ${y}) scale(${k})`} fill="url(#tw-h)" strokeWidth={2 / k} />;
  const arm = (
    <g>
      <path d="M58 92 C38 88 22 96 17 116 C13 134 19 150 28 160 L47 150 C40 138 42 126 50 120 L66 116 Z" fill="url(#tw-s)" />
      <path d="M62 84 C44 78 28 86 24 102 C34 112 52 114 66 108 Z" fill="url(#tw-g)" /><path d="M32 96 C42 90 52 90 62 94" strokeWidth="2" fill="none" />
      <path d="M24 146 L48 138 L55 158 L31 168 Z" fill="url(#tw-g)" />
      <path d="M31 164 L56 155 C64 162 66 176 58 184 C50 192 38 190 33 182 Z" fill="url(#tw-b)" />
      <path d="M39 187 l-3 -9 M47 188 l-4 -10 M55 185 l-4 -10" strokeWidth="2" />
      <circle cx="46" cy="169" r="7" fill="#fff6d8" strokeWidth="2" /><path d="M46 165 V169 L49 171" strokeWidth="1.500" fill="none" />
    </g>
  );
  return (
    <svg className="stand-figure" viewBox="0 0 200 240" aria-hidden="true">
      <defs>
        <linearGradient id="tw-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFF0B8" /><stop offset=".45" stopColor="#E5B94C" /><stop offset="1" stopColor="#9C6E14" /></linearGradient>
        <linearGradient id="tw-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FBE7A9" /><stop offset=".6" stopColor="#DDB45A" /><stop offset="1" stopColor="#A67A2C" /></linearGradient>
        <linearGradient id="tw-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C6D2DF" /><stop offset="1" stopColor="#6F8196" /></linearGradient>
        <linearGradient id="tw-h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8BE0A4" /><stop offset="1" stopColor="#2C8A55" /></linearGradient>
        <linearGradient id="tw-m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E5B94C" /><stop offset="1" stopColor="#E5B94C" stopOpacity="0" /></linearGradient>
      </defs>
      <g stroke="#2F2108" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <g className="sf-mist" stroke="none" fill="url(#tw-m)"><path d="M72 184 C58 206 82 216 66 238 C92 230 92 210 96 196 Z" /><path d="M128 184 C142 206 118 216 134 238 C108 230 108 210 104 196 Z" /></g>
        {/* tanks on its back */}
        <path d="M50 44 h20 q5 0 5 6 v44 h-30 v-44 q0 -6 5 -6 z M130 44 h20 q5 0 5 6 v44 h-30 v-44 q0 -6 5 -6 z" fill="url(#tw-b)" /><path d="M45 58 H75 M125 58 H155" stroke="#E5B94C" strokeWidth="5" />
        <g className="sf-arm">{arm}</g>
        <g className="sf-arm right"><g transform="translate(200 0) scale(-1 1)">{arm}</g></g>
        <path d="M58 90 C74 78 126 78 142 90 C146 118 134 136 132 158 C130 180 118 192 100 198 C82 192 70 180 68 158 C66 136 54 118 58 90 Z" fill="url(#tw-s)" />
        <path d="M100 104 V152 M68 106 C74 124 92 126 100 118 C108 126 126 124 132 106 M82 134 C90 138 110 138 118 134 M84 146 C92 150 108 150 116 146" strokeWidth="2" fill="none" />
        <path d="M58 90 C72 92 86 100 100 112 C114 100 128 92 142 90 L138 82 C124 78 112 86 100 94 C88 86 76 78 62 82 Z" fill="url(#tw-g)" />
        <path d="M70 158 H130 L124 176 L100 198 L76 176 Z" fill="url(#tw-g)" />{heart(100, 174, 1.15)}
        {/* helmet and face */}
        <path d="M80 60 C80 80 90 91 100 93 C110 91 120 80 120 60 Z" fill="url(#tw-s)" />
        <path d="M91 80 Q100 77 109 80 M94 85 H106 M100 66 L97 74 H103" strokeWidth="2" fill="none" />
        <path className="sf-eyes" d="M83 61 L97 65 L95 70 L85 67 Z M117 61 L103 65 L105 70 L115 67 Z" fill="#ff6a4d" strokeWidth="1.500" />
        <path d="M74 66 C66 30 78 10 100 6 C122 10 134 30 126 66 L117 80 L118 60 L104 62 L100 72 L96 62 L82 60 L83 80 Z" fill="url(#tw-g)" />
        <path d="M100 6 V60 M88 12 C82 26 82 42 88 58 M112 12 C118 26 118 42 112 58" strokeWidth="2" fill="none" /><path d="M94 8 C96 -4 104 -4 106 8 L104 40 H96 Z" fill="url(#tw-g)" />
        <path d="M73 52 l-10 -8 v18 l11 6 z M127 52 l10 -8 v18 l-11 6 z" fill="url(#tw-b)" />{heart(100, 50, .8)}
      </g>
    </svg>
  );
}
