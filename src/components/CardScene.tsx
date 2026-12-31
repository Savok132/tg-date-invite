import type { CSSProperties } from 'react';

const PAPER = '#fffaf0';
const LIGHT = '#ffdf9c';
const BERRY = '#c8344c';
const GREENS = ['#3f8f6d', '#93c6a6', '#2a6c53'];

/** Листок вістрям угору й тінь на згині: папір складають навпіл, коли вирізають */
const LEAF = 'M0 0C9-7 9-20 0-30-9-20-9-7 0 0Z';
const LEAF_FOLD = 'M0 0C9-7 9-20 0-30Z';

const ARCH = 'M56 356V164a124 124 0 0 1 248 0v192Z';

/** Точка вінка за d кроків від підвіконня до зірки й кут, під яким там росте гілка. Це ліва половина, права — дзеркальна */
const onFrame = (d: number): [x: number, y: number, turn: number] => {
  if (d < 166) return [35, 330 - d, 0];
  const t = (d - 166) / 145;
  return [180 - 145 * Math.cos(t), 164 - 145 * Math.sin(t), (t * 180) / Math.PI];
};

const place = ([x, y, turn]: [number, number, number], extra = 0) =>
  `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(turn + extra).toFixed(1)})`;

function WreathHalf() {
  return (
    <>
      {Array.from({ length: 26 }, (_, i) => [-44, 38].map((side, k) => (
        <g key={`${i}-${k}`} transform={`${place(onFrame(i * 15), side)} scale(${0.78 + ((i * 7 + k * 3) % 5) * 0.08})`}>
          <path d={LEAF} fill={GREENS[(i + k) % 3]} />
          <path d={LEAF_FOLD} opacity="0.16" />
        </g>
      )))}
      {[52, 140, 228, 316].map((d) => (
        <g key={d} transform={place(onFrame(d))} fill={BERRY}>
          <circle cx="-5" cy="-2" r="5" />
          <circle cx="5" cy="1" r="5" />
          <circle cx="-1" cy="-10" r="5" />
        </g>
      ))}
    </>
  );
}

function Bulbs() {
  return Array.from({ length: 8 }, (_, i) => (
    <g key={i} className="card-bulb" transform={place(onFrame(20 + i * 46))} style={{ '--n': i } as CSSProperties}>
      <circle className="card-halo" cx={i % 2 ? 12 : -12} r="24" fill="url(#card-glow)" />
      <circle cx={i % 2 ? 12 : -12} r="5.4" />
    </g>
  ));
}

/** Восьмипроменева зірка, складена з паперу */
const STAR = Array.from({ length: 8 }, (_, i) => {
  const ray = i % 2 ? 17 : 30;
  return { turn: i * 45, light: `M0 0L-3.6-8.6 0-${ray}Z`, dark: `M0 0L3.6-8.6 0-${ray}Z` };
});

/** Витинанка-сніжинка на склі: справжні прорізи, крізь які видно світло */
function Snowflake({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} fill={PAPER}>
      {Array.from({ length: 6 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 60})`}>
          <path fillRule="evenodd" d="M0-4C8-13 8-26 0-40-8-26-8-13 0-4ZM0-13C3-18 3-25 0-31-3-25-3-18 0-13Z" />
          <path d="M0-4C3-8 5-15 0-24-5-15-3-8 0-4Z" transform="rotate(30)" />
          <path d="M-9-37 0-30 9-37" fill="none" stroke={PAPER} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
    </g>
  );
}

const HEAD = 'M0 36C-26 36-43 20-43-2-43-12-41-19-38-26L-39-57C-39-63-33-66-28-61L-12-38C-4-40 4-40 12-38L28-61C33-66 39-63 39-57L38-26C41-19 43-12 43-2 43 20 26 36 0 36Z';
const HEAD_FOLD = 'M0 36V-39.5C4-39.5 8-39 12-38L28-61C33-66 39-63 39-57L38-26C41-19 43-12 43-2 43 20 26 36 0 36Z';
const BODY = 'M0 0H-38C-54 0-58-16-52-32-46-48-36-58-31-72-28-82-27-90-26-100H26C27-90 28-82 31-72 36-58 46-48 52-32 58-16 54 0 38 0Z';
const BODY_FOLD = 'M0 0V-100H26C27-90 28-82 31-72 36-58 46-48 52-32 58-16 54 0 38 0Z';
/** Гілочка на грудях, як у народних витинанках */
const SPROUT = 'M0-68C4-62 4-57 0-51-4-57-4-62 0-68ZM0-47C3-55 9-59 16-59 15-51 8-46 0-47ZM0-47C-3-55-9-59-16-59-15-51-8-46 0-47ZM0-35C4-43 12-48 20-47 18-38 9-34 0-35ZM0-35C-4-43-12-48-20-47-18-38-9-34 0-35Z';

interface PaperCatProps {
  x: number;
  fur: string;
  /** Прорізи: у чорного крізь них видно світло, у рудого — темніша шерсть */
  cut: string;
  nose: string;
  line: string;
  white?: string;
}

function PaperCat({ x, fur, cut, nose, line, white }: PaperCatProps) {
  return (
    <g transform={`translate(${x} 356)`}>
      <path d={BODY} fill={fur} />
      {white && <path d="M0-100C-20-90-28-70-22-50-16-36 16-36 22-50 28-70 20-90 0-100Z" fill={white} />}
      {white && <path d="M-22 0V-8C-22-15-2-15-1-8V0ZM22 0V-8C22-15 2-15 1-8V0Z" fill={white} />}
      <path d={SPROUT} fill={white ? fur : cut} />
      <path d={BODY_FOLD} opacity="0.12" />
      <path d="M0-3V-25M-23-2C-25-14-24-22-21-29M23-2C25-14 24-22 21-29" fill="none" stroke={line} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M-43-10C-46-20-43-31-36-39M43-10C46-20 43-31 36-39" fill="none" stroke={cut} strokeWidth="3" strokeLinecap="round" />

      <g transform="translate(0 -122)">
        <path d={HEAD} fill={fur} />
        <path d="M-33-52C-35-42-34-34-31-28-26-33-21-36-17-37-22-44-27-49-33-52ZM33-52C35-42 34-34 31-28 26-33 21-36 17-37 22-44 27-49 33-52Z" fill={white ? '#f6b9a4' : cut} />
        {white && <path d="M0-16C-4-5-8 2-17 8-27 16-18 34 0 35 18 34 27 16 17 8 8 2 4-5 0-16Z" fill={white} />}
        <path d="M0-19C3-25 3-31 0-36-3-31-3-25 0-19ZM-10-19C-7-24-8-30-12-34-14-29-14-23-10-19ZM10-19C7-24 8-30 12-34 14-29 14-23 10-19Z" fill={cut} />
        <path d={HEAD_FOLD} opacity="0.12" />
        <path d="M-5 8C-2 6 2 6 5 8 4 12 2 14 0 14.5-2 14-4 12-5 8Z" fill={nose} />
        <path d="M-8 18q4 5 8 0 4 5 8 0M0 14v4" fill="none" stroke={line} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M-25 12-48 8M-25 18-46 21M25 12 48 8M25 18 46 21" stroke={line} strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </g>
  );
}

/** Очі окремо від котиків: у темному вікні видно тільки їх */
function Eyes({ x, fill }: { x: number; fill: string }) {
  return (
    <g transform={`translate(${x} 233)`}>
      <g className="card-eyes">
        {[-1, 1].map((side) => (
          <g key={side} transform={`translate(${side * 18} 0) scale(${side} 1)`}>
            <path d="M-11 1C-9-11 7-13 11-2 9 10-7 12-11 1Z" fill={fill} />
            <ellipse className="card-pupil" rx="6.6" ry="7.6" fill="#14222a" />
          </g>
        ))}
        <circle cx="-15.5" cy="-3.5" r="2.4" fill="#fff" />
        <circle cx="20.5" cy="-3.5" r="2.4" fill="#fff" />
      </g>
    </g>
  );
}

/** Хвости перетинаються і складаються в серце, коли вмикають світло */
const TAIL = 'M148 346C168 346 176 336 183 324 193 307 213 298 211 278 209 262 187 260 180 277';

/** Вікно взимку: у темряві видно лише очі, а при світлі — чорний і рудий котики */
export function CardScene() {
  return (
    <svg className="card-scene" viewBox="0 -14 360 398" aria-hidden="true">
      <defs>
        <radialGradient id="card-room" cx="180" cy="210" r="210" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff3cd" />
          <stop offset="0.5" stopColor="#ffd98c" />
          <stop offset="1" stopColor="#f2a54e" />
        </radialGradient>
        <radialGradient id="card-glow">
          <stop offset="0" stopColor="#ffe6a8" />
          <stop offset="1" stopColor="#ffd57a" stopOpacity="0" />
        </radialGradient>
        <clipPath id="card-glass">
          <path d={ARCH} />
        </clipPath>
      </defs>

      <g clipPath="url(#card-glass)">
        <path d={ARCH} fill="url(#card-room)" />
        <Snowflake x={180} y={100} size={1} />
        <Snowflake x={106} y={132} size={0.48} />
        <Snowflake x={254} y={132} size={0.48} />
        {[false, true].map((mirrored) => (
          <path
            key={String(mirrored)}
            className="card-tail"
            d={TAIL}
            pathLength="1"
            stroke={mirrored ? '#dc7a3c' : '#22323b'}
            transform={mirrored ? 'translate(360 0) scale(-1 1)' : undefined}
          />
        ))}
        <PaperCat x={112} fur="#22323b" cut={LIGHT} nose="#eb9c9c" line="#8ea3a6" />
        <PaperCat x={248} fur="#dc7a3c" cut="#b4552a" nose="#d9605a" line="#8f4527" white="#fff6e6" />
        <path className="card-dusk" d={ARCH} fill="#0a2224" />
        <Eyes x={112} fill="#ffe27a" />
        <Eyes x={248} fill="#bfe8c0" />
        {/* Рама кидає тінь на скло */}
        <path d={ARCH} fill="none" stroke="#0a2224" strokeOpacity="0.16" strokeWidth="10" transform="translate(0 5)" />
      </g>

      <path fillRule="evenodd" d={`M40 360V164a140 140 0 0 1 280 0v196Z${ARCH}`} fill={PAPER} />
      <path d="M48 356V164a132 132 0 0 1 264 0v192" fill="none" stroke="#e4d9c4" strokeWidth="2" />
      <rect x="20" y="360" width="320" height="24" rx="5" fill="#0a2224" opacity="0.28" />
      <rect x="20" y="354" width="320" height="22" rx="5" fill={PAPER} />
      <path d="M24 356C30 344 48 350 60 347 84 341 96 351 120 349 146 346 160 353 184 350 214 346 230 352 256 349 282 345 296 351 312 347 326 345 334 350 336 356Z" fill="#fff" />

      <path d="M35 330V168a145 145 0 0 1 290 0v162" fill="none" stroke="#0a2224" strokeOpacity="0.28" strokeWidth="26" />
      <WreathHalf />
      <g transform="translate(360 0) scale(-1 1)">
        <WreathHalf />
      </g>
      <Bulbs />
      <g transform="translate(360 0) scale(-1 1)">
        <Bulbs />
      </g>
      <g className="card-star" transform="translate(180 20)">
        <circle className="card-halo" r="64" fill="url(#card-glow)" />
        {STAR.map(({ turn, light, dark }) => (
          <g key={turn} transform={`rotate(${turn})`}>
            <path className="card-ray" d={light} />
            <path className="card-ray dark" d={dark} />
          </g>
        ))}
      </g>
    </svg>
  );
}
