const PIXEL_HEARTS = [
  { left: '8%', top: '12%', size: 28, delay: '0s', dur: '3.2s' },
  { left: '78%', top: '10%', size: 34, delay: '0.7s', dur: '3.8s' },
  { left: '22%', top: '30%', size: 20, delay: '1.3s', dur: '4.1s' },
  { left: '86%', top: '34%', size: 24, delay: '0.2s', dur: '3.5s' },
  { left: '12%', top: '62%', size: 30, delay: '1.1s', dur: '4.3s' },
  { left: '74%', top: '66%', size: 26, delay: '0.5s', dur: '3.4s' },
  { left: '28%', top: '82%', size: 22, delay: '1.8s', dur: '3.9s' },
  { left: '84%', top: '84%', size: 32, delay: '0.9s', dur: '4.2s' },
  { left: '52%', top: '18%', size: 18, delay: '1.5s', dur: '3.6s' },
  { left: '48%', top: '76%', size: 20, delay: '0.4s', dur: '4.0s' },
];

const FLOAT_HEARTS = [
  { left: '10%', size: 18, delay: '0s', dur: '9s' },
  { left: '24%', size: 14, delay: '2.2s', dur: '11s' },
  { left: '42%', size: 22, delay: '4.1s', dur: '10s' },
  { left: '62%', size: 16, delay: '1.2s', dur: '12s' },
  { left: '78%', size: 24, delay: '3.4s', dur: '9.5s' },
  { left: '90%', size: 15, delay: '5.5s', dur: '11.5s' },
];

function PixelHeartIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 9 8" fill="#ff74a9" shapeRendering="crispEdges">
      <rect x="1" y="0" width="2" height="1" />
      <rect x="6" y="0" width="2" height="1" />
      <rect x="0" y="1" width="4" height="1" />
      <rect x="5" y="1" width="4" height="1" />
      <rect x="0" y="2" width="9" height="2" />
      <rect x="1" y="4" width="7" height="1" />
      <rect x="2" y="5" width="5" height="1" />
      <rect x="3" y="6" width="3" height="1" />
      <rect x="4" y="7" width="1" height="1" />
    </svg>
  );
}

export function PixelHeartsBg() {
  return (
    <div className="pixel-bg" aria-hidden="true">
      {PIXEL_HEARTS.map((h, i) => (
        <div
          key={i}
          className="pixel-heart-item"
          style={{
            left: h.left,
            top: h.top,
            animationDelay: h.delay,
            animationDuration: h.dur,
          }}
        >
          <PixelHeartIcon size={h.size} />
        </div>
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
