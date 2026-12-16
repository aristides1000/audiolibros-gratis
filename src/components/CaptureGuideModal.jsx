import React, { useEffect, useRef } from 'react';

export default function CaptureGuideModal({ isOpen, onClose, onConfirm }) {
  const confirmBtnRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      confirmBtnRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="captureModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 shadow-2xl flex flex-col gap-5 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            </div>
            <div>
              <h2 id="captureModalTitle" className="text-base sm:text-lg font-bold text-white">Cómo guardar el audio en MP3</h2>
              <p className="text-xs text-slate-400">Sigue estos 3 pasos en la ventana que abrirá tu navegador</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer" aria-label="Cerrar">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-4 text-sm">
          <div className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
            <div className="w-full">
              <p className="font-semibold text-slate-100">Elige la pestaña <span className="text-indigo-400">«Toda la pantalla»</span> (<em className="text-slate-300">Entire Screen</em>)</p>
              <p className="text-xs text-slate-400 mt-0.5">En la parte superior de la ventana emergente del navegador verás 3 pestañas; haz clic en la tercera y selecciona tu monitor:</p>
              <div className="mt-2 grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800 text-[11px] text-center">
                <span className="py-1 text-slate-500">Pestaña</span>
                <span className="py-1 text-slate-500">Ventana</span>
                <span className="py-1 rounded bg-indigo-600/30 border border-indigo-500/60 text-indigo-200 font-semibold">Toda la pantalla ✓</span>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
            <div className="w-full">
              <p className="font-semibold text-emerald-300">Activa el interruptor de audio del sistema</p>
              <p className="text-xs text-slate-400 mt-0.5">En la esquina inferior izquierda de esa ventana, enciende la opción para incluir el sonido del equipo (necesario para que el MP3 no quede en silencio):</p>
              <div className="mt-2 px-3 py-2 rounded-lg bg-slate-900 border border-emerald-500/50 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-200 font-medium">Compartir también el audio del sistema <span className="text-slate-400">(Also share system audio)</span></span>
                <span className="w-9 h-5 rounded-full bg-emerald-500 relative inline-flex items-center px-0.5 shrink-0">
                  <span className="w-4 h-4 rounded-full bg-white translate-x-4 transition" />
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
            <div>
              <p className="font-semibold text-slate-100">Haz clic en <span className="text-indigo-400">«Compartir»</span> (<em className="text-slate-300">Share</em>)</p>
              <p className="text-xs text-slate-400 mt-0.5">La lectura iniciará automáticamente desde la posición del cursor. Al terminar (o si pulsas <strong>Detener</strong>), se descargará el archivo <strong>.mp3</strong> y se cerrará la captura.</p>
            </div>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/30 border border-amber-800/40 text-xs text-amber-200/90 leading-relaxed">
          <strong>Nota:</strong> Funciona en navegadores de escritorio (Chrome, Edge, Brave, Opera en Windows, Linux y macOS). Mientras graba, evita reproducir otros sonidos en el equipo para que el MP3 salga limpio.
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium border border-slate-700 transition cursor-pointer">
            Cancelar
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg shadow-emerald-600/20 transition flex items-center gap-2 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 fill-current" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /></svg>
            <span>Confirmar e iniciar captura</span>
          </button>
        </div>
      </div>
    </div>
  );
}
