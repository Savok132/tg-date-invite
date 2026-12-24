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
import type { InviteConfig, StageChoice, StageOption } from '../types/invite';
import {
  choiceText,
  chosenTicket,
  DATE_STAGE,
  guestStages,
  otherDayText,
  OWN_OPTION,
  pickedIn,
  pickOption,
  replyText,
  writeOwn,
  type Choices,
  type SavedAnswer,
} from '../lib/answer';
import { DODGE_PHRASES } from '../lib/defaults';
import { isIsoDate } from '../lib/id';
import { downloadIcsFile, getGoogleCalendarUrl } from '../lib/calendar';
import {
  buildTelegramShareUrl,
  getTgUser,
  hapticImpact,
  hapticSelection,
  hapticSuccess,
  isInsideTelegram,
  openExternalUrl,
} from '../lib/telegram';
import { answerUrl, loadAnswer, saveAnswer, submitInviteResponse } from '../lib/api';
import { FloatingHeartsBg, IntroBg } from './Backgrounds';
import { CatsIllustration } from './CatsIllustration';
import { CatSticker, PawPrint } from './CatSticker';
import { HeartBurst, type BurstEvent } from './HeartBurst';
import { MediaDisplay } from './MediaDisplay';

export type ViewerStep = 'intro' | 'card' | 'exit' | 'question' | 'other' | 'stages' | 'ticket';

export interface ViewerJumpTarget {
  step: ViewerStep;
  /** Номер серед етапів запрошення. Без нього — перший екран плану, а це може бути й вибір дати */
  stageIndex?: number;
  seq: number;
}

interface InviteViewerProps {
  invite: InviteConfig;
  /** Посилання, з яким прийшла людина: під ним памʼятаємо її відповідь. Перегляд автора нічого не памʼятає */
  inviteRef?: string | null;
  previewMode?: boolean;
  /** Автор дивиться своє запрошення на весь екран */
  ownPreview?: boolean;
  jumpTarget?: ViewerJumpTarget | null;
  onStepChange?: (step: ViewerStep) => void;
  onBackToCreator?: () => void;
}

/** Стільки після появи екрана дотик ще може бути другою половиною подвійного */
const DOUBLE_TAP_MS = 350;

/** Після стількох спроб кнопка відмови більше не тікає, а пропонує інший час */
const DODGES_BEFORE_OFFER = 3;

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
  inviteRef = null,
  previewMode = false,
  ownPreview = false,
  jumpTarget = null,
  onStepChange,
  onBackToCreator,
}: InviteViewerProps) {
  const stages = guestStages(invite);
  const [saved] = useState(() => (inviteRef ? loadAnswer(inviteRef) : null));
  const [step, setStep] = useState<ViewerStep>(() => {
    if (jumpTarget) return jumpTarget.step;
    // Хто вже сказав «так», продовжує з того самого місця, а решта бачить запрошення спочатку
    if (saved?.step === 'ticket' || saved?.step === 'other') return saved.step;
    return saved?.step === 'stages' && stages.length ? 'stages' : 'intro';
  });
  // За id, а не за номером: коли дати минули, етапу з вибором дати вже немає
  const [stageIndex, setStageIndex] = useState(() => Math.max(0, stages.findIndex(({ id }) => id === saved?.stageId)));
  const [choices, setChoices] = useState<Choices>(saved?.choices ?? {});
  const [dodgeCount, setDodgeCount] = useState(saved?.dodgeCount ?? 0);
  const [dodgePos, setDodgePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveringYes, setHoveringYes] = useState(false);
  const [burst, setBurst] = useState<BurstEvent | null>(null);
  const [calendarMenu, setCalendarMenu] = useState(Boolean(saved?.calendar));
  const [fileHint, setFileHint] = useState(false);
  const [printKey, setPrintKey] = useState(0);
  const [responseStatus, setResponseStatus] = useState<SavedAnswer['status']>(saved?.status ?? 'idle');
  const [guestNote, setGuestNote] = useState(saved?.note ?? '');
  const [otherDay, setOtherDay] = useState(saved?.otherDay ?? '');
  const sentOnceRef = useRef(false);
  const advanceTimerRef = useRef<number | undefined>(undefined);
  const lastJumpSeqRef = useRef<number>(-1);
  const shownAtRef = useRef(0);

  const burstSeq = useRef(0);
  const recipient = invite.recipientName || (previewMode || ownPreview ? '' : getTgUser()?.first_name);
  // Двокрапка, як на подарунковій бірці: імʼя вписують і як «Оля», і як «Олі»
  const forWhom = recipient && `Для: ${recipient}`;

  const currentStage = stages[Math.min(stageIndex, stages.length - 1)];
  const picked = choices[currentStage?.id] ?? [];

  const answer: SavedAnswer = {
    step,
    stageId: currentStage?.id,
    choices,
    dodgeCount,
    note: guestNote,
    otherDay,
    status: responseStatus,
  };
  useEffect(() => {
    if (inviteRef) saveAnswer(inviteRef, answer);
  }, [step, stageIndex, choices, dodgeCount, guestNote, otherDay, responseStatus]);

  const goStep = (next: ViewerStep) => {
    setStep(next);
    onStepChange?.(next);
  };

  useEffect(() => {
    if (!jumpTarget || jumpTarget.seq === lastJumpSeqRef.current) return;
    lastJumpSeqRef.current = jumpTarget.seq;
    setStep(jumpTarget.step);
    if (jumpTarget.step === 'stages') {
      const dateStages = stages.length - invite.stages.length;
      setStageIndex(jumpTarget.stageIndex === undefined ? 0 : dateStages + jumpTarget.stageIndex);
    }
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

  const noLabel = invite.questionNoLabel || 'Подумаю';
  const offersOtherDay = invite.ticket.otherDay && dodgeCount >= DODGES_BEFORE_OFFER;
  const dodging = invite.dodgingNo && !offersOtherDay;

  const triggerDodge = () => {
    if (!dodging) return;
    hapticImpact('light');
    const next = dodgeCount + 1;
    setDodgeCount(next);
    const slot = DODGE_SLOTS[(next - 1) % DODGE_SLOTS.length];
    const scale = previewMode ? 0.72 : 1;
    setDodgePos({ x: Math.round(slot.x * scale), y: slot.y });
  };

  /** Повертає true, якщо відповідь дійшла до сервера */
  const sendResponse = async (accepted: boolean, finalChoices: StageChoice[], note: string) => {
    if (previewMode || !invite.id) return false;
    setResponseStatus('sending');
    const status = await submitInviteResponse(invite.id, {
      accepted,
      choices: finalChoices,
      dodgeCount,
      note: note.trim() || undefined,
    });
    setResponseStatus(status);
    return status !== 'manual';
  };

  const goTicket = (finalChoices: Choices) => {
    goStep('ticket');
    setPrintKey((k) => k + 1);
    hapticSuccess();
    if (sentOnceRef.current) return;
    sentOnceRef.current = true;
    void sendResponse(true, pickedIn(stages, finalChoices), guestNote);
  };

  // Запізнілий другий дотик обрав би за людину відповідь уже на наступному етапі
  const isLateTap = () => Date.now() - shownAtRef.current < DOUBLE_TAP_MS;

  const nextStage = (finalChoices: Choices) => {
    window.clearTimeout(advanceTimerRef.current);
    if (stageIndex < stages.length - 1) {
      setStageIndex(stageIndex + 1);
    } else {
      triggerBurst();
      goTicket(finalChoices);
    }
  };

  const handleOption = (option: StageOption) => {
    if (isLateTap()) return;
    hapticSelection();
    const updated = { ...choices, [currentStage.id]: pickOption(currentStage, picked, option) };
    setChoices(updated);
    if (currentStage.multiple) return;
    // Один таймер на всі натискання: подвійний тап інакше перескакував би через етап
    window.clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = window.setTimeout(() => nextStage(updated), 260);
  };

  const handleRestart = () => {
    goStep('intro');
    setStageIndex(0);
    setDodgeCount(0);
    setDodgePos({ x: 0, y: 0 });
    setCalendarMenu(false);
    setFileHint(false);
    sentOnceRef.current = false;
    setResponseStatus('idle');
  };

  const plan = pickedIn(invite.stages, choices);
  const ticket = chosenTicket(invite.ticket, choices);

  // Без сервера відповідь їде лише повідомленням, яке людина надсилає сама
  const needsReply = !invite.id || responseStatus === 'manual';
  const replyLabel = invite.senderUsername ? 'Відповісти в Telegram' : 'Надіслати відповідь';

  // Звичайне посилання в тій самій вкладці: нові вікна вбудовані браузери часто не відкривають, а відповідь
  // памʼятає пристрій. Авторові, який лише дивиться, нове вікно зберігає конструктор
  const replyLink = (text: string, look: string) => (
    <a
      className={`btn btn-full ${look}`}
      href={
        invite.senderUsername
          ? `https://t.me/${invite.senderUsername}?text=${encodeURIComponent(text)}`
          : // Без ?d= і #hash: у хеші Telegram тримає підписані дані людини, їх пересилати не можна
            buildTelegramShareUrl(window.location.origin + window.location.pathname, text)
      }
      target={inviteRef ? undefined : '_blank'}
      rel="noreferrer"
      onClick={(e) => {
        if (!isInsideTelegram()) return;
        e.preventDefault();
        openExternalUrl(e.currentTarget.href);
      }}
    >
      <Send size={18} />
      {replyLabel}
    </a>
  );

  const addToAppleCalendar = () => {
    hapticSuccess();
    const url = inviteRef && answerUrl(inviteRef, answer);
    // Mini App файл не завантажить, тому відкриває те саме у звичайному браузері
    if (url && isInsideTelegram()) {
      openExternalUrl(url);
      return;
    }
    downloadIcsFile({ ...invite, ticket }, plan);
    // Інші вбудовані браузери людина залишає сама, через їхнє меню, і відповідь поїде в адресі
    if (url) window.history.replaceState(null, '', url);
    setFileHint(true);
  };

  const yesScale = Math.min(1.24, 1 + dodgeCount * 0.055);
  const noButtonLabel = offersOtherDay
    ? 'Інший день або час'
    : invite.dodgingNo && dodgeCount > 0
      ? DODGE_PHRASES[(dodgeCount - 1) % DODGE_PHRASES.length]
      : noLabel;

  const stageProgress = ((stageIndex + 1) / stages.length) * 100;

  const sentPill = !previewMode && (responseStatus === 'notified' || responseStatus === 'sent') && (
    <div className="sent-pill">
      <Check size={15} />
      {responseStatus === 'notified' ? 'Відповідь надіслано в Telegram!' : 'Відповідь збережено!'}
    </div>
  );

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
                      if (stages.length > 0) {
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
                      style={
                        dodging
                          ? {
                              transform: `translate(${dodgePos.x}px, ${dodgePos.y}px) scale(${Math.max(
                                0.8,
                                1 - dodgeCount * 0.03,
                              )})`,
                            }
                          : undefined
                      }
                      onPointerEnter={(e) => {
                        setHoveringYes(true);
                        // Дотик дає і pointerenter, і click: кнопка тікала б двічі за раз
                        if (e.pointerType === 'mouse') triggerDodge();
                      }}
                      onPointerLeave={() => setHoveringYes(false)}
                      onClick={() => {
                        if (dodging) triggerDodge();
                        else goStep(invite.ticket.otherDay ? 'other' : 'exit');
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

            {/* SCREEN 4b: "Yes, but another time" instead of a silent refusal */}
            {step === 'other' && (
              <form
                className="viewer-card"
                onSubmit={async (e) => {
                  e.preventDefault();
                  // Enter у полі — те саме, що дотик до посилання
                  if (needsReply) return e.currentTarget.querySelector('a')?.click();
                  if (!(await sendResponse(false, [], otherDay))) return;
                  setOtherDay('');
                  hapticSuccess();
                }}
              >
                <CatsIllustration size={previewMode ? 156 : 196} />
                <div>
                  <h2 className="viewer-title">Коли тобі зручніше?</h2>
                  <p className="viewer-sub" style={{ marginTop: 8 }}>
                    Напиши день або час, і домовимось
                    {needsReply && !invite.senderUsername && '. У Telegram обери наш чат'}
                  </p>
                </div>
                <label className="field guest-field">
                  <span className="field-label">Хочу, але краще…</span>
                  <input
                    className="input"
                    placeholder="у неділю після 15:00"
                    maxLength={200}
                    value={otherDay}
                    onChange={(e) => setOtherDay(e.target.value)}
                  />
                </label>
                {needsReply && otherDay.trim() ? (
                  replyLink(otherDayText(invite, otherDay), 'btn-primary')
                ) : (
                  <button
                    type="submit"
                    className="btn btn-primary btn-full"
                    disabled={!otherDay.trim() || responseStatus === 'sending'}
                  >
                    <Send size={18} />
                    {needsReply ? replyLabel : 'Надіслати'}
                  </button>
                )}
                {sentPill}
                <button type="button" className="back-link" onClick={() => goStep('question')}>
                  <ArrowLeft size={15} />
                  Назад
                </button>
              </form>
            )}

            {/* SCREEN 5+: Multi-stage date plan builder */}
            {step === 'stages' && currentStage && (
              <div className="viewer-card" key={currentStage.id}>
                <div className="plan-progress">
                  <div className="plan-step-text">
                    Етап {stageIndex + 1} з {stages.length}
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

                <div>
                  <h2 className="viewer-title">{currentStage.title || `Етап ${stageIndex + 1}`}</h2>
                  {currentStage.multiple && <p className="viewer-sub">Можна обрати кілька</p>}
                </div>

                <div className={`plan-options ${currentStage.options.length > 5 ? 'dense' : ''}`}>
                  {currentStage.options.map((opt) => {
                    const isSelected = picked.some((c) => c.optionId === opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`plan-option-btn ${isSelected ? 'selected' : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => handleOption(opt)}
                      >
                        <span className="plan-emoji">{opt.emoji || '✨'}</span>
                        <span>{opt.label || 'Варіант'}</span>
                        <span className="plan-check">{isSelected && <PawPrint size={16} />}</span>
                      </button>
                    );
                  })}
                </div>

                {(currentStage.multiple || currentStage.own) && (
                  <form
                    className="guest-field"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!isLateTap()) nextStage(choices);
                    }}
                  >
                    {currentStage.own && (
                      <input
                        className="input"
                        aria-label="Своя відповідь"
                        placeholder={currentStage.id === DATE_STAGE ? 'Інший день або час' : 'Свій варіант'}
                        maxLength={100}
                        value={picked.find((c) => c.optionId === OWN_OPTION)?.label ?? ''}
                        onChange={(e) =>
                          setChoices({ ...choices, [currentStage.id]: writeOwn(currentStage, picked, e.target.value) })
                        }
                      />
                    )}
                    <button type="submit" className="btn btn-primary btn-full" disabled={!picked.length}>
                      Далі{currentStage.multiple && picked.length > 0 && ` · обрано ${picked.length}`}
                    </button>
                  </form>
                )}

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
                        <span>{ticket.day}</span>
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

                    {plan.length > 0 && (
                      <div className="ticket-choices">
                        {plan.map((c) => (
                          <span key={`${c.stageId}-${c.optionId}`} className="ticket-choice-pill">
                            {choiceText(c)}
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
                        <span>♥&nbsp;♥&nbsp;♥</span>
                        <span>{forWhom || 'ДЛЯ ТЕБЕ'}</span>
                        <span>♥&nbsp;♥&nbsp;♥</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ticket-actions">
                  {sentPill}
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
                        aria-label="Коментар"
                        placeholder="Побажання чи коментар"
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
                            if (!(await sendResponse(true, pickedIn(stages, choices), guestNote))) return;
                            setGuestNote('');
                            hapticSuccess();
                          }}
                        >
                          Надіслати
                        </button>
                      )}
                    </div>
                  )}

                  {replyLink(
                    replyText(invite, choices, dodgeCount, guestNote),
                    needsReply ? 'btn-primary' : 'btn-secondary',
                  )}

                  {isIsoDate(ticket.date) && (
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
                      {/* autoFocus прокручує сюди того, хто прийшов по файл в інший браузер */}
                      <button type="button" autoFocus className="btn btn-secondary btn-sm" onClick={addToAppleCalendar}>
                        Apple / .ics
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openExternalUrl(getGoogleCalendarUrl({ ...invite, ticket }, plan))}
                      >
                        Google Calendar
                      </button>
                    </div>
                  )}
                  {calendarMenu && fileHint && (
                    <div className="info-banner" role="status">
                      Файл не зʼявився? Відкрий цю сторінку у звичайному браузері (меню ⋯ або ⋮ угорі) і натисни
                      «Apple / .ics» ще раз. Твій вибір там уже буде.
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
