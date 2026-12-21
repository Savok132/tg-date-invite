import type { ImagePreset } from '../types/invite';

interface CatsProps {
  hugging?: boolean;
  sad?: boolean;
  size?: number;
}

export function CatsIllustration({ hugging = false, sad = false, size = 190 }: CatsProps) {
  const leftOffset = hugging ? 14 : 0;
  const rightOffset = hugging ? -14 : 0;

  return (
    <svg
      width={size}
      height={Math.round(size * 0.72)}
      viewBox="0 0 220 158"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        overflow: 'visible',
        animation: hugging ? 'catHugBob 0.7s ease-in-out infinite' : undefined,
      }}
      aria-label="Двоє милих котиків"
    >
      {/* Soft shadow */}
      <ellipse cx="110" cy="144" rx="76" ry="10" fill="rgba(255, 77, 141, 0.14)" />

      {/* Floating hearts when hugging */}
      {hugging && (
        <g style={{ transformOrigin: '110px 30px' }}>
          <path
            d="M110 28c-6-9-18-5-16 5 1 6 16 15 16 15s15-9 16-15c2-10-10-14-16-5Z"
            fill="#ff4d8d"
          />
          <path
            d="M78 18c-3.5-5-10.5-3-9.5 3 .6 3.5 9.5 8.5 9.5 8.5s8.9-5 9.5-8.5c1-6-6-8-9.5-3Z"
            fill="#ff8ab5"
          />
          <path
            d="M144 16c-3-4.5-9-2.5-8 2.5 .5 3 8 7.5 8 7.5s7.5-4.5 8-7.5c1-5-5-7-8-2.5Z"
            fill="#ff6b9e"
          />
        </g>
      )}

      {/* Tear drop if sad */}
      {sad && (
        <path
          d="M72 95c0 4-3 7-3 7s-3-3-3-7a3 3 0 0 1 6 0Z"
          fill="#7dd3fc"
        />
      )}

      {/* Grey cat (left) */}
      <g
        style={{
          transform: `translateX(${leftOffset}px) rotate(${hugging ? 6 : sad ? -4 : 0}deg)`,
          transformOrigin: '78px 128px',
          transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Tail */}
        <path
          d="M42 126c-18-4-22-24-10-32"
          stroke="#9aa3b2"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Body */}
        <ellipse cx="76" cy="116" rx="33" ry="26" fill="#aeb7c4" />
        <ellipse cx="76" cy="122" rx="19" ry="15" fill="#e5e9f0" />
        {/* Ears */}
        <path d="M47 68 41 37l25 14Z" fill="#9aa3b2" stroke="#9aa3b2" strokeWidth="4" strokeLinejoin="round" />
        <path d="M51 61 48 45l13 8Z" fill="#f9b5c8" />
        <path d="M97 68 103 37 78 51Z" fill="#9aa3b2" stroke="#9aa3b2" strokeWidth="4" strokeLinejoin="round" />
        <path d="M93 61 96 45 83 53Z" fill="#f9b5c8" />
        {/* Head */}
        <ellipse cx="72" cy="76" rx="34" ry="29" fill="#b7c0cd" />
        {/* Stripes */}
        <path d="M66 50v9M73 48v10M80 50v9" stroke="#8590a3" strokeWidth="3.2" strokeLinecap="round" />
        {/* Eyes */}
        {hugging ? (
          <>
            <path d="M57 76q5-6 10 0" stroke="#2f3246" strokeWidth="3" strokeLinecap="round" fill="none" />
            <path d="M77 76q5-6 10 0" stroke="#2f3246" strokeWidth="3" strokeLinecap="round" fill="none" />
          </>
        ) : sad ? (
          <>
            <circle cx="62" cy="76" r="4.2" fill="#2f3246" />
            <circle cx="63.5" cy="74.6" r="1.4" fill="#fff" />
            <circle cx="82" cy="76" r="4.2" fill="#2f3246" />
            <circle cx="83.5" cy="74.6" r="1.4" fill="#fff" />
            <path d="M56 67l9 3M88 67l-9 3" stroke="#5b6375" strokeWidth="2.4" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="62" cy="75" r="4.4" fill="#2f3246" />
            <circle cx="63.4" cy="73.5" r="1.6" fill="#fff" />
            <circle cx="82" cy="75" r="4.4" fill="#2f3246" />
            <circle cx="83.4" cy="73.5" r="1.6" fill="#fff" />
          </>
        )}
        {/* Blush */}
        <ellipse cx="53" cy="83" rx="6" ry="3.5" fill="#ff9eb8" opacity={hugging ? 0.9 : 0.55} />
        <ellipse cx="91" cy="83" rx="6" ry="3.5" fill="#ff9eb8" opacity={hugging ? 0.9 : 0.55} />
        {/* Nose & mouth */}
        <path d="M69 81.5h6l-3 3.5Z" fill="#ff7aa2" />
        <path
          d={sad ? 'M66 91q6-5 12 0' : 'M66 87q3 4 6 0 3 4 6 0'}
          stroke="#464a62"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        {/* Little paws */}
        <ellipse cx="64" cy="138" rx="9" ry="6" fill="#e5e9f0" />
        <ellipse cx="91" cy="138" rx="9" ry="6" fill="#e5e9f0" />
      </g>

      {/* White cat with pink bow (right) */}
      <g
        style={{
          transform: `translateX(${rightOffset}px) rotate(${hugging ? -6 : sad ? 3 : 0}deg)`,
          transformOrigin: '142px 128px',
          transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Tail */}
        <path
          d="M178 126c18-5 22-24 10-32"
          stroke="#e8e1ea"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Body */}
        <ellipse cx="144" cy="116" rx="32" ry="26" fill="#fffafd" stroke="#ebd9e6" strokeWidth="2.5" />
        {/* Ears */}
        <path d="M123 68 117 37l25 14Z" fill="#fffafd" stroke="#ebd9e6" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M127 61 124 45l13 8Z" fill="#ffb8ce" />
        <path d="M173 68 179 37 154 51Z" fill="#fffafd" stroke="#ebd9e6" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M169 61 172 45 159 53Z" fill="#ffb8ce" />
        {/* Head */}
        <ellipse cx="148" cy="76" rx="34" ry="29" fill="#fffafd" stroke="#ebd9e6" strokeWidth="2.5" />
        {/* Pink Bow */}
        <g transform="translate(158, 46) rotate(14)">
          <ellipse cx="-10" cy="0" rx="9" ry="6" fill="#ff4d8d" />
          <ellipse cx="10" cy="0" rx="9" ry="6" fill="#ff4d8d" />
          <circle cx="0" cy="0" r="4.5" fill="#ff8ab5" />
        </g>
        {/* Eyes */}
        {hugging ? (
          <>
            <path d="M133 76q5-6 10 0" stroke="#2f3246" strokeWidth="3" strokeLinecap="round" fill="none" />
            <path d="M153 76q5-6 10 0" stroke="#2f3246" strokeWidth="3" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <circle cx="138" cy="75" r="4.4" fill="#2f3246" />
            <circle cx="139.4" cy="73.5" r="1.6" fill="#fff" />
            <circle cx="158" cy="75" r="4.4" fill="#2f3246" />
            <circle cx="159.4" cy="73.5" r="1.6" fill="#fff" />
          </>
        )}
        {/* Blush */}
        <ellipse cx="129" cy="83" rx="6" ry="3.5" fill="#ff9eb8" opacity={hugging ? 0.92 : 0.65} />
        <ellipse cx="167" cy="83" rx="6" ry="3.5" fill="#ff9eb8" opacity={hugging ? 0.92 : 0.65} />
        {/* Nose & mouth */}
        <path d="M145 81.5h6l-3 3.5Z" fill="#ff6b9e" />
        <path
          d={sad ? 'M142 90q6-4 12 0' : 'M142 87q3 4 6 0 3 4 6 0'}
          stroke="#464a62"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        {/* Little paws */}
        <ellipse cx="130" cy="138" rx="9" ry="6" fill="#fffafd" stroke="#ebd9e6" strokeWidth="2" />
        <ellipse cx="156" cy="138" rx="9" ry="6" fill="#fffafd" stroke="#ebd9e6" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function PresetArtwork({ preset }: { preset: ImagePreset }) {
  if (preset === 'cats') {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          background: 'linear-gradient(155deg, #fff0f6 0%, #ffd6e6 100%)',
        }}
      >
        <CatsIllustration size={146} hugging />
      </div>
    );
  }
  if (preset === 'couple-hearts') {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          background: 'linear-gradient(150deg, #ff7eb3 0%, #ff4d8d 100%)',
          color: '#fff',
        }}
      >
        <span style={{ fontSize: 58, filter: 'drop-shadow(0 8px 14px rgba(0,0,0,0.18))' }}>💌</span>
        <span style={{ fontFamily: 'var(--font-script)', fontSize: 22, fontWeight: 700 }}>
          для тебе
        </span>
      </div>
    );
  }
  if (preset === 'cinema') {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(150deg, #2b235a 0%, #7d4bc9 100%)',
          color: '#fff',
        }}
      >
        <span style={{ fontSize: 56 }}>🎬</span>
        <span style={{ fontFamily: 'var(--font-script)', fontSize: 22, fontWeight: 700 }}>
          кіновечір
        </span>
      </div>
    );
  }
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(150deg, #ffe3cf 0%, #ffab8c 100%)',
        color: '#5a2d1c',
      }}
    >
      <span style={{ fontSize: 56 }}>☕</span>
      <span style={{ fontFamily: 'var(--font-script)', fontSize: 22, fontWeight: 700 }}>
        кава вдвох
      </span>
    </div>
  );
}
