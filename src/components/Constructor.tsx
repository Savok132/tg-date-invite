import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Mic,
  Send,
  Smile,
  Sparkles,
  Square,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  AudioTheme,
  InviteConfig,
  InviteStage,
  MediaType,
  SavedInviteMeta,
  ServerConfig,
  StageOption,
} from '../types/invite';
import { fitsLink } from '../lib/codec';
import { futureDateIso, MAX_EXTRA_DATES } from '../lib/defaults';
import { followText, isEmoji, suggestEmoji } from '../lib/emoji';
import { formatDuration, isIsoDate, mapSearchUrl } from '../lib/id';
import {
  applyTemplate,
  findSet,
  MAX_OPTIONS,
  newOption,
  newStage,
  QUESTIONS,
  STAGE_SETS,
  START_OPTIONS,
  STICKERS,
  TEMPLATES,
  THEMES,
} from '../lib/library';
import { compressImageFile, pickSupportedMimeType } from '../lib/media';
import { freshDraft, publishInvite, uploadMediaFile } from '../lib/api';
import { buildTelegramShareUrl, copyText, getTgUser, openExternalUrl, sendDataToBot } from '../lib/telegram';
import { CatSticker, PawPrint } from './CatSticker';
import { EmojiPicker, type PickerRequest } from './EmojiPicker';
import { AudioSkinPreview } from './MediaDisplay';
import { InviteViewer, type ViewerJumpTarget, type ViewerStep } from './InviteViewer';

interface ConstructorProps {
  invite: InviteConfig;
  onChange: Dispatch<SetStateAction<InviteConfig>>;
  serverConfig: ServerConfig;
  onPublished: () => void;
  onOpenViewer: (invite: InviteConfig) => void;
  onToast: (msg: string, undo?: () => void) => void;
}

/** Стільки приймає worker/index.ts */
const MAX_UPLOAD_MB = 18;
const MAX_CIRCLE_SEC = 60;

const STUDIO_STEPS = [
  { id: 0, label: 'Тексти', emoji: '💌' },
  { id: 1, label: 'Медіа', emoji: '🎙️' },
  { id: 2, label: 'План', emoji: '🍕' },
  { id: 3, label: 'Квиток', emoji: '🎟️' },
] as const;

const AUDIO_SKINS: Array<{ id: AudioTheme; label: string }> = [
  { id: 'vinyl', label: 'Вініл' },
  { id: 'cd', label: 'CD-диск' },
  { id: 'cassette', label: 'Касета' },
];

const MEDIA_TABS: Array<{ id: MediaType; label: string; icon: ReactNode }> = [
  { id: 'image', label: 'Картинка', icon: <ImageIcon size={16} /> },
  { id: 'voice', label: 'Голосове', icon: <Mic size={16} /> },
  { id: 'circle', label: 'Кружок', icon: <Video size={16} /> },
];

const PREVIEW_JUMPS: Array<{ id: ViewerStep; label: string }> = [
  { id: 'intro', label: 'Серце' },
  { id: 'card', label: 'Картка' },
  { id: 'exit', label: 'Вихід' },
  { id: 'question', label: 'Питання' },
  { id: 'other', label: 'Інший час' },
  { id: 'stages', label: 'План' },
  { id: 'ticket', label: 'Квиток' },
];

const insertAt = <T,>(list: T[], idx: number, item: T) => [...list.slice(0, idx), item, ...list.slice(idx)];

export function Constructor({
  invite,
  onChange,
  serverConfig,
  onPublished,
  onOpenViewer,
  onToast,
}: ConstructorProps) {
  const [studioStep, setStudioStep] = useState(0);
  const [activePreviewStep, setActivePreviewStep] = useState<ViewerStep>('intro');
  const [jumpTarget, setJumpTarget] = useState<ViewerJumpTarget>({ step: 'intro', seq: 0 });
  const jumpSeqRef = useRef(0);
  const [uploading, setUploading] = useState(false);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  /** Етап, у якому зараз міняють порядок варіантів */
  const [sortingId, setSortingId] = useState('');
  /** Щойно доданий порожній рядок одразу отримує курсор */
  const [freshId, setFreshId] = useState('');
  /** Посилання, за яким картинки не виявилося */
  const [badPhoto, setBadPhoto] = useState('');
  // Файли й автоматичні відповіді можливі лише з сервером (worker/)
  const canUpload = serverConfig.persistent;

  const jumpPreview = (step: ViewerStep, stageIndex?: number) => {
    jumpSeqRef.current += 1;
    setActivePreviewStep(step);
    setJumpTarget({ step, stageIndex, seq: jumpSeqRef.current });
  };
  const [publishing, setPublishing] = useState(false);
  const [publishedMeta, setPublishedMeta] = useState<SavedInviteMeta | null>(null);
  const [creatorChatId, setCreatorChatId] = useState<string>(() => {
    const tgUser = getTgUser();
    return tgUser?.id ? String(tgUser.id) : localStorage.getItem('tg_creator_chat_id') || '';
  });

  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | undefined>(undefined);

  const prevStudioStepRef = useRef(studioStep);
  useEffect(() => {
    if (prevStudioStepRef.current === studioStep) return;
    prevStudioStepRef.current = studioStep;
    if (studioStep === 0) jumpPreview('question');
    if (studioStep === 1) jumpPreview('card');
    if (studioStep === 2) jumpPreview('stages', 0);
    if (studioStep === 3) jumpPreview('ticket');
  }, [studioStep]);

  useEffect(() => {
    return () => {
      window.clearInterval(recTimerRef.current);
      const recorder = recorderRef.current;
      if (!recorder) return;
      recorder.onstop = null;
      recorder.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Через функцію: завантаження триває секунди, і правки, зроблені за цей час, не мають зникнути
  const update = (patch: Partial<InviteConfig>) => onChange((cur) => ({ ...cur, ...patch }));
  const updateMedia = (patch: Partial<InviteConfig['media']>) =>
    onChange((cur) => ({ ...cur, media: { ...cur.media, ...patch } }));
  const updateTicket = (patch: Partial<InviteConfig['ticket']>) =>
    onChange((cur) => ({ ...cur, ticket: { ...cur.ticket, ...patch } }));

  /** Завантажує фото, голосове чи кружок на сервер і ставить на екран запрошення */
  const addMedia = async (type: MediaType, source: Blob, durationSec?: number) => {
    setUploading(true);
    try {
      const blob = type === 'image' ? await compressImageFile(source) : source;
      if (blob.size > MAX_UPLOAD_MB * 1024 * 1024) {
        onToast(`Файл завеликий (максимум ${MAX_UPLOAD_MB} МБ)`);
        return;
      }
      updateMedia({ type, url: await uploadMediaFile(blob), durationSec });
      jumpPreview('card');
      onToast('Додано! Перевір у превʼю');
    } catch {
      onToast('Не вдалося завантажити файл');
    } finally {
      setUploading(false);
    }
  };

  const handleFile = (type: MediaType) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void addMedia(type, file);
  };

  const startRecording = async (type: 'voice' | 'circle') => {
    try {
      const isCircle = type === 'circle';
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: isCircle && { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
      });
      const mimeType = pickSupportedMimeType(
        isCircle
          ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
          : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'],
      );
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      const started = Date.now();
      const elapsedSec = () => Math.floor((Date.now() - started) / 1000);
      recorder.ondataavailable = (ev) => chunks.push(ev.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(recTimerRef.current);
        setRecording(false);
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (blob.size) void addMedia(type, blob, elapsedSec() || 1);
      };
      recorder.start();
      recorderRef.current = recorder;
      recTimerRef.current = window.setInterval(() => {
        setRecSec(elapsedSec());
        if (isCircle && elapsedSec() >= MAX_CIRCLE_SEC && recorder.state === 'recording') recorder.stop();
      }, 250);
      setRecSec(0);
      setRecording(true);
    } catch {
      onToast('Немає доступу до камери або мікрофона');
    }
  };

  const stopRecording = () => recorderRef.current?.stop();

  /** Шаблон або чистий аркуш: міняє все одразу, тому «Повернути» теж вертає все */
  const replaceInvite = (next: InviteConfig, msg: string) => {
    onChange(next);
    onToast(msg, () => onChange(invite));
  };

  // Stage builder helpers
  const addStage = (stage: InviteStage) => {
    if (!stage.title) setFreshId(stage.id);
    update({ stages: [...invite.stages, stage] });
    jumpPreview('stages', invite.stages.length);
  };

  const removeStage = (idx: number) => {
    const next = invite.stages.filter((_, i) => i !== idx);
    update({ stages: next });
    if (next.length > 0) jumpPreview('stages', Math.min(idx, next.length - 1));
    else jumpPreview('question');
    onToast('Етап видалено', () => {
      onChange((cur) => ({ ...cur, stages: insertAt(cur.stages, idx, invite.stages[idx]) }));
      jumpPreview('stages', idx);
    });
  };

  const updateStage = (idx: number, patch: Partial<InviteStage>) =>
    update({ stages: invite.stages.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });

  const updateOption = (stageIdx: number, optIdx: number, patch: Partial<StageOption>) =>
    updateStage(stageIdx, {
      options: invite.stages[stageIdx].options.map((o, i) => (i === optIdx ? { ...o, ...patch } : o)),
    });

  const addOption = (stageIdx: number, label: string) => {
    const option = newOption(label);
    if (!label) setFreshId(option.id);
    updateStage(stageIdx, { options: [...invite.stages[stageIdx].options, option] });
  };

  const removeOption = (stageIdx: number, optIdx: number) => {
    const { id, options } = invite.stages[stageIdx];
    updateStage(stageIdx, { options: options.filter((_, i) => i !== optIdx) });
    onToast('Варіант видалено', () =>
      onChange((cur) => ({
        ...cur,
        stages: cur.stages.map((s) =>
          s.id === id && s.options.length < MAX_OPTIONS
            ? { ...s, options: insertAt(s.options, optIdx, options[optIdx]) }
            : s,
        ),
      })),
    );
  };

  const moveOption = (stageIdx: number, optIdx: number, dir: -1 | 1) => {
    const options = [...invite.stages[stageIdx].options];
    const [option] = options.splice(optIdx, 1);
    options.splice(optIdx + dir, 0, option);
    updateStage(stageIdx, { options });
  };

  const extraDates = invite.ticket.extraDates ?? [];

  /** Превʼю одразу показує вибір дати, а без нього — знову квиток */
  const setExtraDates = (dates: string[]) => {
    updateTicket({ extraDates: dates });
    jumpPreview(dates.length ? 'stages' : 'ticket');
  };

  /** Нова дата на вибір — наступний день після найпізнішої */
  const addDate = () => {
    const last = [invite.ticket.date, ...extraDates].filter(isIsoDate).sort().at(-1) ?? futureDateIso(2);
    setExtraDates([...extraDates, new Date(Date.parse(last) + 86_400_000).toISOString().slice(0, 10)]);
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      if (creatorChatId.trim()) {
        localStorage.setItem('tg_creator_chat_id', creatorChatId.trim());
      }
      const meta = await publishInvite(invite, serverConfig, creatorChatId);
      setPublishedMeta(meta);
      onPublished();

      // Якщо конструктор відкрито кнопкою клавіатури бота, посилання одразу йде в чат
      onToast(
        sendDataToBot({ url: meta.shareUrl })
          ? 'Посилання відправлено в чат із ботом! 💌'
          : 'Запрошення створено! 🎉',
      );
    } catch (err) {
      onToast(
        err instanceof Error
          ? `Помилка: ${err.message}`
          : 'Не вдалося зберегти запрошення',
      );
    } finally {
      setPublishing(false);
    }
  };

  const copyLink = async (url: string) =>
    onToast((await copyText(url)) ? 'Посилання скопійовано!' : 'Не вдалося скопіювати');

  /** Посилання лягає на квиток, а карта одразу відкривається: чи те місце знайшлося */
  const findOnMap = () => {
    const locationUrl = mapSearchUrl(invite.ticket.location);
    updateTicket({ locationUrl });
    openExternalUrl(locationUrl);
    onToast('На квитку зʼявилася кнопка «Карта»');
  };

  const progressPct = ((studioStep + 1) / STUDIO_STEPS.length) * 100;

  const ownEmoji = isEmoji(invite.media.preset ?? '') ? invite.media.preset : '';
  const photoUrl = invite.media.url ?? '';
  /** Посилання, яке надсилають: у Telegram, якщо там є свій Mini App */
  const readyUrl = publishedMeta ? publishedMeta.tgUrl || publishedMeta.shareUrl : '';

  const chip = (label: string, onClick: () => void) => (
    <button key={label} type="button" className="preset-chip" onClick={onClick}>
      <span>{suggestEmoji(label)}</span>
      <span>{label}</span>
    </button>
  );

  /** Дозвіл для людини, яка відповідає */
  const toggleChip = (label: string, on: boolean, onToggle: (on: boolean) => void) => (
    <button type="button" className="preset-chip" aria-pressed={on} onClick={() => onToggle(!on)}>
      {on ? <Check size={15} /> : <X size={15} opacity={0.45} />}
      <span>{label}</span>
    </button>
  );

  const toggleRow = (title: string, hint: string, on: boolean, onToggle: (on: boolean) => void) => (
    <div className="toggle-row">
      <div>
        <strong>{title}</strong>
        <small>{hint}</small>
      </div>
      <button
        type="button"
        className={`switch ${on ? 'on' : ''}`}
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={() => onToggle(!on)}
      >
        <span className="switch-knob" />
      </button>
    </div>
  );

  const emojiButton = (emoji: string, label: string, onPick: (emoji: string) => void) => (
    <button
      type="button"
      className="input emoji-btn"
      aria-label={`Змінити смайлик: ${label}`}
      onClick={() => setPicker({ hint: label, onPick })}
    >
      {emoji}
    </button>
  );

  /** Поле з кнопкою, що дописує смайлик у кінець тексту */
  const textField = (
    label: string,
    value: string,
    onText: (text: string) => void,
    { multiline, ...props }: { multiline?: boolean; placeholder?: string; autoFocus?: boolean } = {},
  ) => {
    // Класи в app.css названі так само, як теги
    const Field = multiline ? 'textarea' : 'input';
    return (
      <div className="text-field">
        <label className="field">
          <span className="field-label">{label}</span>
          <Field
            className={Field}
            value={value}
            onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onText(e.target.value)}
            {...props}
          />
        </label>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Додати смайлик: ${label}`}
          onClick={() =>
            setPicker({ hint: value, onPick: (emoji) => onText(`${value.trimEnd()} ${emoji}`.trimStart()) })
          }
        >
          <Smile size={18} />
        </button>
      </div>
    );
  };

  return (
    <div className="studio-layout">
      {/* LEFT: BUILDER CONTROLS */}
      <section>
        <div className="studio-heading">
          <div className="studio-kicker">запрошення на побачення</div>
          <h1 className="studio-title">Створи своє Telegram-запрошення</h1>

          <div className="progress-track">
            <div className="progress-dashed">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              <div className="progress-paw" style={{ left: `${progressPct}%` }}>
                <PawPrint size={15} />
              </div>
            </div>
          </div>

          <div className="step-tabs">
            {STUDIO_STEPS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`step-tab ${studioStep === s.id ? 'active' : ''}`}
                onClick={() => setStudioStep(s.id)}
              >
                <span style={{ fontSize: '1.1rem' }}>{s.emoji}</span>
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* STEP 0: TEXTS & THEME */}
        {studioStep === 0 && (
          <div className="panel-card" key="step-0">
            <h2 className="panel-title">Основні тексти й стиль</h2>
            <p className="panel-sub">Обери готовий шаблон або впиши власні слова: результат одразу видно в превʼю.</p>

            <div className="preset-strip">
              {TEMPLATES.map((t) =>
                chip(t.label, () => replaceInvite(applyTemplate(invite, t), `Застосовано шаблон «${t.label}»`)),
              )}
              <button
                type="button"
                className="preset-chip"
                onClick={() => replaceInvite(freshDraft(), 'Чернетку очищено')}
              >
                <span>🔄</span>
                <span>Почати спочатку</span>
              </button>
            </div>

            <div className="form-grid">
              <div className="form-row-2">
                <label className="field">
                  <span className="field-label">Кого запрошуєш</span>
                  <input
                    className="input"
                    placeholder="Наприклад: Оля"
                    value={invite.recipientName}
                    onChange={(e) => update({ recipientName: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Від кого</span>
                  <input
                    className="input"
                    placeholder="Твоє імʼя"
                    value={invite.senderName}
                    onChange={(e) => update({ senderName: e.target.value })}
                  />
                </label>
              </div>

              <div className="field">
                {textField('Головне питання', invite.questionText, (questionText) => update({ questionText }))}
                <div className="preset-strip one-line">
                  {QUESTIONS.map((questionText) => (
                    <button
                      key={questionText}
                      type="button"
                      className="preset-chip"
                      aria-pressed={questionText === invite.questionText}
                      onClick={() => {
                        update({ questionText });
                        jumpPreview('question');
                      }}
                    >
                      {questionText}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="field-label">Кольорова тема</span>
                <div className="theme-grid">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-theme={t.id}
                      className={`theme-swatch ${invite.theme === t.id ? 'active' : ''}`}
                      aria-pressed={invite.theme === t.id}
                      onClick={() => update({ theme: t.id })}
                    >
                      <span className="swatch-dot" />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <details className="more">
                <summary className="toggle-row">
                  <span>
                    <strong>Більше налаштувань</strong>
                    <small>Написи на екранах і кнопках</small>
                  </span>
                  <ChevronDown size={20} />
                </summary>
                <div className="form-grid">
                  <label className="field">
                    <span className="field-label">Підказка під серцем на першому екрані</span>
                    <input
                      className="input"
                      value={invite.introHint}
                      onChange={(e) => update({ introHint: e.target.value })}
                    />
                  </label>

                  {textField('Текст на картці з фото / голосовим', invite.cardPrompt, (cardPrompt) => update({ cardPrompt }))}

                  <div className="form-row-2">
                    {textField('Кнопка згоди', invite.questionYesLabel, (questionYesLabel) => update({ questionYesLabel }))}
                    {textField('Кнопка відмови', invite.questionNoLabel, (questionNoLabel) => update({ questionNoLabel }))}
                  </div>

                  {toggleRow(
                    'Кнопка відмови, яку не можна натиснути',
                    'Тікає від курсора й пальця, а котики обіймаються сильніше',
                    invite.dodgingNo,
                    (dodgingNo) => update({ dodgingNo }),
                  )}
                </div>
              </details>
            </div>
          </div>
        )}

        {/* STEP 1: MEDIA CUSTOMIZATION */}
        {studioStep === 1 && (
          <div className="panel-card" key="step-1">
            <h2 className="panel-title">Налаштуй екран запрошення</h2>
            <p className="panel-sub">
              {canUpload
                ? 'Обери наліпку або додай своє фото, голосове чи відеокружок.'
                : 'Обери наліпку з котиками, своє фото за посиланням або програвач із мелодією.'}
            </p>

            <div className="segmented">
              {MEDIA_TABS.filter((tab) => canUpload || tab.id !== 'circle').map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  disabled={recording}
                  className={`seg-btn ${invite.media.type === tab.id ? 'active' : ''}`}
                  onClick={() => {
                    updateMedia({ type: tab.id, url: invite.media.type === tab.id ? invite.media.url : undefined });
                    jumpPreview('card');
                  }}
                >
                  {tab.icon}
                  <span>{tab.id === 'voice' && !canUpload ? 'Мелодія' : tab.label}</span>
                </button>
              ))}
            </div>

            {invite.media.type === 'image' && (
              <div className="form-grid">
                <div className="preset-img-grid">
                  {STICKERS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`preset-img-btn ${
                        !invite.media.url && invite.media.preset === p.id ? 'active' : ''
                      }`}
                      onClick={() => updateMedia({ url: undefined, preset: p.id })}
                    >
                      <CatSticker id={p.id} size={76} />
                      <span>{p.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`preset-img-btn ${ownEmoji && !invite.media.url ? 'active' : ''}`}
                    onClick={() =>
                      setPicker({ hint: '', onPick: (preset) => updateMedia({ url: undefined, preset }) })
                    }
                  >
                    <span className="preset-emoji">{ownEmoji || '😊'}</span>
                    <span>Смайлик</span>
                  </button>
                </div>

                {!canUpload && (
                  <div className="field">
                    <label className="field">
                      <span className="field-label">Або посилання на своє фото</span>
                      <input
                        className="input"
                        inputMode="url"
                        placeholder="https://…/photo.jpg"
                        value={photoUrl}
                        onChange={(e) => updateMedia({ url: e.target.value.trim() || undefined })}
                      />
                    </label>
                    {photoUrl && <img src={photoUrl} alt="" hidden onError={() => setBadPhoto(photoUrl)} />}
                    {photoUrl && (badPhoto === photoUrl || !fitsLink(photoUrl)) && (
                      <div className="info-banner" role="alert">
                        {fitsLink(photoUrl)
                          ? 'За цим посиланням немає картинки. Потрібна адреса самого фото, а не сторінки з ним: вона часто закінчується на .jpg або .png.'
                          : 'Посилання має починатися з https:// і бути коротшим за 300 знаків.'}
                      </div>
                    )}
                  </div>
                )}

                {canUpload && (
                  <div className="upload-zone">
                    <Upload size={22} color="var(--accent)" />
                    <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>
                      Або завантаж своє спільне фото
                    </div>
                    <div className="upload-actions">
                      <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={handleFile('image')}
                        />
                        {uploading ? 'Обробка...' : 'Обрати фото'}
                      </label>
                      {invite.media.url && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => updateMedia({ url: undefined })}
                        >
                          Прибрати фото
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {invite.media.type === 'voice' && (
              <div className="form-grid">
                <div className="skin-grid">
                  {AUDIO_SKINS.map((skin) => {
                    const active = invite.media.audioTheme === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        className={`skin-card ${active ? 'active' : ''}`}
                        onClick={() => updateMedia({ audioTheme: skin.id })}
                      >
                        {active && (
                          <span className="skin-check">
                            <Check size={13} strokeWidth={3} />
                          </span>
                        )}
                        <AudioSkinPreview theme={skin.id} title={invite.media.audioTitle} />
                        <span className="skin-label">{skin.label}</span>
                      </button>
                    );
                  })}
                </div>

                {invite.media.audioTheme === 'cassette' && (
                  <label className="field">
                    <span className="field-label">Підпис на касеті</span>
                    <input
                      className="input"
                      maxLength={24}
                      value={invite.media.audioTitle || ''}
                      placeholder="Для тебе"
                      onChange={(e) => updateMedia({ audioTitle: e.target.value })}
                    />
                  </label>
                )}

                {canUpload && (
                  <div className="upload-zone">
                    {recording ? (
                      <>
                        <span className="rec-badge">
                          <span className="rec-dot" />
                          Запис… {formatDuration(recSec)}
                        </span>
                        <button type="button" className="btn btn-primary btn-sm" onClick={stopRecording}>
                          <Square size={14} fill="currentColor" />
                          Зупинити й зберегти
                        </button>
                      </>
                    ) : (
                      <>
                        <Mic size={22} color="var(--accent)" />
                        <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>
                          {invite.media.url
                            ? 'Голосове додано! Можеш перезаписати або замінити'
                            : 'Запиши голосове прямо тут або завантаж аудіо'}
                        </div>
                        <div className="upload-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => startRecording('voice')}
                          >
                            <Mic size={15} />
                            Записати
                          </button>
                          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                            <input
                              type="file"
                              accept="audio/*"
                              hidden
                              onChange={handleFile('voice')}
                            />
                            <Upload size={15} />
                            {uploading ? 'Завантаження...' : 'Файл'}
                          </label>
                          {invite.media.url && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => updateMedia({ url: undefined })}
                            >
                              Очистити
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {!canUpload && invite.media.type === 'voice' && (
              <div className="info-banner" style={{ marginTop: 14 }}>
                Сайт працює без сервера, тому своє голосове додати не можна: на картці заграє мелодія.
              </div>
            )}

            {invite.media.type === 'circle' && (
              <div className="upload-zone">
                {recording ? (
                  <>
                    <video
                      ref={(el) => {
                        const stream = recorderRef.current?.stream;
                        if (el && stream && el.srcObject !== stream) el.srcObject = stream;
                      }}
                      autoPlay
                      muted
                      playsInline
                      className="video-rec-preview"
                    />
                    <span className="rec-badge">
                      <span className="rec-dot" />
                      Кружок… {formatDuration(recSec)} / {formatDuration(MAX_CIRCLE_SEC)}
                    </span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={stopRecording}>
                      <Square size={14} fill="currentColor" />
                      Зупинити й зберегти
                    </button>
                  </>
                ) : (
                  <>
                    <Video size={24} color="var(--accent)" />
                    <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>
                      {invite.media.url
                        ? 'Відеокружок додано! Перевір у превʼю'
                        : 'Запиши відеокружок із камери або завантаж MP4 / WebM'}
                    </div>
                    <div className="upload-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => startRecording('circle')}
                      >
                        <Video size={15} />
                        Записати кружок
                      </button>
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                        <input
                          type="file"
                          accept="video/*"
                          hidden
                          onChange={handleFile('circle')}
                        />
                        <Upload size={15} />
                        {uploading ? 'Завантаження...' : 'Завантажити відео'}
                      </label>
                      {invite.media.url && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => updateMedia({ url: undefined })}
                        >
                          Очистити
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 2: MULTI-STAGE DATE PLAN BUILDER */}
        {studioStep === 2 && (
          <div className="panel-card" key="step-2">
            <h2 className="panel-title">Запропонуй план ідеального побачення</h2>
            <p className="panel-sub">Кожен етап — це картка вибору. Усе обране потрапить на квиток і в повідомлення тобі.</p>

            {invite.stages.map((stage, sIdx) => {
              const sorting = sortingId === stage.id;
              const full = stage.options.length >= MAX_OPTIONS;
              const ideas = (findSet(stage)?.options ?? []).filter(
                (label) => !stage.options.some((opt) => opt.label === label),
              );
              return (
                <div className="stage-card" key={stage.id} onFocus={() => jumpPreview('stages', sIdx)}>
                  <div className="stage-head">
                    <button type="button" className="stage-badge" onClick={() => jumpPreview('stages', sIdx)}>
                      Етап {sIdx + 1}
                    </button>
                    <div className="row-actions">
                      {stage.options.length > 1 && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Змінити порядок варіантів"
                          aria-pressed={sorting}
                          onClick={() => setSortingId(sorting ? '' : stage.id)}
                        >
                          <ArrowUpDown size={17} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn danger"
                        aria-label="Видалити етап"
                        onClick={() => removeStage(sIdx)}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {textField('Заголовок', stage.title, (title) => updateStage(sIdx, { title }), {
                    placeholder: 'Наприклад: Куди підемо?',
                    autoFocus: stage.id === freshId && !stage.title,
                  })}

                  {stage.options.map((opt, oIdx) => (
                    <div className="option-row" key={opt.id}>
                      {emojiButton(opt.emoji, opt.label, (emoji) => updateOption(sIdx, oIdx, { emoji }))}
                      <input
                        className="input"
                        value={opt.label}
                        placeholder="Варіант"
                        aria-label={`Варіант ${oIdx + 1}`}
                        autoFocus={opt.id === freshId && !opt.label}
                        onChange={({ target: { value } }) =>
                          updateOption(sIdx, oIdx, { label: value, emoji: followText(opt.emoji, opt.label, value) })
                        }
                      />
                      {sorting ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={oIdx === 0}
                            aria-label="Вгору"
                            onClick={() => moveOption(sIdx, oIdx, -1)}
                          >
                            <ArrowUp size={17} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={oIdx === stage.options.length - 1}
                            aria-label="Вниз"
                            onClick={() => moveOption(sIdx, oIdx, 1)}
                          >
                            <ArrowDown size={17} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn danger"
                          disabled={stage.options.length <= 1}
                          aria-label="Видалити варіант"
                          onClick={() => removeOption(sIdx, oIdx)}
                        >
                          <X size={17} />
                        </button>
                      )}
                    </div>
                  ))}

                  <div className="field">
                    <span className="field-label">
                      {full ? `Це максимум: ${MAX_OPTIONS} варіантів` : 'Ще варіанти: торкнись, щоб додати'}
                    </span>
                    {!full && (
                      <div className="preset-strip">
                        {ideas.map((label) => chip(label, () => addOption(sIdx, label)))}
                        {chip('Свій варіант', () => addOption(sIdx, ''))}
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <span className="field-label">Людина може</span>
                    <div className="preset-strip">
                      {toggleChip('Обрати кілька', Boolean(stage.multiple), (multiple) => updateStage(sIdx, { multiple }))}
                      {toggleChip('Вписати своє', Boolean(stage.own), (own) => updateStage(sIdx, { own }))}
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="field">
              <span className="field-label">Додати етап</span>
              <div className="preset-strip">
                {STAGE_SETS.filter(({ title }) => !invite.stages.some((stage) => stage.title === title)).map((set) =>
                  chip(set.label, () => addStage(newStage(set.title, set.options.slice(0, START_OPTIONS)))),
                )}
                {chip('Свій етап', () => addStage(newStage('', ['', ''])))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: TICKET & NOTIFICATIONS */}
        {studioStep === 3 && (
          <div className="panel-card" key="step-3">
            <h2 className="panel-title">Фінальний квиток і відповідь</h2>
            <p className="panel-sub">
              Саме цей квиток красиво «видрукується» після «{invite.questionYesLabel || 'Звісно'}».
            </p>

            <div className="form-grid">
              <div className="form-row-2">
                <label className="field">
                  <span className="field-label">Напис зверху</span>
                  <input
                    className="input"
                    value={invite.ticket.header}
                    onChange={(e) => updateTicket({ header: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Назва на квитку</span>
                  <input
                    className="input"
                    value={invite.ticket.title}
                    onChange={(e) => updateTicket({ title: e.target.value })}
                  />
                </label>
              </div>

              <div className="form-row-2">
                <label className="field">
                  <span className="field-label">Дата</span>
                  <input
                    type="date"
                    className="input"
                    min={futureDateIso(0)}
                    value={invite.ticket.date}
                    onChange={(e) => updateTicket({ date: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Час</span>
                  <input
                    type="time"
                    className="input"
                    value={invite.ticket.time}
                    onChange={(e) => updateTicket({ time: e.target.value })}
                  />
                </label>
              </div>

              <div className="field">
                {extraDates.length > 0 && <span className="field-label">Ще дати: людина спершу обере зручну</span>}
                {extraDates.map((date, i) => (
                  <div className="date-row" key={i}>
                    <input
                      type="date"
                      className="input"
                      min={futureDateIso(0)}
                      aria-label={`Дата на вибір ${i + 2}`}
                      value={date}
                      onChange={(e) => setExtraDates(extraDates.map((d, n) => (n === i ? e.target.value : d)))}
                    />
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label="Прибрати дату"
                      onClick={() => setExtraDates(extraDates.filter((_, n) => n !== i))}
                    >
                      <X size={17} />
                    </button>
                  </div>
                ))}
                {extraDates.length < MAX_EXTRA_DATES && (
                  <div className="preset-strip">
                    <button type="button" className="preset-chip" onClick={addDate}>
                      <span>📅</span>
                      <span>Ще дата на вибір</span>
                    </button>
                  </div>
                )}
              </div>

              {toggleRow(
                'Можна запропонувати інший час',
                'Замість мовчазної відмови людина напише, коли їй зручно',
                Boolean(invite.ticket.otherDay),
                (otherDay) => updateTicket({ otherDay }),
              )}

              <div className="place-row">
                {emojiButton(invite.ticket.locationEmoji || '📍', invite.ticket.location, (locationEmoji) =>
                  updateTicket({ locationEmoji }),
                )}
                <label className="field">
                  <span className="field-label">Місце зустрічі</span>
                  <input
                    className="input"
                    value={invite.ticket.location}
                    placeholder="Наприклад: Парк Шевченка"
                    onChange={({ target: { value } }) =>
                      updateTicket({
                        location: value,
                        locationEmoji: followText(invite.ticket.locationEmoji, invite.ticket.location, value, '📍'),
                        // Знайдене за старою назвою вело б не туди, а вставлене вручну лишаємо
                        ...(invite.ticket.locationUrl === mapSearchUrl(invite.ticket.location) && {
                          locationUrl: value.trim() && mapSearchUrl(value),
                        }),
                      })
                    }
                  />
                </label>
              </div>

              <div className="field">
                <label className="field">
                  <span className="field-label">Посилання на карту (необовʼязково)</span>
                  <input
                    className="input"
                    inputMode="url"
                    placeholder="https://maps.google.com/..."
                    value={invite.ticket.locationUrl || ''}
                    onChange={(e) => updateTicket({ locationUrl: e.target.value })}
                  />
                </label>
                {invite.ticket.location.trim() && (
                  <div className="preset-strip">
                    <button type="button" className="preset-chip" onClick={findOnMap}>
                      <span>🗺️</span>
                      <span>Знайти на карті за назвою</span>
                    </button>
                  </div>
                )}
              </div>

              {textField('Мила записка внизу квитка', invite.ticket.note ?? '', (note) => updateTicket({ note }), {
                multiline: true,
              })}

              {serverConfig.persistent ? (
                <label className="field">
                  <span className="field-label">
                    <span>Твій Telegram Chat ID для сповіщень</span>
                    <span style={{ fontWeight: 600, opacity: 0.75 }}>(дізнатись у бота командою /start)</span>
                  </span>
                  <input
                    className="input"
                    placeholder="Наприклад: 123456789"
                    value={creatorChatId}
                    onChange={(e) => setCreatorChatId(e.target.value)}
                  />
                </label>
              ) : (
                <>
                  <label className="field">
                    <span className="field-label">Твій username у Telegram</span>
                    <input
                      className="input"
                      placeholder="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={invite.senderUsername || ''}
                      onChange={(e) =>
                        update({
                          senderUsername: e.target.value.replace(/^.*t\.me\//i, '').replace(/\W/g, ''),
                        })
                      }
                    />
                  </label>
                  <div className="info-banner">
                    На квитку буде кнопка відповіді: вона відкриє чат із тобою, де вибір уже вписаний у
                    повідомлення, лишиться його надіслати. Без username людина обиратиме чат сама.
                  </div>
                </>
              )}

              <button
                type="button"
                className="btn btn-primary btn-full"
                style={{ padding: '14px 20px', fontSize: '1.02rem' }}
                disabled={publishing}
                onClick={handlePublish}
              >
                <Sparkles size={19} />
                {publishing ? 'Зберігаю...' : 'Створити запрошення й отримати посилання'}
              </button>
            </div>
          </div>
        )}

        {/* NAVIGATION FOOTER */}
        <div className="studio-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={studioStep === 0}
            onClick={() => setStudioStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft size={17} />
            Назад
          </button>

          {studioStep < 3 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setStudioStep((s) => Math.min(3, s + 1))}
            >
              Далі
              <ArrowRight size={17} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => onOpenViewer(invite)}>
              <ExternalLink size={16} />
              На весь екран
            </button>
          )}
        </div>
      </section>

      {/* RIGHT: STICKY LIVE IPHONE PREVIEW */}
      <aside className="preview-col">
        <div className="preview-label">
          <span>Живе превʼю Mini App</span>
          <span style={{ color: 'var(--on-bg-accent, var(--accent-strong))' }}>інтерактивне ✨</span>
        </div>

        <div className="iphone-frame" data-theme={invite.theme}>
          <div className="iphone-notch" />
          <div className="iphone-screen">
            <InviteViewer
              invite={invite}
              previewMode
              jumpTarget={jumpTarget}
              onStepChange={(s) => setActivePreviewStep(s)}
            />
          </div>
        </div>

        <div className="preview-jump-bar">
          {PREVIEW_JUMPS.filter(({ id }) => id !== 'other' || invite.ticket.otherDay).map((j) => (
            <button
              key={j.id}
              type="button"
              className={`jump-pill ${activePreviewStep === j.id ? 'active' : ''}`}
              onClick={() => jumpPreview(j.id)}
            >
              {j.label}
            </button>
          ))}
        </div>
      </aside>

      {picker && <EmojiPicker {...picker} onClose={() => setPicker(null)} />}

      {/* PUBLISH MODAL */}
      {publishedMeta && (
        <div className="modal-backdrop" onClick={() => setPublishedMeta(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Закрити"
              onClick={() => setPublishedMeta(null)}
            >
              <X size={18} />
            </button>

            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <div style={{ display: 'grid', placeItems: 'center', marginBottom: 6 }}>
                <CatSticker id="couple-hearts" size={96} />
              </div>
              <h2 className="panel-title" style={{ fontSize: '1.35rem' }}>
                Запрошення готове!
              </h2>
              <p className="panel-sub" style={{ marginBottom: 0 }}>
                Воно відкриється і в Telegram, і у звичайному браузері.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={() =>
                openExternalUrl(buildTelegramShareUrl(readyUrl, 'Маю для тебе особливе запрошення 💌'))
              }
            >
              <Send size={16} />
              Надіслати в Telegram
            </button>
            <div className="viewer-btn-row" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => copyLink(readyUrl)}>
                <Copy size={16} />
                Копіювати посилання
              </button>
              {publishedMeta.tgUrl && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => copyLink(publishedMeta.shareUrl)}
                >
                  <Copy size={16} />
                  Копіювати для браузера
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpenViewer(publishedMeta.invite)}
              >
                <ExternalLink size={16} />
                Відкрити
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
