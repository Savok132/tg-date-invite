import type { ReactNode, SVGProps } from 'react';

const COATS = {
  grey: { fur: '#b7c0cd', body: '#aeb7c4', back: '#9aa3b2', light: '#e5e9f0', edge: '#a3adbb' },
  white: { fur: '#fffafd', body: '#fffafd', back: '#eadfe9', light: '#fffafd', edge: '#e6d3e0' },
};

const PINK = '#f8b0c8';
const ROSE = '#ea7a9e';
const BUTTER = '#fbe2a4';
const HONEY = '#e9b95f';
const MINT = '#b9e5d2';
const LEAF = '#86c5a5';
const SKY = '#b7dbf5';
const BLUE = '#83b5dc';
const LILAC = '#d6c8f6';
const PLUM = '#a892dc';
const CREAM = '#fff7ea';
const TAN = '#e3bf9d';

interface CatProps {
  coat?: keyof typeof COATS;
  mood?: 'calm' | 'happy' | 'sad' | 'sleepy';
  /** Бантик на вушку */
  bow?: boolean;
}

/** Котик із головою в точці (0, 0), хвіст ліворуч */
export function Cat({ coat = 'grey', mood = 'calm', bow }: CatProps) {
  const c = COATS[coat];
  const line = { stroke: c.edge, strokeWidth: 2, strokeLinejoin: 'round' } as const;
  const thin = { stroke: '#464a62', strokeWidth: 2.4, strokeLinecap: 'round', fill: 'none' } as const;
  return (
    <>
      <path className="cat-tail" d="M-30 50c-18-4-22-24-10-32" stroke={c.back} strokeWidth="10" strokeLinecap="round" fill="none" />
      <ellipse cx="4" cy="40" rx="33" ry="26" fill={c.body} {...line} />
      {coat === 'grey' && <ellipse cx="4" cy="46" rx="19" ry="15" fill={c.light} />}
      <ellipse cx="-9" cy="62" rx="9" ry="6" fill={c.light} {...line} />
      <ellipse cx="18" cy="62" rx="9" ry="6" fill={c.light} {...line} />

      <path d="M-25-8-31-39-6-25ZM25-8 31-39 6-25Z" fill={coat === 'grey' ? c.back : c.fur} {...line} strokeWidth="4" />
      <path d="M-21-15-24-31-11-23ZM21-15 24-31 11-23Z" fill="#f9b5c8" />
      <ellipse rx="34" ry="29" fill={c.fur} {...line} />
      {coat === 'grey' && <path d="M-7-25v8M0-27v9M7-25v8" stroke="#8590a3" strokeWidth="3.2" strokeLinecap="round" />}
      {bow && (
        <g transform="translate(-13 -29) rotate(-14)" fill={ROSE}>
          <ellipse cx="-9" rx="9" ry="6" />
          <ellipse cx="9" rx="9" ry="6" />
          <circle r="4.5" fill={PINK} />
        </g>
      )}

      {mood === 'happy' && <path d="M-15 0q5-6 10 0M5 0q5-6 10 0" {...thin} strokeWidth="3" />}
      {mood === 'sleepy' && <path d="M-15-2q5 5 10 0M5-2q5 5 10 0" {...thin} strokeWidth="3" />}
      {(mood === 'calm' || mood === 'sad') && (
        <>
          <path d="M-10-1h0M10-1h0" stroke="#2f3246" strokeWidth="9" strokeLinecap="round" />
          <path d="M-8.4-2.6h0M11.6-2.6h0" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}
      {mood === 'sad' && <path d="M-16-7l9-3M16-7l-9-3" {...thin} />}
      <ellipse cx="-19" cy="8" rx="6" ry="3.5" fill="#ff9eb8" opacity="0.6" />
      <ellipse cx="19" cy="8" rx="6" ry="3.5" fill="#ff9eb8" opacity="0.6" />
      <path d="M-3 5.5h6l-3 3.5Z" fill="#ff7aa2" />
      <path d={mood === 'sad' ? 'M-6 15q6-5 12 0' : 'M-6 11q3 4 6 0 3 4 6 0'} {...thin} />
    </>
  );
}

/** Лапки поверх речі, яку тримає котик: пари x, y */
function Paws({ coat = 'grey', at }: { coat?: keyof typeof COATS; at: Array<[x: number, y: number]> }) {
  const { light, edge } = COATS[coat];
  return at.map(([x, y]) => (
    <ellipse key={x} cx={x} cy={y} rx="8" ry="6.5" fill={light} stroke={edge} strokeWidth="2" />
  ));
}

const HEART = [
  [0, 9], [-10, 3], [-10, -3.5], [-10, -7], [-7.3, -9], [-4.8, -9], [-2.7, -9], [-0.8, -7.8], [0, -5.8],
  [0.8, -7.8], [2.7, -9], [4.8, -9], [7.3, -9], [10, -7], [10, -3.5], [10, 3], [0, 9], [0, 9],
];

/** Без transform: scale розтягнув би разом із серцем і білу кайму наліпки */
export function HeartShape({ x = 0, y = 0, size = 20, fill }: { x?: number; y?: number; size?: number; fill: string }) {
  const points = HEART.map(([px, py]) => `${(x + (px * size) / 20).toFixed(1)} ${(y + (py * size) / 20).toFixed(1)}`);
  return <path d={`M${points[0]}C${points.join(' ')}Z`} fill={fill} />;
}

/** Подушечка з чотирма пальчиками */
export function PawPrint({ size = 24, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
      <path d="M12 11.2c-3.4 0-6.6 3.2-6.6 6.3 0 2 1.4 3.3 3.2 3.3 1.3 0 2.2-.6 3.4-.6s2.1.6 3.4.6c1.8 0 3.2-1.3 3.2-3.3 0-3.1-3.2-6.3-6.6-6.3Z" />
      <ellipse cx="4.4" cy="10.6" rx="2.1" ry="2.8" transform="rotate(-24 4.4 10.6)" />
      <ellipse cx="9" cy="5.8" rx="2.2" ry="3" transform="rotate(-8 9 5.8)" />
      <ellipse cx="15" cy="5.8" rx="2.2" ry="3" transform="rotate(8 15 5.8)" />
      <ellipse cx="19.6" cy="10.6" rx="2.1" ry="2.8" transform="rotate(24 19.6 10.6)" />
    </svg>
  );
}

const flower = (x: number, y: number, fill: string, heart: string) => (
  <>
    <circle cx={x} cy={y} r="8" fill={fill} />
    <circle cx={x} cy={y} r="3" fill={heart} />
  </>
);

const snowflake = (x: number, y: number) => (
  <path d={`M${x} ${y - 6}v12M${x - 5} ${y - 3}l10 6M${x + 5} ${y - 3}l-10 6`} stroke={BLUE} strokeWidth="2.4" strokeLinecap="round" />
);

const star = (x: number, y: number, r: number) => (
  <path d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y} ${x} ${y} ${x} ${y + r} ${x} ${y} ${x - r} ${y} ${x} ${y} ${x} ${y - r}Z`} fill={HONEY} />
);

/** Новорічна шапка на голові котика */
const hat = (
  <>
    <path d="M-25-20C-22-50 14-58 37-34L25-20Z" fill={ROSE} />
    <rect x="-30" y="-27" width="60" height="12" rx="6" fill="#fff" stroke="#f0d5de" strokeWidth="2" />
    <circle cx="39" cy="-32" r="8" fill="#fff" stroke="#f0d5de" strokeWidth="2" />
  </>
);

/** Ключі — id з STICKERS (lib/library.ts). Ще є intro — серце першого екрана в кольорах теми, і newyear — для листівки */
const ART: Record<string, ReactNode> = {
  intro: (
    <>
      {/* Щоб крізь просвіт між котиками не було видно тло */}
      <path d="M-7-42H7V0H-7Z" fill="#fff" />
      <g transform="translate(-22 -29) scale(.62)">
        <Cat mood="happy" />
      </g>
      <g transform="translate(22 -29) scale(-.62 .62)">
        <Cat coat="white" mood="happy" bow />
      </g>
      <HeartShape y={31} size={104} fill="var(--candy-bottom)" />
      <path d="M-37 11q2-13 15-15" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.75" />
      <PawPrint x={-17} y={14} size={34} color="#fff" />
      <g transform="translate(-22 -29) scale(.62)">
        <Paws at={[[-27, 32], [15, 30]]} />
      </g>
      <g transform="translate(22 -29) scale(-.62 .62)">
        <Paws coat="white" at={[[-27, 32], [15, 30]]} />
      </g>
    </>
  ),
  cats: (
    <>
      <g transform="translate(-23 6) rotate(5) scale(.74)">
        <Cat mood="happy" />
      </g>
      <g transform="translate(23 6) rotate(-5) scale(-.74 .74)">
        <Cat coat="white" mood="happy" bow />
      </g>
      <HeartShape y={-34} size={24} fill={ROSE} />
      <HeartShape x={-20} y={-42} size={13} fill={PINK} />
      <HeartShape x={20} y={-42} size={13} fill={PINK} />
    </>
  ),
  heart: (
    <>
      <Cat coat="white" mood="happy" bow />
      <HeartShape x={3} y={44} size={58} fill={PINK} />
      <path d="M-16 32q2-6 8-6" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <Paws coat="white" at={[[-22, 44], [28, 44]]} />
    </>
  ),
  'couple-hearts': (
    <>
      <Cat />
      <rect x="-25" y="27" width="56" height="38" rx="6" fill={CREAM} stroke={TAN} strokeWidth="2" />
      <path d="M-22 31 3 49 28 31" stroke={TAN} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <HeartShape x={3} y={48} size={17} fill={ROSE} />
      <Paws at={[[-25, 47], [31, 47]]} />
    </>
  ),
  flowers: (
    <>
      <Cat coat="white" bow />
      <g transform="translate(24 40) rotate(14)">
        <path d="M-15-8q-9-5-8-15 10 2 13 13ZM15-8q9-5 8-15-10 2-13 13Z" fill={LEAF} />
        <path d="M-15-4 0 30 15-4Z" fill={LILAC} stroke={PLUM} strokeWidth="2" strokeLinejoin="round" />
        {flower(-10, -11, PINK, ROSE)}
        {flower(10, -11, BUTTER, HONEY)}
        {flower(0, -19, SKY, '#fff')}
        {flower(0, -5, '#ffd9e4', ROSE)}
      </g>
      <Paws coat="white" at={[[9, 52], [30, 57]]} />
    </>
  ),
  dinner: (
    <>
      <Cat mood="happy" />
      <path d="M-52 54H58v12a6 6 0 0 1-6 6H-46a6 6 0 0 1-6-6Z" fill="#ffe4ec" stroke={PINK} strokeWidth="2" />
      <path d="M44 24h9v29h-9Z" fill={CREAM} stroke={TAN} strokeWidth="1.6" />
      <path d="M48.5 7c5 6 5 13 0 14-5-1-5-8 0-14Z" fill={HONEY} />
      <ellipse cx="3" cy="52" rx="30" ry="6.5" fill="#fff" stroke="#e6d3e0" strokeWidth="2" />
      <path d="M-18 50c-2-13 9-20 21-20s23 7 21 20Z" fill={BUTTER} />
      <path d="M-12 47q2-9 9-6 7 4 12-2 5-4 11 6M-8 38q8-6 15 0" stroke={HONEY} strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="4" cy="31" r="6.5" fill={ROSE} />
      <path d="M5 26q6-6 11-3-3 6-11 3Z" fill={LEAF} />
      <Paws at={[[-34, 53], [37, 55]]} />
    </>
  ),
  coffee: (
    <>
      <Cat coat="white" mood="happy" bow />
      <path d="M23 40h5a8 8 0 0 1 0 16h-6" stroke={BLUE} strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M-18 34h42v20a13 13 0 0 1-13 13H-5a13 13 0 0 1-13-13Z" fill={SKY} />
      <ellipse cx="3" cy="34" rx="21" ry="5" fill="#b98a6b" stroke="#fff" strokeWidth="2.4" />
      <HeartShape x={3} y={52} size={17} fill="#fff" />
      <Paws coat="white" at={[[-19, 51], [23, 60]]} />
      <HeartShape x={44} y={18} size={15} fill={PINK} />
      <HeartShape x={49} y={0} size={10} fill={PINK} />
    </>
  ),
  cinema: (
    <>
      <Cat />
      <path d="M-22-9h19v12a4 4 0 0 1-4 4h-11a4 4 0 0 1-4-4Z" fill="#f58faa" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M3-9h19v12a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" fill={BLUE} stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M-17-5l5 0M8-5l5 0" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
      <g fill="#fff3cf" stroke={HONEY} strokeWidth="1.6">
        <circle cx="-13" cy="35" r="7" />
        <circle cx="19" cy="35" r="7" />
        <circle cx="-4" cy="30" r="7.5" />
        <circle cx="10" cy="30" r="7.5" />
        <circle cx="3" cy="35" r="7" />
      </g>
      <path d="M-18 38h42l-5 29a3 3 0 0 1-3 3H-10a3 3 0 0 1-3-3Z" fill="#fff" stroke={PINK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M-11 39h8l1.5 30h-6ZM9 39h8l-3.5 30h-6Z" fill={ROSE} />
      <Paws at={[[-19, 52], [25, 52]]} />
    </>
  ),
  games: (
    <>
      <Cat coat="white" mood="happy" bow />
      <g stroke={PLUM} strokeWidth="2">
        <rect x="8" y="26" width="22" height="32" rx="4" fill={LILAC} transform="rotate(-8 19 42)" />
        <rect x="19" y="28" width="22" height="32" rx="4" fill="#fff" transform="rotate(14 30 44)" />
      </g>
      <HeartShape x={30} y={44} size={13} fill={ROSE} />
      <g transform="rotate(-10 -14 52)">
        <rect x="-28" y="38" width="28" height="28" rx="8" fill={MINT} stroke={LEAF} strokeWidth="2" />
        <path d="M-21 45h0M-7 45h0M-14 52h0M-21 59h0M-7 59h0" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" />
      </g>
      <Paws coat="white" at={[[-30, 50], [22, 61]]} />
    </>
  ),
  walk: (
    <>
      <path d="M47-20q-13 26-14 62" stroke={PLUM} strokeWidth="2" strokeLinecap="round" fill="none" />
      <HeartShape x={47} y={-33} size={30} fill={PINK} />
      <path d="M39-39q1-4 5-4" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <Cat mood="happy" />
      <path d="M-25 23q29 14 58 0l1 8q-30 15-60 0Z" fill={BUTTER} stroke={HONEY} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M-16 34l-3 21 11 2 3-20Z" fill={BUTTER} stroke={HONEY} strokeWidth="1.8" strokeLinejoin="round" />
      <Paws at={[[32, 42]]} />
    </>
  ),
  skates: (
    <>
      <Cat mood="happy" />
      <path d="M-23-22C-23-50 23-50 23-22Z" fill={SKY} />
      <path d="M-10-41v18M0-43v20M10-41v18" stroke={BLUE} strokeWidth="2" strokeLinecap="round" />
      <rect x="-28" y="-27" width="56" height="11" rx="5.5" fill="#fff" stroke={BLUE} strokeWidth="2" />
      <circle cy="-46" r="7" fill="#fff" stroke={BLUE} strokeWidth="2" />
      <path d="M-25 23q29 14 58 0l1 8q-30 15-60 0Z" fill={SKY} stroke={BLUE} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M14 34l3 20 11-2-3-20Z" fill={SKY} stroke={BLUE} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M-20 73h22M8 73h22" stroke={BLUE} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M-15 66v7M-4 66v7M13 66v7M24 66v7" stroke={BLUE} strokeWidth="2.4" />
      {snowflake(48, -24)}
      {snowflake(52, 12)}
      {snowflake(-48, -14)}
    </>
  ),
  home: (
    <>
      <Cat coat="white" mood="sleepy" bow />
      <path d="M-38 70C-46 40-34 20-18 20-4 30 12 30 26 20 42 20 54 40 46 70Z" fill="#fcd3bd" stroke="#eeae8d" strokeWidth="2" strokeLinejoin="round" />
      <path d="M-20 24q-4 24-2 45M4 30v39M28 24q4 24 2 45M-41 44q45 12 90 0M-40 58q44 10 88 0" stroke="#fff" strokeWidth="2.6" opacity="0.75" fill="none" />
      <HeartShape x={42} y={-18} size={14} fill={ROSE} />
      <HeartShape x={51} y={-34} size={10} fill={PINK} />
    </>
  ),
  stars: (
    <>
      <path d="M-18-41A56 56 0 1 0 56 11 46 46 0 1 1-18-41Z" fill={BUTTER} stroke={HONEY} strokeWidth="2" strokeLinejoin="round" />
      <g transform="translate(8 -12) scale(.78)">
        <Cat mood="happy" />
      </g>
      {star(54, -32, 10)}
      {star(42, -56, 7)}
      {star(-46, -49, 8)}
    </>
  ),
  xmas: (
    <>
      <Cat />
      {hat}
      <rect x="-17" y="38" width="40" height="30" rx="4" fill={MINT} stroke={LEAF} strokeWidth="2" />
      <rect x="-21" y="31" width="48" height="11" rx="4" fill={MINT} stroke={LEAF} strokeWidth="2" />
      <path d="M-.5 31h7v37h-7Z" fill={ROSE} />
      <path d="M3 31c-4-9-15-9-14-3 1 4 9 4 14 3 5 1 13 1 14-3 1-6-10-6-14 3Z" fill={ROSE} />
      <Paws at={[[-20, 52], [26, 52]]} />
    </>
  ),
  newyear: (
    <>
      {/* Шапки віддзеркалені, щоб помпони дивились назовні, а не стукались посередині */}
      <g transform="translate(-23 6) rotate(5) scale(.74)">
        <Cat mood="happy" />
        <g transform="scale(-1 1)">{hat}</g>
      </g>
      <g transform="translate(23 6) rotate(-5) scale(-.74 .74)">
        <Cat coat="white" mood="happy" />
        <g transform="scale(-1 1)">{hat}</g>
      </g>
      {/* Серце закриває вушка, які стикаються між шапками */}
      <HeartShape y={-20} size={29} fill="#fff" />
      <HeartShape y={-20} size={21} fill={ROSE} />
      {snowflake(-23, -45)}
      {snowflake(0, -51)}
      {snowflake(23, -45)}
    </>
  ),
  birthday: (
    <>
      <Cat coat="white" mood="happy" />
      <path d="M-15-24 2-60 17-24Q1-17-15-24Z" fill={LILAC} />
      <path d="M-9-37 8-32M-4-48 11-38" stroke={PLUM} strokeWidth="3" strokeLinecap="round" />
      <circle cx="2" cy="-59" r="5.5" fill={HONEY} />
      <path d="M1 26h5v12H1Z" fill={SKY} />
      <path d="M3.5 15c4 4 4 9 0 10-4-1-4-6 0-10Z" fill={HONEY} />
      <path d="M-15 50c-6-8 0-15 7-14 2-9 21-9 23 0 7-1 13 6 7 14Z" fill={PINK} />
      <path d="M-14 48h35l-5 18a3 3 0 0 1-3 2H-6a3 3 0 0 1-3-2Z" fill={BUTTER} stroke={HONEY} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M-4 50l2 17M4 50v17M11 50l-2 17" stroke={HONEY} strokeWidth="1.8" />
      <Paws coat="white" at={[[-20, 56], [26, 56]]} />
      <path d="M-46-26h0M46-20h0M-50 4h0M52 8h0" stroke={PINK} strokeWidth="7" strokeLinecap="round" />
      <path d="M38-38h0M-40-42h0" stroke={HONEY} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
};

/** Наліпка з білою каймою. Кайма — той самий малюнок, увесь білий і з товстим контуром (app.css) */
export function CatSticker({ id, size = 120 }: { id: string; size?: number | string }) {
  const art = ART[id] ?? ART.cats;
  return (
    <svg className="cat-sticker" width={size} height={size} viewBox="-68 -70 136 154" aria-hidden="true">
      <g className="sticker-edge">{art}</g>
      {art}
    </svg>
  );
}
