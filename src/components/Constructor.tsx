import { useEffect, useRef, useState, type ChangeEvent } from 'react';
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
import { INVITE_PRESETS } from '../lib/defaults';
import { makeId, formatDuration } from '../lib/id';
import { compressImageFile, pickSupportedMimeType } from '../lib/media';
import { publishInvite, uploadMediaFile } from '../lib/api';
import { buildTelegramShareUrl, getTgUser, openExternalUrl, sendDataToBot } from '../lib/telegram';
import { AudioSkinPreview } from './MediaDisplay';
import { InviteViewer, type ViewerJumpTarget, type ViewerStep } from './InviteViewer';

interface ConstructorProps {
  invite: InviteConfig;
  onChange: (next: InviteConfig) => void;
  serverConfig: ServerConfig;
  onPublished: (meta: SavedInviteMeta) => void;
  onOpenViewer: (invite: InviteConfig) => void;
  onToast: (msg: string) => void;
}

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

  // Audio recording state
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [audioRecSec, setAudioRecSec] = useState(0);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioTimerRef = useRef<number | null>(null);

  // Video circle recording state
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [videoRecSec, setVideoRecSec] = useState(0);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);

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
      if (audioTimerRef.current) window.clearInterval(audioTimerRef.current);
      if (videoTimerRef.current) window.clearInterval(videoTimerRef.current);
      audioRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
      videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const update = (patch: Partial<InviteConfig>) => onChange({ ...invite, ...patch });
  const updateMedia = (patch: Partial<InviteConfig['media']>) =>
    onChange({ ...invite, media: { ...invite.media, ...patch } });
  const updateTicket = (patch: Partial<InviteConfig['ticket']>) =>
    onChange({ ...invite, ticket: { ...invite.ticket, ...patch } });

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressImageFile(file);
      const uploaded = await uploadMediaFile(compressed, 'image/jpeg', serverConfig);
      updateMedia({ type: 'image', url: uploaded.url });
      jumpPreview('card');
      onToast(uploaded.remote ? 'Фото завантажено!' : 'Фото додано для превʼю');
    } catch {
      onToast('Не вдалося обробити фото');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAudioUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      onToast('Файл завеликий (максимум 15 МБ)');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.type || 'audio/mpeg', serverConfig);
      updateMedia({ type: 'voice', url: uploaded.url });
      jumpPreview('card');
      onToast(uploaded.remote ? 'Голосове завантажено!' : 'Голосове додано для превʼю');
    } catch {
      onToast('Не вдалося завантажити аудіо');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleVideoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 18 * 1024 * 1024) {
      onToast('Відео завелике (максимум 18 МБ)');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.type || 'video/mp4', serverConfig);
      updateMedia({ type: 'circle', url: uploaded.url });
      jumpPreview('card');
      onToast(uploaded.remote ? 'Кружок завантажено!' : 'Кружок додано для превʼю');
    } catch {
      onToast('Не вдалося завантажити відео');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const startAudioRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedMimeType(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']);
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (audioTimerRef.current) window.clearInterval(audioTimerRef.current);
        setRecordingAudio(false);
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type });
        if (!blob.size) return;
        setUploading(true);
        try {
          const uploaded = await uploadMediaFile(blob, type, serverConfig);
          updateMedia({ type: 'voice', url: uploaded.url, durationSec: audioRecSec || 1 });
          jumpPreview('card');
          onToast('Голосове записано! 🎙️');
        } finally {
          setUploading(false);
        }
      };
      audioRecorderRef.current = recorder;
      setAudioRecSec(0);
      setRecordingAudio(true);
      recorder.start();
      const started = Date.now();
      audioTimerRef.current = window.setInterval(() => {
        setAudioRecSec(Math.floor((Date.now() - started) / 1000));
      }, 250);
    } catch {
      onToast('Немає доступу до мікрофона');
    }
  };

  const stopAudioRecording = () => {
    audioRecorderRef.current?.stop();
  };

  const startVideoRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: true,
      });
      videoStreamRef.current = stream;
      const mimeType = pickSupportedMimeType(['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']);
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        videoStreamRef.current = null;
        if (videoTimerRef.current) window.clearInterval(videoTimerRef.current);
        setRecordingVideo(false);
        const type = recorder.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type });
        if (!blob.size) return;
        setUploading(true);
        try {
          const uploaded = await uploadMediaFile(blob, type, serverConfig);
          updateMedia({ type: 'circle', url: uploaded.url, durationSec: videoRecSec || 1 });
          jumpPreview('card');
          onToast('Відео-кружок записано! 🎬');
        } finally {
          setUploading(false);
        }
      };
      videoRecorderRef.current = recorder;
      setVideoRecSec(0);
      setRecordingVideo(true);
      requestAnimationFrame(() => {
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
          videoPreviewRef.current.play().catch(() => {});
        }
      });
      recorder.start();
      const started = Date.now();
      videoTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - started) / 1000);
        setVideoRecSec(elapsed);
        if (elapsed >= 60) recorder.stop();
      }, 250);
    } catch {
      onToast('Немає доступу до камери або мікрофона');
    }
  };

  const stopVideoRecording = () => {
    videoRecorderRef.current?.stop();
  };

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
      const tgUser = getTgUser();
      const enriched: InviteConfig = {
        ...invite,
        senderUsername: invite.senderUsername || tgUser?.username || undefined,
        senderName: invite.senderName || tgUser?.first_name || '',
      };
      const meta = await publishInvite(enriched, serverConfig, creatorChatId);
      setPublishedMeta(meta);
      onPublished(meta);

      // Якщо конструктор відкрито з клавіатури бота в Telegram — одразу відправляємо посилання в чат!
      const sentToBot = sendDataToBot({
        action: 'created_invite',
        url: meta.shareUrl,
        tgUrl: meta.tgUrl || '',
        title: enriched.ticket.title || enriched.title,
        recipient: enriched.recipientName,
        date: enriched.ticket.date,
        time: enriched.ticket.time,
        location: enriched.ticket.location,
        locationEmoji: enriched.ticket.locationEmoji,
        question: enriched.questionText,
      });

      onToast(
        sentToBot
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
              {INVITE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="preset-chip"
                  onClick={() => {
                    onChange({
                      ...invite,
                      ...p.patch,
                      stages: p.patch.stages ?? invite.stages,
                      ticket: { ...invite.ticket, ...(p.patch.ticket || {}) },
                    });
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
                  aria-label="Перемкнути кнопку що тікає"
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
            <p className="panel-sub">Обирай анімацію або додай своє фото, голосове чи відео-кружок.</p>

            <div className="segmented">
              {(
                [
                  { id: 'image', label: 'Зображення', icon: <ImageIcon size={16} /> },
                  { id: 'voice', label: 'Голосове', icon: <Mic size={16} /> },
                  { id: 'circle', label: 'Кружок', icon: <Video size={16} /> },
                ] as Array<{ id: MediaType; label: string; icon: React.ReactNode }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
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
                        onChange={handlePhotoUpload}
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

                <div className="upload-zone">
                  {recordingAudio ? (
                    <>
                      <span className="rec-badge">
                        <span className="rec-dot" />
                        Запис… {formatDuration(audioRecSec)}
                      </span>
                      <button type="button" className="btn btn-dark btn-sm" onClick={stopAudioRecording}>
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
                        <button type="button" className="btn btn-primary btn-sm" onClick={startAudioRecording}>
                          <Mic size={15} />
                          Записати
                        </button>
                        <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                          <input
                            type="file"
                            accept="audio/*"
                            hidden
                            onChange={handleAudioUpload}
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
              </div>
            )}

            {invite.media.type === 'circle' && (
              <div className="upload-zone">
                {recordingVideo ? (
                  <>
                    <video ref={videoPreviewRef} muted playsInline className="video-rec-preview" />
                    <span className="rec-badge">
                      <span className="rec-dot" />
                      Кружок… {formatDuration(videoRecSec)} / 1:00
                    </span>
                    <button type="button" className="btn btn-dark btn-sm" onClick={stopVideoRecording}>
                      <Square size={14} fill="currentColor" />
                      Зупинити й зберегти
                    </button>
                  </>
                ) : (
                  <>
                    <Video size={24} color="var(--accent)" />
                    <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>
                      {invite.media.url
                        ? 'Відео-кружок додано! Перевір у превʼю справа'
                        : 'Запиши відео-кружок з камери або завантаж MP4 / WebM'}
                    </div>
                    <div className="upload-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={startVideoRecording}>
                        <Video size={15} />
                        Записати кружок
                      </button>
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                        <input
                          type="file"
                          accept="video/*"
                          hidden
                          onChange={handleVideoUpload}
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
            <p className="panel-sub">Кожен етап — це інтерактивна картка вибору. Відповіді прийдуть тобі в Telegram.</p>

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
            <h2 className="panel-title">Фінальний квиток і сповіщення</h2>
            <p className="panel-sub">Саме цей квиток красиво «видрукується» після того, як вона натисне «Звісно».</p>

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

              {!serverConfig.persistent && (
                <div className="info-banner">
                  Зараз активний статичний режим (наприклад, GitHub Pages). Тексти, етапи, тема й квиток
                  зберігаються прямо в посиланні. Для завантаження фото/голосових/кружків і миттєвих сповіщень у
                  Telegram — задеплой на Cloudflare Workers (інструкція в <code>README.md</code>).
                </div>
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

            {publishedMeta.isStatic && invite.media.url && (
              <div className="info-banner" style={{ marginTop: 10 }}>
                У статичному режимі власне фото/аудіо/кружок видно лише в цьому браузері. Щоб передавати
                медіа за посиланням — задеплой Cloudflare Worker (усе безкоштовно).
              </div>
            )}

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
                onClick={() => {
                  const target = publishedMeta;
                  setPublishedMeta(null);
                  if (!target.isStatic && target.id) {
                    window.history.pushState({}, '', `/i/${target.id}`);
                  }
                  onOpenViewer(target.invite);
                }}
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
