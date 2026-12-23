import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  Heart,
  MapPin,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import type { InviteConfig, StageChoice } from '../types/invite';
import { DODGE_PHRASES } from '../lib/defaults';
import { formatTicketDate } from '../lib/id';
import { downloadIcsFile, getGoogleCalendarUrl } from '../lib/calendar';
import {
  buildTelegramShareUrl,
  getTgUser,
  hapticImpact,
  hapticSelection,
  hapticSuccess,
  openExternalUrl,
} from '../lib/telegram';
import { submitInviteResponse } from '../lib/api';
import { FloatingHeartsBg, IntroBg } from './Backgrounds';
import { CatsIllustration } from './CatsIllustration';
import { CatSticker, PawPrint } from './CatSticker';
import { HeartBurst, type BurstEvent } from './HeartBurst';
import { MediaDisplay } from './MediaDisplay';

export type ViewerStep = 'intro' | 'card' | 'exit' | 'question' | 'stages' | 'ticket';

export interface ViewerJumpTarget {
  step: ViewerStep;
  stageIndex?: number;
  seq: number;
}

interface InviteViewerProps {
  invite: InviteConfig;
  previewMode?: boolean;
  /** Автор дивиться своє запрошення на весь екран */
  ownPreview?: boolean;
  jumpTarget?: ViewerJumpTarget | null;
  onStepChange?: (step: ViewerStep) => void;
  onBackToCreator?: () => void;
}

/** Стільки після появи екрана дотик ще може бути другою половиною подвійного */
const DOUBLE_TAP_MS = 350;

const BARCODE_WIDTHS = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2, 2, 4, 1, 3, 1, 2, 1, 3, 2];

const DODGE_SLOTS: Array<{ x: number; y: number }> = [
  { x: 78, y: 0 },
  { x: -78, y: 4 },
  { x: 76, y: 18 },
  { x: -76, y: 18 },
  { x: 0, y: 20 },
  { x: 56, y: -4 },
  { x: -56, y: -4 },
];

export function InviteViewer({
  invite,
  previewMode = false,
  ownPreview = false,
  jumpTarget = null,
  onStepChange,
  onBackToCreator,
}: InviteViewerProps) {
  const [step, setStep] = useState<ViewerStep>(jumpTarget?.step || 'intro');
  const [stageIndex, setStageIndex] = useState(jumpTarget?.stageIndex ?? 0);
  const [choices, setChoices] = useState<Record<string, StageChoice>>({});
  const [dodgeCount, setDodgeCount] = useState(0);
  const [dodgePos, setDodgePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveringYes, setHoveringYes] = useState(false);
  const [burst, setBurst] = useState<BurstEvent | null>(null);
  const [calendarMenu, setCalendarMenu] = useState(false);
  const [printKey, setPrintKey] = useState(0);
  const [responseStatus, setResponseStatus] = useState<'idle' | 'sending' | 'sent' | 'notified' | 'manual'>('idle');
  const [guestNote, setGuestNote] = useState('');
  const sentOnceRef = useRef(false);
  const advanceTimerRef = useRef<number | undefined>(undefined);
  const lastJumpSeqRef = useRef<number>(-1);
  const shownAtRef = useRef(0);

  const burstSeq = useRef(0);
  const recipient = invite.recipientName || (previewMode || ownPreview ? '' : getTgUser()?.first_name);
  // Двокрапка, як на подарунковій бірці: імʼя вписують і як «Оля», і як «Олі»
  const forWhom = recipient && `Для: ${recipient}`;

  const goStep = (next: ViewerStep) => {
    setStep(next);
    onStepChange?.(next);
  };

  useEffect(() => {
    if (!jumpTarget || jumpTarget.seq === lastJumpSeqRef.current) return;
    lastJumpSeqRef.current = jumpTarget.seq;
    setStep(jumpTarget.step);
    if (typeof jumpTarget.stageIndex === 'number') setStageIndex(jumpTarget.stageIndex);
    if (jumpTarget.step === 'ticket') setPrintKey((k) => k + 1);
  }, [jumpTarget]);

  useLayoutEffect(() => {
    shownAtRef.current = Date.now();
  }, [step, stageIndex]);

  const triggerBurst = (x?: number, y?: number) => {
    burstSeq.current += 1;
    setBurst({
      id: burstSeq.current,
      x: x ?? window.innerWidth / 2,
      y: y ?? window.innerHeight / 2,
    });
  };

  const triggerDodge = () => {
    if (!invite.dodgingNo) return;
    hapticImpact('light');
    const next = dodgeCount + 1;
    setDodgeCount(next);
    const slot = DODGE_SLOTS[(next - 1) % DODGE_SLOTS.length];
    const scale = previewMode ? 0.72 : 1;
    setDodgePos({ x: Math.round(slot.x * scale), y: slot.y });
  };

  const inStageOrder = (map: Record<string, StageChoice>) =>
    invite.stages.map((s) => map[s.id]).filter(Boolean);

  /** Повертає true, якщо відповідь дійшла до сервера */
  const sendResponse = async (finalChoices: StageChoice[]) => {
    if (previewMode || !invite.id) return false;
    setResponseStatus('sending');
    const status = await submitInviteResponse(invite.id, {
      accepted: true,
      choices: finalChoices,
      dodgeCount,
      note: guestNote.trim() || undefined,
    });
    setResponseStatus(status);
    return status !== 'manual';
  };

  const goTicket = (finalChoicesMap: Record<string, StageChoice>) => {
    goStep('ticket');
    setPrintKey((k) => k + 1);
    hapticSuccess();
    if (sentOnceRef.current) return;
    sentOnceRef.current = true;
    void sendResponse(inStageOrder(finalChoicesMap));
  };

  const handleStageSelect = (stageId: string, stageTitle: string, optionId: string, emoji: string, label: string) => {
    // Запізнілий другий дотик вибрав би за людину відповідь уже на наступному етапі
    if (Date.now() - shownAtRef.current < DOUBLE_TAP_MS) return;
    hapticSelection();
    const updated = {
      ...choices,
      [stageId]: { stageId, stageTitle, optionId, emoji, label },
    };
    setChoices(updated);

    // Один таймер на всі натискання: подвійний тап інакше перескакував би через етап
    window.clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = window.setTimeout(() => {
      if (stageIndex < invite.stages.length - 1) {
        setStageIndex(stageIndex + 1);
      } else {
        triggerBurst();
        goTicket(updated);
      }
    }, 260);
  };

  const handleRestart = () => {
    goStep('intro');
    setStageIndex(0);
    setDodgeCount(0);
    setDodgePos({ x: 0, y: 0 });
    setCalendarMenu(false);
    sentOnceRef.current = false;
    setResponseStatus('idle');
  };

  const orderedChoices = inStageOrder(choices);
  const noLabel = invite.questionNoLabel || 'Подумаю';
  const { ticket } = invite;
  const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(ticket.date);

  // Без сервера відповідь їде лише повідомленням, яке людина надсилає сама
  const needsReply = !invite.id || responseStatus === 'manual';
  const replyLabel = invite.senderUsername ? 'Відповісти в Telegram' : 'Надіслати відповідь';

  const handleReply = () => {
    const when = [formatTicketDate(ticket.date), ticket.time].filter(Boolean).join(', ');
    const text = [
      `Я кажу ТАК на «${ticket.title || 'Побачення'}» (${when})! 💖`,
      orderedChoices.length > 0 &&
        `Мій вибір: ${orderedChoices.map((c) => `${c.emoji} ${c.label}`).join(', ')}`,
      dodgeCount > 0 && `Кнопка «${noLabel}» тікала ${dodgeCount}×`,
      guestNote.trim() && `Коментар: ${guestNote.trim()}`,
    ]
      .filter(Boolean)
      .join('\n');
    openExternalUrl(
      invite.senderUsername
        ? `https://t.me/${invite.senderUsername}?text=${encodeURIComponent(text)}`
        : // Без ?d= і #hash: у хеші Telegram тримає підписані дані людини, їх пересилати не можна
          buildTelegramShareUrl(window.location.origin + window.location.pathname, text),
    );
  };

  const yesScale = Math.min(1.24, 1 + dodgeCount * 0.055);
  const noButtonLabel =
    invite.dodgingNo && dodgeCount > 0
      ? DODGE_PHRASES[(dodgeCount - 1) % DODGE_PHRASES.length]
      : noLabel;

  const currentStage = invite.stages[Math.min(stageIndex, Math.max(0, invite.stages.length - 1))];
  const stageProgress = invite.stages.length
    ? ((stageIndex + 1) / invite.stages.length) * 100
    : 100;

  return (
    <div
      className={previewMode ? 'viewer-inner preview-mode' : 'viewer-fullscreen'}
      data-theme={invite.theme}
    >
      <HeartBurst event={burst} />

      {/* SCREEN 1: cats holding the heart to tap */}
      {step === 'intro' && (
        <div className="intro-screen">
          <IntroBg />
          <div className="intro-content">
            <span className="intro-badge">{forWhom || 'Особливе запрошення'}</span>
            <button
              type="button"
              className="intro-heart-btn"
              aria-label="Відкрити запрошення"
              onClick={(e: MouseEvent<HTMLButtonElement>) => {
                hapticImpact('medium');
                triggerBurst(e.clientX, e.clientY);
                window.setTimeout(() => goStep('card'), 220);
              }}
            >
              <CatSticker id="intro" size={previewMode ? 226 : 262} />
            </button>
            <p className="intro-hint">{invite.introHint}</p>
          </div>
        </div>
      )}

      {/* SCREENS 2..FINAL */}
      {step !== 'intro' && (
        <div
          className={`viewer-inner ${previewMode ? 'preview-stage-pad' : ''}`}
          style={{ position: 'relative' }}
        >
          <FloatingHeartsBg />

          {ownPreview && (
            <div style={{ position: 'relative', zIndex: 5, padding: '12px 16px 0' }}>
              <button type="button" className="back-link" onClick={onBackToCreator}>
                <ArrowLeft size={16} />
                Назад до конструктора
              </button>
            </div>
          )}

          <div className="viewer-stage">
            {/* SCREEN 2: Personalized media card */}
            {step === 'card' && (
              <div className="viewer-card">
                <MediaDisplay media={invite.media} compact={previewMode} />
                <div>
                  <h2 className="viewer-title">{invite.cardPrompt}</h2>
                  {invite.senderName && (
                    <p className="viewer-sub" style={{ marginTop: 6 }}>
                      Від: {invite.senderName} 💌
                    </p>
                  )}
                </div>
                <div className="viewer-btn-row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={(e) => {
                      hapticImpact('medium');
                      triggerBurst(e.clientX, e.clientY);
                      goStep('question');
                    }}
                  >
                    <Sparkles size={17} />
                    {invite.cardYesLabel || 'Так'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      hapticImpact('light');
                      goStep('exit');
                    }}
                  >
                    {invite.cardNoLabel || 'Не знаю'}
                  </button>
                </div>
                <button type="button" className="back-link" onClick={() => goStep('intro')}>
                  <ArrowLeft size={15} />
                  Назад
                </button>
              </div>
            )}

            {/* SCREEN 3: Playful "Are you sure you want to leave?" */}
            {step === 'exit' && (
              <div className="viewer-card">
                <CatsIllustration sad size={previewMode ? 156 : 196} />
                <div>
                  <h2 className="viewer-title">{invite.exitTitle}</h2>
                  <p className="viewer-sub" style={{ marginTop: 8 }}>{invite.exitSubtitle}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  onClick={() => {
                    hapticImpact('medium');
                    goStep('question');
                  }}
                >
                  {invite.exitStayLabel || 'Ні, залишаюся'}
                </button>
                <button type="button" className="back-link" onClick={() => goStep('card')}>
                  <ArrowLeft size={15} />
                  Назад
                </button>
              </div>
            )}

            {/* SCREEN 4: Main question with dodging "No / Подумаю" button */}
            {step === 'question' && (
              <div className="viewer-card dodge-arena">
                <CatsIllustration hugging={hoveringYes || dodgeCount >= 2} size={previewMode ? 160 : 204} />
                <h2 className="viewer-title">{invite.questionText}</h2>

                <div className="dodge-zone">
                  <button
                    type="button"
                    className="btn btn-primary dodge-yes-btn"
                    style={{ transform: `scale(${yesScale})`, minWidth: 168 }}
                    onMouseEnter={() => setHoveringYes(true)}
                    onMouseLeave={() => setHoveringYes(false)}
                    onClick={(e) => {
                      hapticSuccess();
                      triggerBurst(e.clientX, e.clientY);
                      if (invite.stages.length > 0) {
                        setStageIndex(0);
                        goStep('stages');
                      } else {
                        goTicket(choices);
                      }
                    }}
                  >
                    <Heart size={17} fill="currentColor" />
                    {invite.questionYesLabel || 'Звісно'}
                  </button>

                  <div className="dodge-lane">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm dodge-no-btn"
                      style={{
                        transform: `translate(${dodgePos.x}px, ${dodgePos.y}px) scale(${Math.max(
                          0.8,
                          1 - dodgeCount * 0.03,
                        )})`,
                      }}
                      onPointerEnter={(e) => {
                        setHoveringYes(true);
                        // Дотик дає і pointerenter, і click: кнопка тікала б двічі за раз
                        if (e.pointerType === 'mouse') triggerDodge();
                      }}
                      onPointerLeave={() => setHoveringYes(false)}
                      onClick={(e) => {
                        if (invite.dodgingNo) {
                          e.preventDefault();
                          triggerDodge();
                        } else {
                          goStep('exit');
                        }
                      }}
                    >
                      {noButtonLabel}
                    </button>
                  </div>
                </div>

                <div className="dodge-caption">
                  {dodgeCount > 0 ? `Спроб натиснути «${noLabel}»: ${dodgeCount} 😉` : ''}
                </div>

                <button type="button" className="back-link" onClick={() => goStep('card')}>
                  <ArrowLeft size={15} />
                  Назад
                </button>
              </div>
            )}

            {/* SCREEN 5+: Multi-stage date plan builder */}
            {step === 'stages' && currentStage && (
              <div className="viewer-card" key={currentStage.id}>
                <div className="plan-progress">
                  <div className="plan-step-text">
                    Етап {stageIndex + 1} з {invite.stages.length}
                  </div>
                  <div className="progress-track" style={{ margin: '2px 0 4px' }}>
                    <div className="progress-dashed">
                      <div className="progress-fill" style={{ width: `${stageProgress}%` }} />
                      <div className="progress-paw" style={{ left: `${stageProgress}%` }}>
                        <PawPrint size={15} />
                      </div>
                    </div>
                  </div>
                </div>

                <h2 className="viewer-title">{currentStage.title || `Етап ${stageIndex + 1}`}</h2>

                <div className={`plan-options ${currentStage.options.length > 5 ? 'dense' : ''}`}>
                  {currentStage.options.map((opt) => {
                    // Так само порожню назву показує вже надіслане посилання
                    const label = opt.label || 'Варіант';
                    const isSelected = choices[currentStage.id]?.optionId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`plan-option-btn ${isSelected ? 'selected' : ''}`}
                        onClick={() =>
                          handleStageSelect(currentStage.id, currentStage.title, opt.id, opt.emoji, label)
                        }
                      >
                        <span className="plan-emoji">{opt.emoji || '✨'}</span>
                        <span>{label}</span>
                        <span className="plan-check">{isSelected && <PawPrint size={16} />}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="back-link"
                  onClick={() => {
                    window.clearTimeout(advanceTimerRef.current);
                    if (stageIndex > 0) setStageIndex(stageIndex - 1);
                    else goStep('question');
                  }}
                >
                  <ArrowLeft size={15} />
                  Назад
                </button>
              </div>
            )}

            {/* SCREEN FINAL: Animated ticket printer */}
            {step === 'ticket' && (
              <div className="printer-wrap">
                <div className="printer-head">
                  {[0, 1].map((i) => (
                    <svg key={i} className="printer-ear" width="36" height="30" viewBox="0 0 36 30" aria-hidden="true">
                      <path d="M3 30 2 7Q2 0 8 3L36 21v9Z" fill="#fff" />
                      <path d="M2.5 19 2 7Q2 0 8 3L33 19" fill="none" stroke="var(--accent-glow)" strokeWidth="1.5" />
                      <path d="M9 19 8.5 11 21 19Z" fill="var(--candy-bottom)" />
                    </svg>
                  ))}
                  <div className="printer-top-row">
                    <span>Принтер квитків</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="printer-led" />
                      Готово
                    </span>
                  </div>
                  <div className="printer-slot" />
                </div>

                <div className="ticket-viewport">
                  <div className="ticket-paper" key={printKey}>
                    <div className="ticket-sticker">
                      <CatSticker id={invite.media.preset || 'cats'} size={72} />
                    </div>
                    <div className="ticket-script">{ticket.header || 'твій квиток на'}</div>
                    <div className="ticket-title">{ticket.title || 'Побачення'}</div>

                    <div className="ticket-meta">
                      <div className="ticket-meta-row">
                        <span>📅</span>
                        <span>{formatTicketDate(ticket.date)}</span>
                      </div>
                      {ticket.time && (
                        <div className="ticket-meta-row">
                          <Clock size={16} />
                          <span>{ticket.time}</span>
                        </div>
                      )}
                      <div className="ticket-meta-row">
                        <span>{ticket.locationEmoji || '📍'}</span>
                        <span>{ticket.location || 'Секретне місце'}</span>
                      </div>
                    </div>

                    {orderedChoices.length > 0 && (
                      <div className="ticket-choices">
                        {orderedChoices.map((c) => (
                          <span key={c.stageId} className="ticket-choice-pill">
                            {c.emoji} {c.label}
                          </span>
                        ))}
                      </div>
                    )}

                    {ticket.note && <div className="ticket-note">{ticket.note}</div>}

                    <div className="ticket-tear" />

                    <div className="ticket-barcode-box">
                      <svg width="180" height="32" viewBox="0 0 180 32" fill="var(--on-accent)" aria-hidden="true">
                        {(() => {
                          let x = 6;
                          return BARCODE_WIDTHS.map((w, i) => {
                            const rect = (
                              <rect
                                key={i}
                                x={x}
                                y="2"
                                width={w * 2}
                                height="28"
                                opacity={i % 2 === 0 ? 0.92 : 0.72}
                              />
                            );
                            x += w * 2 + 2;
                            return rect;
                          });
                        })()}
                      </svg>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 900 }}>
                        <span>♥ ♥ ♥</span>
                        <span>{forWhom || 'ДЛЯ ТЕБЕ'}</span>
                        <span>♥ ♥ ♥</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ticket-actions">
                  {!previewMode && responseStatus === 'notified' && (
                    <div className="sent-pill">
                      <Check size={15} />
                      Відповідь надіслано в Telegram!
                    </div>
                  )}
                  {!previewMode && responseStatus === 'sent' && (
                    <div className="sent-pill">
                      <Check size={15} />
                      Вибір збережено!
                    </div>
                  )}
                  {!previewMode && needsReply && (
                    <div className="info-banner" style={{ textAlign: 'center', padding: '8px 12px' }}>
                      Щоб вибір дійшов до мене, натисни <b>«{replyLabel}»</b>
                      {invite.senderUsername ? '' : ' і обери наш чат'} 💌
                    </div>
                  )}

                  {!previewMode && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input"
                        style={{ padding: '9px 12px', fontSize: '0.84rem' }}
                        placeholder="Побажання чи коментар (необовʼязково)"
                        maxLength={400}
                        value={guestNote}
                        onChange={(e) => setGuestNote(e.target.value)}
                      />
                      {!needsReply && guestNote.trim() && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={responseStatus === 'sending'}
                          onClick={async () => {
                            if (!(await sendResponse(orderedChoices))) return;
                            setGuestNote('');
                            hapticSuccess();
                          }}
                        >
                          Надіслати
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className={`btn btn-full ${needsReply ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={handleReply}
                  >
                    <Send size={18} />
                    {replyLabel}
                  </button>

                  {hasDate && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-full"
                      onClick={() => setCalendarMenu((v) => !v)}
                    >
                      <CalendarPlus size={18} />
                      Додати в календар
                    </button>
                  )}

                  {calendarMenu && (
                    <div className="viewer-btn-row" style={{ animation: 'popIn 0.2s ease' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          downloadIcsFile(invite, orderedChoices);
                          hapticSuccess();
                        }}
                      >
                        Apple / .ics
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openExternalUrl(getGoogleCalendarUrl(invite, orderedChoices))}
                      >
                        Google Calendar
                      </button>
                    </div>
                  )}

                  <div className="viewer-btn-row">
                    {ticket.locationUrl && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openExternalUrl(ticket.locationUrl!)}
                      >
                        <MapPin size={15} />
                        Карта
                        <ExternalLink size={13} />
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={handleRestart}>
                      <RotateCcw size={15} />
                      Ще раз
                    </button>
                  </div>

                  {/* Лише тут: на попередніх екранах випадковий дотик губив би запрошення */}
                  {onBackToCreator && !ownPreview && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToCreator}>
                      Створити своє запрошення
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
