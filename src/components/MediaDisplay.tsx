import { useEffect, useRef, useState } from 'react';
import { Heart, Pause, Play, Video, Volume2, VolumeX } from 'lucide-react';
import type { AudioTheme, InviteMedia } from '../types/invite';
import { formatDuration } from '../lib/id';
import { playGentlePreviewMelody } from '../lib/media';
import { PresetArtwork } from './CatsIllustration';

interface MediaDisplayProps {
  media: InviteMedia;
  compact?: boolean;
}

export function AudioSkinPreview({ theme, title }: { theme: AudioTheme; title?: string }) {
  if (theme === 'vinyl') {
    return (
      <div style={{ height: 78, width: '100%', display: 'grid', placeItems: 'center' }}>
        <div
          className="vinyl-disc playing"
          style={{ width: 72, height: 72, animationPlayState: 'running', boxShadow: '0 8px 18px -8px rgba(74,59,71,0.45)' }}
        >
          <div className="vinyl-label" style={{ width: 28, height: 28 }}>
            <Heart size={12} fill="currentColor" />
          </div>
          <div className="vinyl-spindle" style={{ width: 6, height: 6, borderWidth: 1.5 }} />
        </div>
      </div>
    );
  }
  if (theme === 'cd') {
    return (
      <div style={{ height: 78, width: '100%', display: 'grid', placeItems: 'center' }}>
        <div
          className="cd-disc playing"
          style={{ width: 72, height: 72, animationPlayState: 'running', boxShadow: '0 8px 18px -8px rgba(72,61,139,0.35), inset 0 0 0 2px rgba(255,255,255,0.85)' }}
        >
          <div className="cd-ring" style={{ width: 24, height: 24 }}>
            <div className="cd-hole" style={{ width: 9, height: 9 }} />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ height: 78, width: '100%', display: 'grid', placeItems: 'center' }}>
      <div
        className="cassette-body"
        style={{ width: 96, height: 62, padding: '6px 7px', borderRadius: 10, borderWidth: 2 }}
      >
        <div className="cassette-label" style={{ fontSize: '0.68rem', padding: '2px 4px', borderRadius: 5 }}>
          {title || 'Для тебе'}
        </div>
        <div className="cassette-window" style={{ height: 20, padding: '0 9px' }}>
          <div
            className="cassette-reel playing"
            style={{ width: 13, height: 13, borderWidth: 2, animationPlayState: 'running' }}
          />
          <div
            className="cassette-reel playing"
            style={{ width: 13, height: 13, borderWidth: 2, animationPlayState: 'running' }}
          />
        </div>
        <div className="cassette-bottom" style={{ height: 6, margin: '0 12px' }} />
      </div>
    </div>
  );
}

export function MediaDisplay({ media, compact = false }: MediaDisplayProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stopSynthRef = useRef<(() => void) | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(media.durationSec || 12);
  const [muted, setMuted] = useState(false);
  const [brokenUrl, setBrokenUrl] = useState('');

  useEffect(() => {
    return () => {
      stopSynthRef.current?.();
      stopSynthRef.current = null;
    };
  }, []);

  useEffect(() => {
    setIsPlaying(false);
    setProgress(0);
    setCurrentTime(0);
    setDuration(media.durationSec || 12);
    stopSynthRef.current?.();
    stopSynthRef.current = null;
  }, [media.type, media.url, media.audioTheme, media.durationSec]);

  // У щойно записаних файлах тривалість Infinity: тоді лишаємо виміряну під час запису
  const readDuration = (el: HTMLMediaElement) => {
    if (Number.isFinite(el.duration)) setDuration(el.duration);
  };

  // Синтезована мелодія для демо, якщо своє голосове ще не додано
  useEffect(() => {
    if (media.type !== 'voice' || media.url || !isPlaying) return;
    const stop = playGentlePreviewMelody();
    stopSynthRef.current = stop;
    const start = Date.now();
    const total = 12;
    setDuration(total);
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - start) / 1000;
      if (elapsed >= total) {
        setIsPlaying(false);
        setProgress(0);
        setCurrentTime(0);
      } else {
        setCurrentTime(elapsed);
        setProgress((elapsed / total) * 100);
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      stop();
      stopSynthRef.current = null;
    };
  }, [media.type, media.url, isPlaying]);

  if (media.type === 'image') {
    // Фото з чужого сайту можуть прибрати: тоді показуємо наліпку, а не зламану картинку
    if (!media.url || media.url === brokenUrl) {
      return <PresetArtwork preset={media.preset || 'cats'} compact={compact} />;
    }
    return (
      <div
        className="media-photo-ring"
        style={compact ? { width: 148, height: 148 } : undefined}
      >
        <img
          src={media.url}
          alt="Фото запрошення"
          className="media-photo-img"
          onError={() => setBrokenUrl(media.url!)}
        />
      </div>
    );
  }

  if (media.type === 'circle') {
    const r = 98;
    const circumference = 2 * Math.PI * r;
    const dashOffset = circumference - (progress / 100) * circumference;

    const toggleVideo = () => {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) {
        v.play().then(() => setIsPlaying(true)).catch(() => {});
      } else {
        v.pause();
        setIsPlaying(false);
      }
    };

    return (
      <div
        className="circle-player"
        style={compact ? { width: 168, height: 168 } : undefined}
        onClick={media.url ? toggleVideo : undefined}
      >
        <svg className="circle-progress-svg" viewBox="0 0 212 212">
          <circle
            cx="106"
            cy="106"
            r={r}
            stroke="var(--accent-soft)"
            strokeWidth="5"
            fill="none"
          />
          <circle
            cx="106"
            cy="106"
            r={r}
            stroke="var(--accent)"
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.12s linear' }}
          />
        </svg>

        <div className="circle-media-box">
          {media.url ? (
            <>
              <video
                ref={videoRef}
                src={media.url}
                className="circle-video"
                playsInline
                loop
                muted={muted}
                onLoadedMetadata={(e) => readDuration(e.currentTarget)}
                onTimeUpdate={(e) =>
                  setProgress(Math.min(100, (e.currentTarget.currentTime / duration) * 100))
                }
                onEnded={() => setIsPlaying(false)}
              />
              {!isPlaying && (
                <div className="circle-overlay-btn">
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: '50%',
                      background: 'var(--candy-top)',
                      display: 'grid',
                      placeItems: 'center',
                      boxShadow: '0 8px 20px rgba(0,0,0,0.3)',
                    }}
                  >
                    <Play size={26} fill="currentColor" style={{ marginLeft: 3 }} />
                  </div>
                </div>
              )}
              <button
                type="button"
                className="circle-mute-btn"
                aria-label={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
                onClick={(e) => {
                  e.stopPropagation();
                  setMuted((m) => !m);
                }}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            </>
          ) : (
            <div className="circle-placeholder">
              <Video size={34} />
              <span>Тут буде твій відеокружок</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // VOICE MODE (Vinyl / CD / Cassette)
  const toggleAudio = () => {
    if (!media.url) {
      setIsPlaying((p) => !p);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className="audio-widget">
      {media.url && (
        <audio
          ref={audioRef}
          src={media.url}
          preload="metadata"
          onLoadedMetadata={(e) => readDuration(e.currentTarget)}
          onTimeUpdate={(e) => {
            const { currentTime: now } = e.currentTarget;
            setCurrentTime(now);
            setProgress(Math.min(100, (now / duration) * 100));
          }}
          onEnded={() => {
            setIsPlaying(false);
            setProgress(0);
            setCurrentTime(0);
          }}
        />
      )}

      {media.audioTheme === 'vinyl' && (
        <div className="vinyl-stage">
          <div className={`vinyl-disc ${isPlaying ? 'playing' : ''}`}>
            <div className="vinyl-label">
              <Heart size={20} fill="currentColor" />
            </div>
            <div className="vinyl-spindle" />
          </div>
          <svg className={`vinyl-arm ${isPlaying ? 'playing' : ''}`} viewBox="0 0 54 82" fill="none">
            <circle cx="42" cy="10" r="8" fill="#d7d9e4" stroke="#9aa0b8" strokeWidth="2" />
            <path d="M42 12 L24 58 L18 68" stroke="#c3c7d6" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="11" y="64" width="12" height="10" rx="3" transform="rotate(-24 17 69)" fill="var(--accent)" />
          </svg>
        </div>
      )}

      {media.audioTheme === 'cd' && (
        <div className={`cd-disc ${isPlaying ? 'playing' : ''}`}>
          <div className="cd-ring">
            <div className="cd-hole" />
          </div>
        </div>
      )}

      {media.audioTheme === 'cassette' && (
        <div className="cassette-body">
          <div className="cassette-label">{media.audioTitle || 'Для тебе'}</div>
          <div className="cassette-window">
            <div className={`cassette-reel ${isPlaying ? 'playing' : ''}`} />
            <div className={`cassette-reel ${isPlaying ? 'playing' : ''}`} />
          </div>
          <div className="cassette-bottom" />
        </div>
      )}

      <div className="audio-controls">
        <button
          type="button"
          className="audio-play-btn"
          onClick={toggleAudio}
          aria-label={isPlaying ? 'Пауза' : 'Відтворити'}
        >
          {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
        </button>
        <div
          className="audio-bar"
          onClick={(e) => {
            if (!audioRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            audioRef.current.currentTime = ratio * duration;
          }}
        >
          <div className="audio-bar-fill" style={{ width: `${progress}%` }} />
        </div>
        <span className="audio-time">{formatDuration(isPlaying ? currentTime : duration)}</span>
      </div>

      {!media.url && (
        <span className="audio-hint">Натисни ▶, щоб послухати мелодію</span>
      )}
    </div>
  );
}
