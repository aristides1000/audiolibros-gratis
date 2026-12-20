import { isWindowsOS } from '../utils/textUtils';

export default function ControlsPanel({
  speakBtnRef,
  pauseBtnRef,
  isPlaying,
  isPaused,
  isRecordingMp3,
  isEncodingMp3,
  rate,
  onChangeRate,
  voices,
  voiceName,
  onChangeVoice,
  onRefreshVoices,
  onSpeak,
  onTogglePause,
  onStop,
  onOpenMp3Modal,
  onSelectPdfFile,
}) {
  const showMp3Button = isWindowsOS();

  return (
    <div className="flex flex-wrap md:flex-nowrap items-center gap-2 md:gap-1.5 lg:gap-2.5 min-w-0 flex-1 w-full">
      {/* Botones de reproducción */}
      <div className="flex flex-wrap md:flex-nowrap items-center gap-1.5 md:gap-1 lg:gap-1.5 shrink-0">
        <button
          ref={speakBtnRef}
          type="button"
          onClick={onSpeak}
          title="Enviar / Leer"
          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-semibold text-xs shadow-sm shadow-indigo-600/20 transition flex items-center gap-1 cursor-pointer shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
            <polygon points="5 3 19 12 5 21 5 3" />
          </svg>
          <span>Leer</span>
        </button>

        <button
          ref={pauseBtnRef}
          type="button"
          disabled={!isPlaying}
          onClick={onTogglePause}
          title="Atajo activo: Enter o Espacio para pausar/reanudar"
          className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-slate-200 font-medium text-xs border border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition flex items-center gap-1 cursor-pointer shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
          <span className="hidden sm:inline">{isPaused ? 'Reanudar' : 'Pausar'}</span>
        </button>

        <button
          type="button"
          disabled={!isPlaying && !isRecordingMp3}
          onClick={onStop}
          title="Detener lectura"
          className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 hover:text-rose-300 hover:border-rose-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 font-medium text-xs border border-slate-700 transition flex items-center gap-1 cursor-pointer shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
            <rect x="4" y="4" width="16" height="16" rx="2" />
          </svg>
          <span className="hidden xl:inline">Detener</span>
        </button>

        {showMp3Button && (
          <button
            type="button"
            disabled={isRecordingMp3 || isEncodingMp3}
            onClick={onOpenMp3Modal}
            title="Muestra la guía para capturar el audio del sistema y guardarlo en MP3"
            className="px-2 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-xs transition flex items-center gap-1 cursor-pointer shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </svg>
            <span>{isEncodingMp3 ? 'Codif...' : isRecordingMp3 ? 'Grab...' : 'MP3'}</span>
          </button>
        )}
      </div>

      <span className="hidden md:inline-block h-5 w-px bg-slate-700/80 shrink-0" />

      {/* Velocidad */}
      <div className="flex items-center gap-1 bg-slate-950/70 border border-slate-800 rounded-lg px-1.5 py-1 shrink-0">
        <button
          type="button"
          title="Disminuir velocidad (-0.1x)"
          onClick={() => onChangeRate(rate - 0.1)}
          className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center border border-slate-700 transition cursor-pointer"
        >
          −
        </button>
        <input
          type="range"
          min="0.5"
          max="2.5"
          step="0.1"
          value={rate}
          title="Velocidad de lectura"
          onChange={(e) => onChangeRate(parseFloat(e.target.value))}
          className="w-20 sm:w-24 md:w-14 lg:w-16 xl:w-20 h-1.5 bg-slate-700 rounded-lg cursor-pointer accent-indigo-500"
        />
        <button
          type="button"
          title="Aumentar velocidad (+0.1x)"
          onClick={() => onChangeRate(rate + 0.1)}
          className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center border border-slate-700 transition cursor-pointer"
        >
          +
        </button>
        <button
          type="button"
          title="Restablecer velocidad a 1.0x"
          onClick={() => onChangeRate(1.0)}
          className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 transition cursor-pointer"
        >
          {rate.toFixed(1)}x
        </button>
      </div>

      {/* Selector de voz */}
      <select
        id="voiceSelect"
        aria-label="Voz (lectura en vivo y MP3)"
        title="Voz (lectura en vivo y MP3)"
        value={voiceName}
        onFocus={onRefreshVoices}
        onTouchStart={onRefreshVoices}
        onChange={(e) => onChangeVoice(e.target.value)}
        className="w-full sm:w-auto flex-1 min-w-[120px] md:min-w-[100px] md:max-w-[200px] xl:max-w-[240px] bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-indigo-500 truncate cursor-pointer"
      >
        {!voices.length ? (
          <option value="">Cargando voces...</option>
        ) : (
          voices.map((v) => {
            const cleanName = (v.name || 'Voz').replace(/^google\s+/i, '').trim();
            const localTag = v.localService === false ? ' • Red' : '';
            return (
              <option key={`${v.name}__${v.lang}`} value={v.name}>
                {`${cleanName} (${v.lang || 'default'}${localTag})`}
              </option>
            );
          })
        )}
      </select>

      {/* Botón compacto de PDF */}
      <label
        htmlFor="pdfFileInput"
        title="Selecciona un PDF descargado o arrástralo directamente al editor"
        className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 text-xs font-semibold transition flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
        <span>Cargar PDF</span>
        <input
          id="pdfFileInput"
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSelectPdfFile(file);
            e.target.value = '';
          }}
          className="hidden"
        />
      </label>
    </div>
  );
}
