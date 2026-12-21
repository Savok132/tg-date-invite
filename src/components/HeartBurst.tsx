import type { CSSProperties } from 'react';

export interface BurstEvent {
  id: number;
  x: number;
  y: number;
}

const SYMBOLS = ['💖', '💗', '✨', '💕', '💘', '🌸'];

export function HeartBurst({ event }: { event: BurstEvent | null }) {
  if (!event) return null;

  const particles = Array.from({ length: 18 }, (_, i) => {
    const angle = (Math.PI * 2 * i) / 18 + (i % 2 === 0 ? 0.12 : -0.12);
    const dist = 70 + ((i * 29) % 120);
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist - 40;
    const rot = (i % 2 === 0 ? 1 : -1) * (18 + ((i * 17) % 36));
    const sc = 0.8 + ((i % 4) * 0.2);
    const style = {
      left: `${event.x}px`,
      top: `${event.y}px`,
      fontSize: `${18 + (i % 3) * 6}px`,
      '--tx': `${tx}px`,
      '--ty': `${ty}px`,
      '--rot': `${rot}deg`,
      '--sc': `${sc}`,
    } as CSSProperties;
    return { i, style, sym: SYMBOLS[i % SYMBOLS.length] };
  });

  return (
    <div className="heart-burst-layer" key={event.id} aria-hidden="true">
      {particles.map((p) => (
        <span key={p.i} className="burst-item" style={p.style}>
          {p.sym}
        </span>
      ))}
    </div>
  );
}
