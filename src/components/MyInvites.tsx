import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Pencil, RefreshCw, Send, Trash2 } from 'lucide-react';
import type { InviteConfig, InviteResponse, SavedInviteMeta } from '../types/invite';
import { choiceText } from '../lib/answer';
import { deleteSavedInvite, fetchInviteResponses } from '../lib/api';
import { formatTicketDate } from '../lib/id';
import { buildTelegramShareUrl, copyText, openExternalUrl } from '../lib/telegram';
import { CatSticker } from './CatSticker';

interface MyInvitesProps {
  items: SavedInviteMeta[];
  onRefreshList: () => void;
  onOpenViewer: (invite: InviteConfig) => void;
  onEdit: (invite: InviteConfig) => void;
  onCreateNew: () => void;
  onToast: (msg: string, undo?: () => void) => void;
}

export function MyInvites({
  items,
  onRefreshList,
  onOpenViewer,
  onEdit,
  onCreateNew,
  onToast,
}: MyInvitesProps) {
  const [responsesById, setResponsesById] = useState<Record<string, InviteResponse[]>>({});
  const [loading, setLoading] = useState(false);

  const loadAllResponses = async () => {
    setLoading(true);
    try {
      const entries = await Promise.all(
        items.map(async (item) => [item.id, await fetchInviteResponses(item)] as const),
      );
      const map: Record<string, InviteResponse[]> = {};
      for (const [id, list] of entries) map[id] = list;
      setResponsesById(map);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (items.length) void loadAllResponses();
  }, [items.length]);

  const copy = async (url: string) =>
    onToast((await copyText(url)) ? 'Посилання скопійовано!' : 'Не вдалося скопіювати');

  return (
    <div className="my-layout">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 20,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 className="studio-title">Мої запрошення</h1>
          <p className="panel-sub" style={{ marginBottom: 0, color: 'var(--on-bg-muted, var(--ink-muted))' }}>
            Тут зберігаються запрошення, створені на цьому пристрої.
          </p>
        </div>
        {items.some((item) => !item.isStatic) && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadAllResponses} disabled={loading}>
            <RefreshCw size={15} />
            {loading ? 'Оновлюю...' : 'Оновити відповіді'}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <div style={{ display: 'grid', placeItems: 'center', marginBottom: 8 }}>
            <CatSticker id="couple-hearts" size={132} />
          </div>
          <h2 className="panel-title">Поки що немає запрошень</h2>
          <p className="panel-sub">Створи перше за кілька хвилин у конструкторі й відправ у Telegram!</p>
          <button type="button" className="btn btn-primary" onClick={onCreateNew}>
            Створити запрошення
          </button>
        </div>
      ) : (
        <div className="invite-list">
          {items.map((item) => {
            const list = responsesById[item.id] || [];
            const targetUrl = item.tgUrl || item.shareUrl;
            return (
              <article className="invite-item-card" key={item.id}>
                <div className="invite-item-head">
                  <div>
                    <div style={{ fontWeight: 900, fontSize: '1.08rem' }}>
                      {item.invite.ticket.locationEmoji} {item.title}
                      {item.recipientName ? ` · для: ${item.recipientName}` : ''}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', fontWeight: 700, marginTop: 3 }}>
                      📅{' '}
                      {[
                        formatTicketDate(item.invite.ticket.date),
                        item.invite.ticket.time,
                        item.isStatic ? 'усе в посиланні' : 'на сервері',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Видалити запрошення"
                    onClick={() => {
                      const restore = deleteSavedInvite(item);
                      onRefreshList();
                      onToast('Запрошення видалено', () => {
                        restore();
                        onRefreshList();
                      });
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => copy(targetUrl)}>
                    <Copy size={14} />
                    Копіювати посилання
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      openExternalUrl(
                        buildTelegramShareUrl(targetUrl, 'Маю для тебе особливе запрошення 💌'),
                      )
                    }
                  >
                    <Send size={14} />
                    Поділитися в Telegram
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onOpenViewer(item.invite)}
                  >
                    <ExternalLink size={14} />
                    Переглянути
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(item.invite)}>
                    <Pencil size={14} />
                    Змінити копію
                  </button>
                </div>

                {list.length > 0 ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    {list.map((r, i) => (
                      <div className="resp-card" key={r.id || i}>
                        <div style={{ fontWeight: 900, marginBottom: 4 }}>
                          {r.accepted ? '✅' : '🕒'} {r.responderName || 'Відповідь'}:{' '}
                          {r.accepted ? '«ТАК»!' : '«Хочу, але краще в інший час»'}
                          {r.dodgeCount > 0 && (
                            <span style={{ color: 'var(--accent-strong)', marginLeft: 8, fontSize: '0.8rem' }}>
                              (кнопка тікала {r.dodgeCount}×)
                            </span>
                          )}
                        </div>
                        {r.choices.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                            {r.choices.map((c) => (
                              <span key={`${c.stageId}-${c.optionId}`} className="ticket-choice-pill">
                                {choiceText(c)}
                              </span>
                            ))}
                          </div>
                        )}
                        {r.note && (
                          <div style={{ marginTop: 6, fontStyle: 'italic' }}>«{r.note}»</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                    {item.isStatic
                      ? 'Відповідь прийде тобі звичайним повідомленням у Telegram'
                      : 'Очікуємо відповідь…'}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
