import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearGoogleSession,
  fetchGoogleUserProfile,
  getStoredGoogleSession,
  requestGoogleDriveToken,
  syncWithGoogleDrive,
} from '../services/progressSyncService';

function GoogleLogoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.5-1.14 2.77-2.4 3.62v3.01h3.88c2.27-2.09 3.54-5.17 3.54-9.37z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.26v3.11C3.23 21.22 7.27 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.61H1.26A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.02-3.11z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.27 0 3.23 2.78 1.26 6.61l4.02 3.11c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function GoogleSyncButton({
  onSynced,
  onSessionChange,
  onSyncStatusChange,
  manualSyncSignal = 0,
  hasUnsyncedChanges = false,
}) {
  const [session, setSession] = useState(() => getStoredGoogleSession());
  const [syncing, setSyncing] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const autoSyncedTokenRef = useRef('');
  const syncingRef = useRef(false);
  const manualSignalRef = useRef(manualSyncSignal);
  const hasUnsyncedRef = useRef(hasUnsyncedChanges);

  hasUnsyncedRef.current = hasUnsyncedChanges;

  const updateSyncStatus = useCallback(
    (status, message = '') => {
      onSyncStatusChange?.({ status, message });
    },
    [onSyncStatusChange]
  );

  useEffect(() => {
    onSessionChange?.(session);
    if (!session?.accessToken) {
      updateSyncStatus('signed_out', '');
    }
  }, [session, onSessionChange, updateSyncStatus]);

  const executeDriveSync = useCallback(
    async (activeSession) => {
      if (!activeSession?.accessToken || syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      updateSyncStatus('syncing', 'Guardando en la nube...');
      try {
        const result = await syncWithGoogleDrive(activeSession.accessToken);
        onSynced?.(result.snapshot);
        updateSyncStatus('synced', 'Sincronizado');
      } catch (err) {
        if (err?.message?.includes('401')) {
          clearGoogleSession();
          setSession(null);
          autoSyncedTokenRef.current = '';
          updateSyncStatus('signed_out', 'Sesión expirada');
          return;
        }
        updateSyncStatus('error', err?.message || 'Error al sincronizar');
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [onSynced, updateSyncStatus]
  );

  useEffect(() => {
    const token = session?.accessToken;
    if (!token) {
      autoSyncedTokenRef.current = '';
      return;
    }

    if (!session?.user?.picture) {
      fetchGoogleUserProfile(token).then((profile) => {
        if (!profile) return;
        setSession((prev) => {
          if (!prev || prev.accessToken !== token) return prev;
          const updated = { ...prev, user: profile };
          try {
            localStorage.setItem('texto_a_voz_google_session_v1', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      });
    }

    if (autoSyncedTokenRef.current !== token) {
      autoSyncedTokenRef.current = token;
      executeDriveSync(session);
    }
  }, [session, executeDriveSync]);

  // Autoguardado cada 5 segundos solo cuando hay cambios pendientes
  useEffect(() => {
    if (!session?.accessToken) return;

    const timer = setInterval(() => {
      if (hasUnsyncedRef.current && !syncingRef.current) {
        executeDriveSync(session);
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [session, executeDriveSync]);

  // Disparador manual desde el botón "Guardar progreso"
  useEffect(() => {
    if (manualSyncSignal === manualSignalRef.current) return;
    manualSignalRef.current = manualSyncSignal;

    if (!session?.accessToken) {
      updateSyncStatus('signed_out', 'Inicia sesión para guardar');
      return;
    }
    executeDriveSync(session);
  }, [manualSyncSignal, session, executeDriveSync, updateSyncStatus]);

  async function handleConnect() {
    if (session?.accessToken) {
      await executeDriveSync(session);
      return;
    }

    setSyncing(true);
    updateSyncStatus('syncing', 'Conectando...');
    try {
      const activeSession = await requestGoogleDriveToken();
      autoSyncedTokenRef.current = activeSession.accessToken;
      setSession(activeSession);
      setAvatarError(false);
      await executeDriveSync(activeSession);
    } catch (err) {
      if (err?.message?.includes('401')) {
        clearGoogleSession();
        setSession(null);
        autoSyncedTokenRef.current = '';
      }
      updateSyncStatus('error', err?.message || 'No se pudo conectar');
    } finally {
      setSyncing(false);
    }
  }

  function handleDisconnect() {
    clearGoogleSession();
    autoSyncedTokenRef.current = '';
    setSession(null);
    setAvatarError(false);
    updateSyncStatus('signed_out', '');
  }

  if (!session) {
    return (
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleConnect}
          disabled={syncing}
          className="px-3 py-1.5 rounded-full bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-xs font-semibold transition disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap shadow-sm cursor-pointer"
        >
          <GoogleLogoIcon />
          <span>{syncing ? 'Conectando...' : 'Iniciar sesión'}</span>
        </button>
      </div>
    );
  }

  const displayName = session.user?.name || session.user?.email || 'Cuenta Google';
  const avatarUrl = !avatarError ? session.user?.picture : '';
  const initialLetter = (displayName.trim()[0] || 'G').toUpperCase();

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <div
        title={displayName}
        className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-xs text-slate-200 whitespace-nowrap"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            referrerPolicy="no-referrer"
            onError={() => setAvatarError(true)}
            className="w-6 h-6 rounded-full object-cover border border-emerald-400/60 shrink-0"
          />
        ) : (
          <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
            {initialLetter}
          </span>
        )}
        <span className="hidden md:inline max-w-[120px] truncate font-medium">
          {session.user?.name || session.user?.email}
        </span>
      </div>

      <button
        type="button"
        onClick={handleDisconnect}
        disabled={syncing}
        title="Cerrar sesión de Google"
        className="px-2.5 py-1.5 rounded-full border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 hover:text-white transition whitespace-nowrap cursor-pointer"
      >
        Cerrar sesión
      </button>
    </div>
  );
}

export default GoogleSyncButton;
