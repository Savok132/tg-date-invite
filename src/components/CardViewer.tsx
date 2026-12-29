import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { InviteConfig } from '../types/invite';
import { hapticSuccess } from '../lib/telegram';
import { SnowBg } from './Backgrounds';
import { CatSticker } from './CatSticker';
import { HeartBurst, type BurstEvent } from './HeartBurst';

/** Новорічна листівка: котик тримає подарунок, а в подарунку — слова того, хто її надіслав */
export function CardViewer({ invite }: { invite: InviteConfig }) {
  const [opened, setOpened] = useState(false);
  const [burst, setBurst] = useState<BurstEvent | null>(null);

  return (
    <div className="viewer-fullscreen" data-theme={invite.theme}>
      <SnowBg />
      <HeartBurst event={burst} />
      {opened ? (
        <div className="viewer-stage">
          <div className="viewer-card">
            <CatSticker id="newyear" size={200} />
            <h1 className="card-title">З Новим роком!</h1>
            <p className="card-words">{invite.greeting}</p>
            <button type="button" className="back-link" onClick={() => setOpened(false)}>
              <RotateCcw size={15} />
              Ще раз
            </button>
          </div>
        </div>
      ) : (
        <div className="intro-screen">
          <div className="intro-content">
            <span className="intro-badge">
              {invite.recipientName ? `Для: ${invite.recipientName}` : 'Новорічна листівка'}
            </span>
            <button
              type="button"
              className="intro-heart-btn"
              aria-label="Відкрити листівку"
              onClick={(e) => {
                hapticSuccess();
                setBurst({ id: Date.now(), x: e.clientX, y: e.clientY });
                window.setTimeout(() => setOpened(true), 220);
              }}
            >
              <CatSticker id="xmas" size={262} />
            </button>
            <p className="intro-hint">Натисни на подарунок</p>
          </div>
        </div>
      )}
    </div>
  );
}
