import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { EMOJI_SECTIONS, isEmoji, matchEmoji, searchEmoji } from '../lib/emoji';

export interface PickerRequest {
  /** Назва, до якої добираємо смайлик */
  hint: string;
  onPick: (emoji: string) => void;
}

interface EmojiPickerProps extends PickerRequest {
  onClose: () => void;
}

export function EmojiPicker({ hint, onPick, onClose }: EmojiPickerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fitting = matchEmoji(hint).slice(0, 7);
  const [query, setQuery] = useState('');
  const [sectionIndex, setSectionIndex] = useState(() =>
    Math.max(0, EMOJI_SECTIONS.findIndex(({ items }) => items.includes(fitting[0]))),
  );
  const section = EMOJI_SECTIONS[sectionIndex];
  const wanted = query.trim();
  // Замість слова можна вставити смайлик зі своєї клавіатури
  const found = isEmoji(wanted) ? [{ emoji: wanted, name: wanted }] : searchEmoji(wanted);

  useEffect(() => {
    // StrictMode запускає ефект двічі, а вже відкрите вікно вдруге не відкрити
    if (!dialogRef.current!.open) dialogRef.current!.showModal();
  }, []);

  const close = () => dialogRef.current!.close();

  const grid = (items: Array<{ emoji: string; name: string }>) => (
    <div className="emoji-grid">
      {items.map(({ emoji, name }) => (
        <button
          key={emoji}
          type="button"
          aria-label={name}
          title={name}
          onClick={() => {
            onPick(emoji);
            close();
          }}
        >
          {emoji}
        </button>
      ))}
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      className="emoji-sheet"
      aria-label="Вибір смайлика"
      onClose={onClose}
      // Вміст займає все вікно, тож сам dialog ловить лише дотики повз нього
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="emoji-sheet-body">
        <div className="emoji-sheet-head">
          <b>{hint ? `Смайлик для «${hint}»` : 'Обери смайлик'}</b>
          <button type="button" className="icon-btn" aria-label="Закрити" onClick={close}>
            <X size={18} />
          </button>
        </div>

        <input
          className="input"
          type="search"
          maxLength={16}
          aria-label="Пошук смайлика"
          placeholder="Пошук: кава… або свій смайлик"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {wanted ? (
          <div className="emoji-scroll">
            {found.length > 0 ? grid(found) : <p className="panel-sub">Такого не знайшлося. Спробуй інше слово.</p>}
          </div>
        ) : (
          <>
            {fitting.length > 0 && (
              <div className="field emoji-fit">
                <span className="field-label">Підходить</span>
                {grid(fitting)}
              </div>
            )}
            <div className="emoji-tabs">
              {EMOJI_SECTIONS.map(({ title, items }, i) => (
                <button
                  key={title}
                  type="button"
                  aria-label={title}
                  title={title}
                  aria-pressed={i === sectionIndex}
                  onClick={() => setSectionIndex(i)}
                >
                  {items[0].emoji}
                </button>
              ))}
            </div>
            <span className="field-label">{section.title}</span>
            <div className="emoji-scroll" key={section.title}>
              {grid(section.items)}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
