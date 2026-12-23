import { isEmoji } from '../lib/emoji';
import { Cat, CatSticker, HeartShape } from './CatSticker';

interface CatsProps {
  hugging?: boolean;
  sad?: boolean;
  size?: number;
}

export function CatsIllustration({ hugging = false, sad = false, size = 190 }: CatsProps) {
  const mood = hugging ? 'happy' : sad ? 'sad' : 'calm';
  const lean = (shift: number, hugDeg: number, sadDeg: number, transformOrigin: string) => ({
    transform: `translateX(${hugging ? shift : 0}px) rotate(${hugging ? hugDeg : sad ? sadDeg : 0}deg)`,
    transformOrigin,
    transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
  });

  return (
    <svg
      width={size}
      height={Math.round(size * 0.72)}
      viewBox="0 0 220 158"
      style={{
        overflow: 'visible',
        animation: hugging ? 'catHugBob 0.7s ease-in-out infinite' : undefined,
      }}
      role="img"
      aria-label="Двоє милих котиків"
    >
      <ellipse cx="110" cy="144" rx="76" ry="10" fill="var(--accent-soft)" />

      {hugging && (
        <>
          <HeartShape x={110} y={34} size={30} fill="#ea7a9e" />
          <HeartShape x={78} y={20} size={18} fill="#f8b0c8" />
          <HeartShape x={144} y={18} size={16} fill="#f8b0c8" />
        </>
      )}

      <g style={lean(14, 6, -4, '78px 128px')}>
        <g transform="translate(72 76)">
          <Cat mood={mood} />
        </g>
      </g>
      <g style={lean(-14, -6, 3, '142px 128px')}>
        <g transform="translate(148 76) scale(-1 1)">
          <Cat coat="white" mood={mood} bow />
        </g>
      </g>
    </svg>
  );
}

/** Картинка замість фото: наліпка з набору або просто великий смайлик */
export function PresetArtwork({ preset, compact }: { preset: string; compact: boolean }) {
  return (
    <div className={`media-sticker ${compact ? 'compact' : ''}`}>
      {isEmoji(preset) ? <span>{preset}</span> : <CatSticker id={preset} size="100%" />}
    </div>
  );
}
