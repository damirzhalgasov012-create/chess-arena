/** Original drawing: a horned, stitched spirit that fades into mist below the waist. */
export function StandFigure({ gold, pose = '' }: { gold?: boolean; pose?: string }) {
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
    <svg className={`stand-figure ${pose}`} viewBox="0 0 200 240" aria-hidden="true">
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
