import { Heart } from 'lucide-react';
import { PawPrint } from './CatSticker';

/** Котячі сліди впереміш із серцями */
const INTRO_ITEMS = [
  { left: '7%', top: '9%', size: 34, turn: -24, delay: '0s' },
  { left: '24%', top: '17%', size: 28, turn: 14, delay: '0.6s' },
  { left: '70%', top: '7%', size: 22, delay: '1.2s' },
  { left: '84%', top: '15%', size: 36, turn: 28, delay: '0.3s' },
  { left: '6%', top: '36%', size: 20, delay: '1.6s' },
  { left: '88%', top: '46%', size: 26, turn: -12, delay: '0.9s' },
  { left: '3%', top: '71%', size: 28, turn: 20, delay: '1.1s' },
  { left: '87%', top: '73%', size: 22, delay: '0.4s' },
  { left: '22%', top: '86%', size: 22, delay: '1.8s' },
  { left: '66%', top: '87%', size: 34, turn: -18, delay: '0.7s' },
  { left: '88%', top: '90%', size: 26, turn: 10, delay: '1.4s' },
];

const FLOAT_HEARTS = [
  { left: '10%', size: 18, delay: '0s', dur: '9s' },
  { left: '24%', size: 14, delay: '2.2s', dur: '11s' },
  { left: '42%', size: 22, delay: '4.1s', dur: '10s' },
  { left: '62%', size: 16, delay: '1.2s', dur: '12s' },
  { left: '78%', size: 24, delay: '3.4s', dur: '9.5s' },
  { left: '90%', size: 15, delay: '5.5s', dur: '11.5s' },
];

export function IntroBg() {
  return (
    <div className="intro-bg" aria-hidden="true">
      {INTRO_ITEMS.map(({ left, top, size, turn, delay }) => (
        <div key={left + top} className="intro-bg-item" style={{ left, top, rotate: `${turn ?? 0}deg`, animationDelay: delay }}>
          {turn === undefined ? <Heart size={size} fill="currentColor" strokeWidth={0} /> : <PawPrint size={size} />}
        </div>
      ))}
    </div>
  );
}

/** Відʼємна затримка розкидає сніжинки по всьому екрану вже в першому кадрі */
export function SnowBg() {
  return (
    <div className="snow-bg" aria-hidden="true">
      {Array.from({ length: 32 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            width: 4 + (i % 5) * 2,
            animationDuration: `${9 + (i % 7) * 1.5}s`,
            animationDelay: `${i * -1.7}s`,
          }}
        />
      ))}
    </div>
  );
}

export function FloatingHeartsBg() {
  return (
    <div className="floating-hearts-bg" aria-hidden="true">
      {FLOAT_HEARTS.map((h, i) => (
        <span
          key={i}
          className="float-heart"
          style={{
            left: h.left,
            fontSize: `${h.size}px`,
            animationDelay: h.delay,
            animationDuration: h.dur,
          }}
        >
          ♥
        </span>
      ))}
    </div>
  );
}
