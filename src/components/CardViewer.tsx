import { Fragment, useState, type CSSProperties } from 'react';
import { Lightbulb, RotateCcw } from 'lucide-react';
import type { InviteConfig } from '../types/invite';
import { splitAddress, splitTail } from '../lib/greeting';
import { hapticSuccess } from '../lib/telegram';
import { SnowBg } from './Backgrounds';
import { CardScene } from './CardScene';

/** Новорічна листівка: темне вікно, у ньому блимають очі. Увімкнеш світло — і з-під підвіконня розгорнуться слова */
export function CardViewer({ invite }: { invite: InviteConfig }) {
  const [lit, setLit] = useState(false);
  const { to, words } = splitAddress(invite.greeting ?? '', invite.recipientName);

  return (
    <div className="card-page" data-theme="card" data-lit={lit || undefined}>
      <SnowBg />
      <div className="card-column">
        <CardScene />
        <div className="card-sheet" aria-live="polite">
          <div>
            {lit && (
              <>
                <h1>
                  {to ? 'З Новим роком, ' : 'З Новим роком!'}
                  {to && <span style={{ '--n': to.length + 1 } as CSSProperties}>{to}!</span>}
                </h1>
                <p className="card-words">
                  {words.split('\n').map((line, i) => {
                    const [text, tail] = splitTail(line);
                    return (
                      <Fragment key={i}>
                        {i > 0 && '\n'}
                        {text}
                        {tail && <span>{tail}</span>}
                      </Fragment>
                    );
                  })}
                </p>
                <button type="button" className="back-link" onClick={() => setLit(false)}>
                  <RotateCcw size={15} />
                  Ще раз
                </button>
              </>
            )}
          </div>
        </div>
        {!lit && (
          <button
            type="button"
            className="card-switch"
            onClick={() => {
              hapticSuccess();
              setLit(true);
            }}
          >
            {invite.recipientName ? `Для: ${invite.recipientName}` : 'Новорічна листівка'}
            <span>
              <Lightbulb size={20} />
              Увімкни світло
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
