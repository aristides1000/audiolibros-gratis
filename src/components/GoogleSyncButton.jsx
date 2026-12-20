import { useState } from 'react';
import {
  clearGoogleSession,
  getStoredGoogleSession,
  requestGoogleDriveToken,
  syncWithGoogleDrive,
} from '../services/progressSyncService';

export function GoogleSyncButton({ onSynced }) {
  const [session, setSession] = useState(() => getStoredGoogleSession());
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  async function handleConnectAndSync() {
    setSyncing(true);
    setStatusMessage('');
    try {
      const activeSession = session || (await requestGoogleDriveToken());
      setSession(activeSession);
      const result = await syncWithGoogleDrive(activeSession.accessToken);
      onSynced?.(result.snapshot);
      setStatusMessage(
        result.status === 'uploaded_initial'
          ? 'Progreso local subido a Google Drive'
          : 'Progreso sincronizado con Google Drive'
      );
    } catch (err) {
      if (err?.message?.includes('401')) {
        clearGoogleSession();
        setSession(null);
      }
      setStatusMessage(err?.message || 'No se pudo sincronizar con Google');
    } finally {
      setSyncing(false);
    }
  }

  function handleDisconnect() {
    clearGoogleSession();
    setSession(null);
    setStatusMessage('Sesión cerrada; progreso local intacto');
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleConnectAndSync}
        disabled={syncing}
        className="px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition disabled:opacity-60 cursor-pointer"
      >
        {syncing
          ? 'Sincronizando...'
          : session
            ? 'Sincronizar Google'
            : 'Conectar Google'}
      </button>

      {session && (
        <button
          type="button"
          onClick={handleDisconnect}
          disabled={syncing}
          className="px-2.5 py-1.5 rounded-full border border-slate-600 hover:bg-slate-800 text-xs text-slate-300 transition cursor-pointer"
        >
          Salir
        </button>
      )}

      {statusMessage && (
        <span className="text-xs text-slate-400 max-w-[180px] truncate" title={statusMessage}>
          {statusMessage}
        </span>
      )}
    </div>
  );
}

export default GoogleSyncButton;
