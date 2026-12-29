import { useEffect, useState } from 'react';
import { FolderHeart, Heart, Sparkles } from 'lucide-react';
import type { InviteConfig, SavedInviteMeta, ServerConfig } from './types/invite';
import {
  fetchServerConfig,
  getEditRef,
  getInviteRef,
  getSavedInvites,
  loadDraft,
  loadInvite,
  saveDraft,
  STATIC_CONFIG,
  takeAnswerFromUrl,
  UNDO_MS,
} from './lib/api';
import { initTelegramApp } from './lib/telegram';
import { CardViewer } from './components/CardViewer';
import { CatsIllustration } from './components/CatsIllustration';
import { PawPrint } from './components/CatSticker';
import { Constructor } from './components/Constructor';
import { InviteViewer } from './components/InviteViewer';
import { MyInvites } from './components/MyInvites';

type RouteMode = 'create' | 'my' | 'view';

export function App() {
  // Рахуємо до першого показу, щоб замість запрошення не блимав конструктор
  const [editRef] = useState(getEditRef);
  const [inviteRef] = useState(() => editRef ?? getInviteRef());
  const [route, setRoute] = useState<RouteMode>(inviteRef ? 'view' : 'create');
  const [draft, setDraft] = useState(loadDraft);
  const [viewingInvite, setViewingInvite] = useState<InviteConfig | null>(null);
  const [ownPreview, setOwnPreview] = useState(false);
  const [loadingInvite, setLoadingInvite] = useState(Boolean(inviteRef));
  const [serverConfig, setServerConfig] = useState<ServerConfig>(STATIC_CONFIG);
  const [savedList, setSavedList] = useState<SavedInviteMeta[]>(getSavedInvites);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);

  const showToast = (msg: string, undo?: () => void) => {
    const next = { msg, undo };
    setToast(next);
    window.setTimeout(() => setToast((cur) => (cur === next ? null : cur)), undo ? UNDO_MS : 2400);
  };

  useEffect(() => saveDraft(draft), [draft]);

  useEffect(() => {
    initTelegramApp();
    void fetchServerConfig().then(setServerConfig);
    if (!inviteRef) return;
    takeAnswerFromUrl(inviteRef);
    void loadInvite(inviteRef).then((invite) => {
      setLoadingInvite(false);
      if (!editRef || !invite) {
        setViewingInvite(invite);
        return;
      }
      // Після перезавантаження потрібна чернетка з правками, а не початкове запрошення
      const url = new URL(window.location.href);
      url.searchParams.delete('edit');
      window.history.replaceState({}, '', url);
      editCopy(invite);
    });
  }, [inviteRef]);

  const editCopy = (invite: InviteConfig) => {
    setDraft({ ...invite, id: undefined });
    setRoute('create');
    showToast('Відкрито копію для змін', () => setDraft(draft));
  };

  // Власний перегляд іде без id: інакше автор сам собі надіслав би відповідь «ТАК»
  const openPreview = (invite: InviteConfig) => {
    setViewingInvite({ ...invite, id: undefined });
    setOwnPreview(true);
    setRoute('view');
  };

  const backToCreator = () => {
    setRoute('create');
    window.history.replaceState({}, '', window.location.pathname.replace(/\/i\/.*$/, '/'));
  };

  if (route === 'view') {
    if (viewingInvite?.greeting) return <CardViewer invite={viewingInvite} />;
    if (viewingInvite) {
      return (
        <InviteViewer
          invite={viewingInvite}
          inviteRef={ownPreview ? null : inviteRef}
          ownPreview={ownPreview}
          onBackToCreator={backToCreator}
        />
      );
    }
    return (
      <div
        className="viewer-fullscreen"
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: 24,
          color: 'var(--accent-strong)',
        }}
      >
        {loadingInvite ? (
          <>
            <Heart size={42} fill="currentColor" style={{ animation: 'heartBeat 1.2s infinite' }} />
            <p style={{ fontWeight: 800, marginTop: 12 }}>Відкриваю…</p>
          </>
        ) : (
          <>
            <CatsIllustration sad size={190} />
            <p style={{ fontWeight: 800, margin: '12px 0 20px', maxWidth: 360 }}>
              Не вдалося відкрити запрошення. Можливо, посилання скопійоване не повністю, запрошення
              видалене або браузер застарів: онови його чи відкрий посилання на іншому пристрої.
            </p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={backToCreator}>
              Створити своє запрошення
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell" data-theme={draft.theme}>
      <header className="topbar">
        <button type="button" className="brand" onClick={() => setRoute('create')}>
          <span className="brand-badge">
            <PawPrint size={21} />
          </span>
          <span>
            Invite<span className="brand-accent">TG</span>
          </span>
        </button>

        <nav className="topbar-nav" aria-label="Навігація">
          <button
            type="button"
            className={`nav-pill ${route === 'create' ? 'active' : ''}`}
            onClick={() => setRoute('create')}
          >
            <Sparkles size={15} />
            <span className="hide-xs">Конструктор</span>
          </button>
          <button
            type="button"
            className={`nav-pill ${route === 'my' ? 'active' : ''}`}
            onClick={() => {
              setSavedList(getSavedInvites());
              setRoute('my');
            }}
          >
            <FolderHeart size={15} />
            <span className="hide-xs">Мої</span>
            {savedList.length > 0 && <span className="nav-count">{savedList.length}</span>}
          </button>
        </nav>

        <div className="status-chip" title="Режим збереження запрошень">
          <span className={`status-dot ${serverConfig.persistent ? '' : 'static'}`} />
          <span>{serverConfig.persistent ? 'Cloudflare + TG Bot' : 'Статичний режим'}</span>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {route === 'create' && (
          <Constructor
            invite={draft}
            onChange={setDraft}
            serverConfig={serverConfig}
            onPublished={() => setSavedList(getSavedInvites())}
            onOpenViewer={openPreview}
            onToast={showToast}
          />
        )}

        {route === 'my' && (
          <MyInvites
            items={savedList}
            onRefreshList={() => setSavedList(getSavedInvites())}
            onOpenViewer={openPreview}
            onEdit={editCopy}
            onCreateNew={() => setRoute('create')}
            onToast={showToast}
          />
        )}
      </main>

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Повернути
            </button>
          )}
        </div>
      )}
    </div>
  );
}
