import React from 'react';
import { isWindowsOS } from '../utils/textUtils';

export default function ControlsPanel({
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
    <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSpeak}
            className="flex-1 sm:flex-none px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-semibold text-sm shadow-lg shadow-indigo-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 fill-current" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3" /></svg>
            <span>Enviar / Leer</span>
          </button>

          <button
            ref={pauseBtnRef}
            type="button"
            disabled={!isPlaying}
            onClick={onTogglePause}
            title="Atajo activo: Enter o Espacio para pausar/reanudar"
            className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-slate-200 font-medium text-sm border border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="6" y="4" width="4" height="16" />
              <rect x="14" y="4" width="4" height="16" />
            </svg>
            <span>{isPaused ? 'Reanudar' : 'Pausar'}</span>
          </button>

          <button
            type="button"
            disabled={!isPlaying && !isRecordingMp3}
            onClick={onStop}
            className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-rose-950/70 hover:text-rose-300 hover:border-rose-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 font-medium text-sm border border-slate-700 transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 fill-current" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2" /></svg>
            <span>Detener</span>
          </button>

          {showMp3Button && (
            <button
              type="button"
              disabled={isRecordingMp3 || isEncodingMp3}
              onClick={onOpenMp3Modal}
              title="Muestra la guía para capturar el audio del sistema y guardarlo en MP3"
              className="px-4 py-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm shadow-lg shadow-emerald-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" x2="12" y1="15" y2="3" />
              </svg>
              <span>{isEncodingMp3 ? 'Codificando...' : isRecordingMp3 ? 'Grabando...' : 'Guardar MP3'}</span>
            </button>
          )}
        </div>

        <div className="lg:col-span-3 bg-slate-950/60 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Velocidad</span>
            <button
              type="button"
              title="Restablecer a 1.0x"
              onClick={() => onChangeRate(1.0)}
              className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 transition cursor-pointer"
            >
              {rate.toFixed(1)}x
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" title="Disminuir velocidad (-0.1x)" onClick={() => onChangeRate(rate - 0.1)} className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center justify-center border border-slate-700 transition cursor-pointer">
              −
            </button>
            <input type="range" min="0.5" max="2.5" step="0.1" value={rate} onChange={(e) => onChangeRate(parseFloat(e.target.value))} className="flex-1 h-1.5 bg-slate-700 rounded-lg cursor-pointer" />
            <button type="button" title="Aumentar velocidad (+0.1x)" onClick={() => onChangeRate(rate + 0.1)} className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center justify-center border border-slate-700 transition cursor-pointer">
              +
            </button>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col gap-1.5">
          <label htmlFor="voiceSelect" className="text-xs font-medium text-slate-400">Voz (lectura en vivo y MP3)</label>
          <select
            id="voiceSelect"
            value={voiceName}
            onFocus={onRefreshVoices}
            onTouchStart={onRefreshVoices}
            onChange={(e) => onChangeVoice(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 text-slate-200 text-sm rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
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
        </div>
      </div>

      <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <label htmlFor="pdfFileInput" className="text-xs font-semibold text-slate-300">Cargar archivo PDF local</label>
          <span className="text-[11px] text-slate-500">
            Selecciona un PDF descargado o arrástralo directamente al área del editor para escucharlo.
          </span>
        </div>
        <input
          id="pdfFileInput"
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSelectPdfFile(file);
            e.target.value = '';
          }}
          className="sm:max-w-sm w-full text-xs text-slate-300 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/25 file:text-indigo-200 hover:file:bg-indigo-600/40 file:cursor-pointer cursor-pointer"
        />
      </div>
    </section>
  );
}
