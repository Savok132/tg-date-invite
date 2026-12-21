import { useEffect, useState } from 'react';
import { FolderHeart, Heart, Sparkles } from 'lucide-react';
import type { InviteConfig, SavedInviteMeta, ServerConfig } from './types/invite';
import { createDefaultInvite } from './lib/defaults';
import {
  fetchServerConfig,
  getSavedInvites,
  loadInviteById,
  loadInviteFromHash,
  loadInviteFromParam,
  loadInviteFromQuery,
} from './lib/api';
import { getStartParam, initTelegramApp } from './lib/telegram';
import { Constructor } from './components/Constructor';
import { InviteViewer } from './components/InviteViewer';
import { MyInvites } from './components/MyInvites';

type RouteMode = 'create' | 'my' | 'view';

const DEFAULT_SERVER_CONFIG: ServerConfig = {
  mode: 'static',
  persistent: false,
  botUsername: '',
  miniAppShortName: '',
  notificationsEnabled: false,
};

export function App() {
  const [route, setRoute] = useState<RouteMode>('create');
  const [draft, setDraft] = useState<InviteConfig>(() => createDefaultInvite());
  const [viewingInvite, setViewingInvite] = useState<InviteConfig | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [serverConfig, setServerConfig] = useState<ServerConfig>(DEFAULT_SERVER_CONFIG);
  const [savedList, setSavedList] = useState<SavedInviteMeta[]>(() => getSavedInvites());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  useEffect(() => {
    initTelegramApp();
    void fetchServerConfig().then(setServerConfig);

    void (async () => {
      // 1. ?d=... (query param — Telegram Web / web_app НЕ перезаписує його!)
      const fromQuery = await loadInviteFromQuery();
      if (fromQuery) {
        setViewingInvite(fromQuery);
        setRoute('view');
        return;
      }

      // 2. #data=... (старий формат посилань)
      const fromHash = await loadInviteFromHash();
      if (fromHash) {
        setViewingInvite(fromHash);
        setRoute('view');
        return;
      }

      // 3. /i/<id> or Telegram startapp=<id|z...|j...>
      const pathMatch = window.location.pathname.match(/\/i\/([a-zA-Z0-9_-]+)/);
      const targetId = pathMatch?.[1] || getStartParam();
      if (!targetId) return;

      setLoadingInvite(true);
      setRoute('view');

      const inlineInvite = await loadInviteFromParam(targetId);
      if (inlineInvite) {
        setViewingInvite(inlineInvite);
        setLoadingInvite(false);
        return;
      }

      const loaded = await loadInviteById(targetId);
      if (loaded) {
        setViewingInvite(loaded);
      } else {
        showToast('Запрошення не знайдено або було видалено');
        setRoute('create');
      }
      setLoadingInvite(false);
    })();
  }, []);

  if (route === 'view') {
    if (loadingInvite) {
      return (
        <div
          className="viewer-fullscreen"
          style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--accent-strong)' }}
        >
          <Heart size={42} fill="currentColor" style={{ animation: 'heartBeat 1.2s infinite' }} />
          <p style={{ fontWeight: 800, marginTop: 12 }}>Відкриваю запрошення…</p>
        </div>
      );
    }
    if (viewingInvite) {
      return (
        <InviteViewer
          invite={viewingInvite}
          onBackToCreator={() => {
            setRoute('create');
            const cleanUrl = window.location.pathname.startsWith('/i/')
              ? '/'
              : window.location.pathname;
            if (
              window.location.pathname.startsWith('/i/') ||
              window.location.search.includes('d=') ||
              window.location.hash.includes('data=')
            ) {
              window.history.replaceState({}, '', cleanUrl);
            }
          }}
        />
      );
    }
  }

  return (
    <div className="app-shell" data-theme={draft.theme}>
      <header className="topbar">
        <button type="button" className="brand" onClick={() => setRoute('create')}>
          <span className="brand-badge">
            <Heart size={18} fill="currentColor" />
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
          <span>
            {serverConfig.mode === 'worker'
              ? 'Cloudflare + TG Bot'
              : serverConfig.mode === 'local'
                ? 'Локальний режим'
                : 'Статичний режим'}
          </span>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {route === 'create' && (
          <Constructor
            invite={draft}
            onChange={setDraft}
            serverConfig={serverConfig}
            onPublished={() => setSavedList(getSavedInvites())}
            onOpenViewer={(inv) => {
              setViewingInvite(inv);
              setRoute('view');
            }}
            onToast={showToast}
          />
        )}

        {route === 'my' && (
          <MyInvites
            items={savedList}
            serverConfig={serverConfig}
            onRefreshList={() => setSavedList(getSavedInvites())}
            onOpenViewer={(inv) => {
              setViewingInvite(inv);
              setRoute('view');
            }}
            onCreateNew={() => setRoute('create')}
            onToast={showToast}
          />
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
export default App;
