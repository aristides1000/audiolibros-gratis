import GoogleSyncButton from './GoogleSyncButton';

export default function Navbar({
  statusState,
  activeView = 'reader',
  onChangeView,
  onSynced,
  onSessionChange,
  onSyncStatusChange,
  manualSyncSignal = 0,
  hasUnsyncedChanges = false,
}) {
  const statusMap = {
    dictating: { dot: 'bg-rose-500 animate-ping', text: 'Grabando voz...' },
    recording: { dot: 'bg-rose-500 animate-ping', text: 'Grabando MP3...' },
    playing: { dot: 'bg-emerald-400 animate-pulse', text: 'Leyendo' },
    paused: { dot: 'bg-amber-400', text: 'En pausa' },
    extracting: { dot: 'bg-indigo-400 animate-pulse', text: 'Extrayendo PDF...' },
    downloading: { dot: 'bg-indigo-400 animate-pulse', text: 'Descargando .txt...' },
    idle: { dot: 'bg-slate-500', text: 'Listo' },
  };
  const current = statusMap[statusState] || statusMap.idle;
  const isBooksView = activeView === 'books';

  return (
    <header className="border-b border-slate-800 bg-slate-900/85 backdrop-blur-md sticky top-0 z-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onChangeView?.('reader')}
          className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
        >
          <div className="w-12 h-12 flex items-center justify-center shrink-0">
            <img
              src="./icons/icon-site-3-without-bg.png"
              alt="Texto a Voz Gratis"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-base sm:text-lg tracking-tight text-white truncate">
              Texto a Voz ✨ Gratis ✨ <span className="text-indigo-400">TTS STT</span>
            </h1>
            <p className="text-xs text-slate-400 hidden lg:block">
              Lectura en vivo, PDFs, exportación a MP3 y catálogo de libros
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeView?.(isBooksView ? 'reader' : 'books')}
            className={isBooksView
              ? 'px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/50 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer'
              : 'px-3.5 py-1.5 rounded-full bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer'}
          >
            {isBooksView ? (
              <>
                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>Lector</span>
              </>
            ) : (
              <>
                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                </svg>
                <span>Libros</span>
              </>
            )}
          </button>

          <div className="hidden md:flex items-center gap-2 bg-slate-800/80 border border-slate-700/80 px-3 py-1.5 rounded-full whitespace-nowrap">
            <span className={`w-2.5 h-2.5 rounded-full transition-colors ${current.dot}`} />
            <span className="text-xs font-medium text-slate-300">{current.text}</span>
          </div>

          <GoogleSyncButton
            onSynced={onSynced}
            onSessionChange={onSessionChange}
            onSyncStatusChange={onSyncStatusChange}
            manualSyncSignal={manualSyncSignal}
            hasUnsyncedChanges={hasUnsyncedChanges}
          />
        </div>
      </div>
    </header>
  );
}
