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
  Check,
  Copy,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Mic,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  AudioTheme,
  ImagePreset,
  InviteConfig,
  InviteStage,
  InviteTheme,
  MediaType,
  SavedInviteMeta,
  ServerConfig,
} from '../types/invite';
import { createInvitePresets, futureDateIso } from '../lib/defaults';
import { makeId, formatDuration } from '../lib/id';
import { compressImageFile, pickSupportedMimeType } from '../lib/media';
import { publishInvite, uploadMediaFile } from '../lib/api';
import { buildTelegramShareUrl, getTgUser, openExternalUrl, sendDataToBot } from '../lib/telegram';
import { AudioSkinPreview } from './MediaDisplay';
import { InviteViewer, type ViewerJumpTarget, type ViewerStep } from './InviteViewer';

interface ConstructorProps {
  invite: InviteConfig;
  onChange: Dispatch<SetStateAction<InviteConfig>>;
  serverConfig: ServerConfig;
  onPublished: () => void;
  onOpenViewer: (invite: InviteConfig) => void;
  onToast: (msg: string) => void;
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

const THEME_OPTIONS: Array<{ id: InviteTheme; label: string; color: string }> = [
  { id: 'rose', label: 'Рожевий', color: 'linear-gradient(135deg, #ff7eb3, #ff4d8d)' },
  { id: 'peach', label: 'Персик', color: 'linear-gradient(135deg, #ffb199, #ff7058)' },
  { id: 'lavender', label: 'Лаванда', color: 'linear-gradient(135deg, #c4b5fd, #8b5cf6)' },
  { id: 'cream', label: 'Кремовий', color: 'linear-gradient(135deg, #f3d6c6, #e0527f)' },
];

const AUDIO_SKINS: Array<{ id: AudioTheme; label: string }> = [
  { id: 'vinyl', label: 'Вініл' },
  { id: 'cd', label: 'CD-диск' },
  { id: 'cassette', label: 'Касета' },
];

const IMAGE_PRESETS: Array<{ id: ImagePreset; label: string; emoji: string }> = [
  { id: 'cats', label: 'Котики', emoji: '🐱' },
  { id: 'couple-hearts', label: 'Листівка', emoji: '💌' },
  { id: 'cinema', label: 'Кіно', emoji: '🎬' },
  { id: 'coffee', label: 'Кава', emoji: '☕' },
];

const MEDIA_TABS: Array<{ id: MediaType; label: string; icon: ReactNode }> = [
  { id: 'image', label: 'Зображення', icon: <ImageIcon size={16} /> },
  { id: 'voice', label: 'Голосове', icon: <Mic size={16} /> },
  { id: 'circle', label: 'Кружок', icon: <Video size={16} /> },
];

const PREVIEW_JUMPS: Array<{ id: ViewerStep; label: string }> = [
  { id: 'intro', label: 'Серце' },
  { id: 'card', label: 'Картка' },
  { id: 'exit', label: 'Вихід' },
  { id: 'question', label: 'Питання' },
  { id: 'stages', label: 'План' },
  { id: 'ticket', label: 'Квиток' },
];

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

  // Stage builder helpers
  const addStage = () => {
    const newStage: InviteStage = {
      id: makeId('st', 6),
      title: 'Ще одна деталь побачення',
      options: [
        { id: makeId('opt', 5), emoji: '✨', label: 'Варіант 1' },
        { id: makeId('opt', 5), emoji: '💫', label: 'Варіант 2' },
      ],
    };
    const next = [...invite.stages, newStage];
    update({ stages: next });
    jumpPreview('stages', next.length - 1);
  };

  const removeStage = (idx: number) => {
    const next = invite.stages.filter((_, i) => i !== idx);
    update({ stages: next });
    if (next.length > 0) jumpPreview('stages', Math.max(0, Math.min(idx, next.length - 1)));
  };

  const updateStageTitle = (idx: number, title: string) => {
    const next = invite.stages.map((s, i) => (i === idx ? { ...s, title } : s));
    update({ stages: next });
  };

  const updateOption = (stageIdx: number, optIdx: number, patch: { emoji?: string; label?: string }) => {
    const next = invite.stages.map((s, si) => {
      if (si !== stageIdx) return s;
      return {
        ...s,
        options: s.options.map((o, oi) => (oi === optIdx ? { ...o, ...patch } : o)),
      };
    });
    update({ stages: next });
  };

  const addOption = (stageIdx: number) => {
    const next = invite.stages.map((s, si) => {
      if (si !== stageIdx || s.options.length >= 5) return s;
      return {
        ...s,
        options: [...s.options, { id: makeId('opt', 5), emoji: '💖', label: 'Новий варіант' }],
      };
    });
    update({ stages: next });
  };

  const removeOption = (stageIdx: number, optIdx: number) => {
    const next = invite.stages.map((s, si) => {
      if (si !== stageIdx || s.options.length <= 1) return s;
      return { ...s, options: s.options.filter((_, oi) => oi !== optIdx) };
    });
    update({ stages: next });
  };

  const moveOption = (stageIdx: number, optIdx: number, dir: -1 | 1) => {
    const next = invite.stages.map((s, si) => {
      if (si !== stageIdx) return s;
      const target = optIdx + dir;
      if (target < 0 || target >= s.options.length) return s;
      const copy = [...s.options];
      const [item] = copy.splice(optIdx, 1);
      copy.splice(target, 0, item);
      return { ...s, options: copy };
    });
    update({ stages: next });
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
          ? 'Посилання відправлено в чат з ботом! 💌'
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

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('Посилання скопійовано!');
    } catch {
      onToast('Скопіюй посилання вручну');
    }
  };

  const progressPct = ((studioStep + 1) / STUDIO_STEPS.length) * 100;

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
              <div className="progress-heart" style={{ left: `${progressPct}%` }}>
                <Heart size={12} fill="currentColor" />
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
            <h2 className="panel-title">Основні тексти і стиль</h2>
            <p className="panel-sub">Обери готовий шаблон або впиши власні слова — справа одразу видно результат.</p>

            <div className="preset-strip">
              {createInvitePresets().map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="preset-chip"
                  onClick={() => {
                    update(p.patch);
                    onToast(`Застосовано шаблон «${p.label}»`);
                  }}
                >
                  <span>{p.emoji}</span>
                  <span>{p.label}</span>
                </button>
              ))}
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

              <label className="field">
                <span className="field-label">Підказка на темному екрані з серцем</span>
                <input
                  className="input"
                  value={invite.introHint}
                  onChange={(e) => update({ introHint: e.target.value })}
                />
              </label>

              <label className="field">
                <span className="field-label">Текст на картці з фото / голосовим</span>
                <input
                  className="input"
                  value={invite.cardPrompt}
                  onChange={(e) => update({ cardPrompt: e.target.value })}
                />
              </label>

              <label className="field">
                <span className="field-label">Головне питання</span>
                <input
                  className="input"
                  value={invite.questionText}
                  onChange={(e) => update({ questionText: e.target.value })}
                />
              </label>

              <div className="form-row-2">
                <label className="field">
                  <span className="field-label">Кнопка «Так»</span>
                  <input
                    className="input"
                    value={invite.questionYesLabel}
                    onChange={(e) => update({ questionYesLabel: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Кнопка «Ні»</span>
                  <input
                    className="input"
                    value={invite.questionNoLabel}
                    onChange={(e) => update({ questionNoLabel: e.target.value })}
                  />
                </label>
              </div>

              <div className="toggle-row">
                <div>
                  <strong>Кнопка «Ні», яку не можна натиснути</strong>
                  <small>Тікає від курсора і пальця, а котики обіймаються сильніше</small>
                </div>
                <button
                  type="button"
                  className={`switch ${invite.dodgingNo ? 'on' : ''}`}
                  role="switch"
                  aria-checked={invite.dodgingNo}
                  aria-label="Кнопка «Ні» тікає"
                  onClick={() => update({ dodgingNo: !invite.dodgingNo })}
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="field">
                <span className="field-label">Кольорова тема</span>
                <div className="theme-grid">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`theme-swatch ${invite.theme === t.id ? 'active' : ''}`}
                      onClick={() => update({ theme: t.id })}
                    >
                      <span className="swatch-dot" style={{ background: t.color }} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 1: MEDIA CUSTOMIZATION */}
        {studioStep === 1 && (
          <div className="panel-card" key="step-1">
            <h2 className="panel-title">Налаштуй екран запрошення</h2>
            <p className="panel-sub">
              {canUpload
                ? 'Обирай анімацію або додай своє фото, голосове чи відео-кружок.'
                : 'Обирай ілюстрацію або програвач із мелодією.'}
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
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {invite.media.type === 'image' && (
              <div className="form-grid">
                <div className="preset-img-grid">
                  {IMAGE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`preset-img-btn ${
                        !invite.media.url && invite.media.preset === p.id ? 'active' : ''
                      }`}
                      onClick={() => updateMedia({ url: undefined, preset: p.id })}
                    >
                      <span style={{ fontSize: '1.6rem' }}>{p.emoji}</span>
                      <span>{p.label}</span>
                    </button>
                  ))}
                </div>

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
                        <button type="button" className="btn btn-dark btn-sm" onClick={stopRecording}>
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

            {!canUpload && (
              <div className="info-banner" style={{ marginTop: 14 }}>
                Сайт працює без сервера, тому своє голосове чи відео додати не можна. Своє фото можна
                додати в боті: на кроці 4 надішли йому пряме <code>https://</code> посилання на фото.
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
                    <button type="button" className="btn btn-dark btn-sm" onClick={stopRecording}>
                      <Square size={14} fill="currentColor" />
                      Зупинити й зберегти
                    </button>
                  </>
                ) : (
                  <>
                    <Video size={24} color="var(--accent)" />
                    <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>
                      {invite.media.url
                        ? 'Відео-кружок додано! Перевір у превʼю'
                        : 'Запиши відео-кружок з камери або завантаж MP4 / WebM'}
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
            <p className="panel-sub">Кожен етап — це картка вибору. Усе обране потрапить на квиток і у відповідь тобі.</p>

            {invite.stages.map((stage, sIdx) => (
              <div className="stage-card" key={stage.id}>
                <div className="stage-head">
                  <button
                    type="button"
                    className="stage-badge"
                    onClick={() => {
                      jumpPreview('stages', sIdx);
                    }}
                  >
                    Етап {sIdx + 1}
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Видалити етап"
                    onClick={() => removeStage(sIdx)}
                  >
                    <X size={18} />
                  </button>
                </div>

                <label className="field" style={{ marginBottom: 12 }}>
                  <span className="field-label">Заголовок</span>
                  <input
                    className="input"
                    value={stage.title}
                    onFocus={() => {
                      jumpPreview('stages', sIdx);
                    }}
                    onChange={(e) => updateStageTitle(sIdx, e.target.value)}
                  />
                </label>

                {stage.options.map((opt, oIdx) => (
                  <div className="option-row" key={opt.id}>
                    <input
                      className="input emoji-input"
                      maxLength={4}
                      value={opt.emoji}
                      onChange={(e) => updateOption(sIdx, oIdx, { emoji: e.target.value })}
                    />
                    <input
                      className="input"
                      value={opt.label}
                      placeholder="Варіант"
                      onChange={(e) => updateOption(sIdx, oIdx, { label: e.target.value })}
                    />
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={oIdx === 0}
                        aria-label="Вгору"
                        onClick={() => moveOption(sIdx, oIdx, -1)}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={oIdx === stage.options.length - 1}
                        aria-label="Вниз"
                        onClick={() => moveOption(sIdx, oIdx, 1)}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        disabled={stage.options.length <= 1}
                        aria-label="Видалити варіант"
                        onClick={() => removeOption(sIdx, oIdx)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="stage-foot">
                  <span className="count-tag">{stage.options.length} з 5</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={stage.options.length >= 5}
                    onClick={() => addOption(sIdx)}
                  >
                    Додати ще <Plus size={15} />
                  </button>
                </div>
              </div>
            ))}

            <button type="button" className="btn btn-primary btn-full" onClick={addStage}>
              Додати етап <Plus size={18} />
            </button>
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

              <div style={{ display: 'grid', gridTemplateColumns: '68px minmax(0, 1fr)', gap: 10 }}>
                <label className="field">
                  <span className="field-label">Емодзі</span>
                  <input
                    className="input emoji-input"
                    maxLength={4}
                    value={invite.ticket.locationEmoji}
                    onChange={(e) => updateTicket({ locationEmoji: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Місце зустрічі</span>
                  <input
                    className="input"
                    value={invite.ticket.location}
                    placeholder="Наприклад: Парк Шевченка"
                    onChange={(e) => updateTicket({ location: e.target.value })}
                  />
                </label>
              </div>

              <label className="field">
                <span className="field-label">Посилання на карту (необовʼязково)</span>
                <input
                  className="input"
                  placeholder="https://maps.google.com/..."
                  value={invite.ticket.locationUrl || ''}
                  onChange={(e) => updateTicket({ locationUrl: e.target.value })}
                />
              </label>

              <label className="field">
                <span className="field-label">Мила записка внизу квитка</span>
                <textarea
                  className="textarea"
                  value={invite.ticket.note || ''}
                  onChange={(e) => updateTicket({ note: e.target.value })}
                />
              </label>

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
            <button type="button" className="btn btn-dark" onClick={() => onOpenViewer(invite)}>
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
          <span style={{ color: 'var(--accent-strong)' }}>інтерактивне ✨</span>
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
          {PREVIEW_JUMPS.map((j) => (
            <button
              key={j.id}
              type="button"
              className={`jump-pill ${activePreviewStep === j.id ? 'active' : ''}`}
              onClick={() => jumpPreview(j.id, j.id === 'stages' ? 0 : undefined)}
            >
              {j.label}
            </button>
          ))}
        </div>
      </aside>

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
              <div style={{ fontSize: '2.5rem', marginBottom: 6 }}>💌</div>
              <h2 className="panel-title" style={{ fontSize: '1.35rem' }}>
                Запрошення готове!
              </h2>
              <p className="panel-sub" style={{ marginBottom: 0 }}>
                Надішли це посилання у Telegram — воно відкриється прямо в Telegram Web і на телефоні.
              </p>
            </div>

            {publishedMeta.tgUrl && (
              <>
                <div className="field-label">Telegram Mini App посилання (найкраще для Telegram)</div>
                <div className="share-box">
                  <span className="share-url">{publishedMeta.tgUrl}</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => copyText(publishedMeta.tgUrl!)}
                  >
                    <Copy size={14} />
                    Копіювати
                  </button>
                </div>
              </>
            )}

            <div className="field-label" style={{ marginTop: 10 }}>
              Веб-посилання (для браузера і Telegram Web)
            </div>
            <div className="share-box">
              <span className="share-url">{publishedMeta.shareUrl}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyText(publishedMeta.shareUrl)}
              >
                <Copy size={14} />
                Копіювати
              </button>
            </div>

            <div className="viewer-btn-row" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = publishedMeta.tgUrl || publishedMeta.shareUrl;
                  openExternalUrl(
                    buildTelegramShareUrl(target, `Я підготував для тебе особливе запрошення 💌`),
                  );
                }}
              >
                <Send size={16} />
                Надіслати в Telegram
              </button>
              <button
                type="button"
                className="btn btn-dark"
                onClick={() => onOpenViewer(publishedMeta.invite)}
              >
                Відкрити
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
