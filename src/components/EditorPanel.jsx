import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CHUNK_CHARS, DEFAULT_FONT_SIZE, MAX_CHUNK_CHARS, MIN_CHUNK_CHARS } from '../config/constants';
import { getStartIndexFromCursor, splitTextIntoIndexedChunks } from '../utils/chunking';
import { formatCompletionLabel } from '../utils/progressUtils';
import { cleanTextForTTS, escapeHTML } from '../utils/textUtils';

export default function EditorPanel({
  mode = 'tts',
  onToggleMode,
  text,
  onTextChange,
  textareaRef,
  fontSize,
  onChangeFontSize,
  chunkMaxChars,
  onChangeChunkMaxChars,
  onCommitChunkMaxChars,
  autoScroll,
  onToggleAutoScroll,
  highlightChunk,
  highlightWord,
  progress,
  progressMetrics,
  chunkIndicator,
  onPaste,
  onClear,
  onClearPasteRead,
  onCursorSync,
  onEnterFromEditor,
  onDropPdfFile,
  onDropPlainText,
  onStopIfPlaying,
  pendingCursorPosRef,
  hasValidCursorRef,
  controlsRow,
  isSttSupported = true,
  isListening = false,
  interimTranscript = '',
  sttError = '',
  copiedNotice = false,
  recordBtnRef,
  onToggleListening,
  onCopyText,
  hasGoogleSession = false,
  syncStatus = 'signed_out',
  syncMessage = '',
  hasUnsyncedChanges = false,
  onManualSync,
}) {
  const isSttMode = mode === 'stt';
  const backdropRef = useRef(null);
  const dragCounterRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const syncBadge = useMemo(() => {
    if (!hasGoogleSession) {
      return {
        dot: 'bg-slate-500',
        text: 'Sin sesión en nube',
        btnText: 'Guardar progreso',
        disabled: true,
      };
    }
    if (syncStatus === 'syncing') {
      return {
        dot: 'bg-indigo-400 animate-pulse',
        text: syncMessage || 'Guardando...',
        btnText: 'Guardando...',
        disabled: true,
      };
    }
    if (hasUnsyncedChanges) {
      return {
        dot: 'bg-amber-400',
        text: 'Progreso sin guardar',
        btnText: 'Guardar progreso',
        disabled: false,
      };
    }
    if (syncStatus === 'error') {
      return {
        dot: 'bg-rose-500',
        text: syncMessage || 'Error al guardar',
        btnText: 'Reintentar',
        disabled: false,
      };
    }
    return {
      dot: 'bg-emerald-400',
      text: syncMessage || 'Sincronizado',
      btnText: 'Guardar progreso',
      disabled: false,
    };
  }, [hasGoogleSession, syncStatus, syncMessage, hasUnsyncedChanges]);

  const highlightHtml = useMemo(() => {
    if (!highlightChunk) return '';
    const cStart = Math.max(0, Math.min(text.length, highlightChunk.start));
    const cEnd = Math.max(cStart, Math.min(text.length, highlightChunk.end));

    let chunkHtml;
    if (highlightWord && highlightWord.end > highlightWord.start) {
      const wStart = Math.max(cStart, Math.min(cEnd, highlightWord.start));
      const wEnd = Math.max(wStart, Math.min(cEnd, highlightWord.end));
      chunkHtml =
        `${escapeHTML(text.slice(cStart, wStart))}` +
        `<mark id="activeWordMark" class="active-word-mark">${escapeHTML(text.slice(wStart, wEnd))}</mark>` +
        `${escapeHTML(text.slice(wEnd, cEnd))}`;
    } else {
      chunkHtml = escapeHTML(text.slice(cStart, cEnd));
    }

    return `${escapeHTML(text.slice(0, cStart))}<mark id="activeMark" class="active-chunk-mark">${chunkHtml}</mark>${escapeHTML(text.slice(cEnd))}\n`;
  }, [text, highlightChunk, highlightWord]);

  useEffect(() => {
    if (!autoScroll || !highlightChunk || !textareaRef.current || !backdropRef.current) return;
    const focusEl = backdropRef.current.querySelector('#activeWordMark') || backdropRef.current.querySelector('#activeMark');
    if (!focusEl) return;
    const targetTop = Math.max(0, focusEl.offsetTop - textareaRef.current.clientHeight / 2 + focusEl.offsetHeight / 2);
    textareaRef.current.scrollTo({ top: targetTop, behavior: 'auto' });
    backdropRef.current.scrollTo({ top: targetTop, behavior: 'auto' });
  }, [autoScroll, highlightChunk, highlightWord, fontSize, textareaRef]);

  const wordCount = useMemo(() => (text.trim() ? text.trim().split(/\s+/).length : 0), [text]);
  const blocksPreview = useMemo(() => {
    if (!text.length) return 0;
    const startPos = getStartIndexFromCursor(text, pendingCursorPosRef.current, hasValidCursorRef.current);
    return splitTextIntoIndexedChunks(text, startPos, chunkMaxChars).length;
  }, [text, chunkMaxChars, pendingCursorPosRef, hasValidCursorRef]);

  const completedSet = useMemo(
    () => new Set(progressMetrics?.completedSegments || []),
    [progressMetrics?.completedSegments]
  );

  const totalSegments = progressMetrics?.totalSegments || 0;
  const currentBlockIdx = progressMetrics?.currentBlock ?? 0;
  const pct = progressMetrics?.percent ?? Math.round(progress || 0);
  const completedBlocks = progressMetrics?.completedBlocks ?? 0;
  const remainingBlocks = progressMetrics?.remainingBlocks ?? Math.max(0, totalSegments - completedBlocks);
  const hasActiveBook = Boolean(progressMetrics?.hasActiveBook);
  const isCompletedNow = Boolean(progressMetrics?.isCompletedNow);
  const isBookCompleted = hasActiveBook && isCompletedNow;
  const completedCount = hasActiveBook ? (progressMetrics?.completedCount || 0) : 0;

  const handleScroll = () => {
    if (!textareaRef.current || !backdropRef.current) return;
    backdropRef.current.scrollTop = textareaRef.current.scrollTop;
    backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
  };

  const handlePasteInside = (e) => {
    const pastedText = e.clipboardData?.getData('text');
    if (!pastedText) return;
    e.preventDefault();
    onStopIfPlaying?.();
    const cleaned = cleanTextForTTS(pastedText);
    const el = textareaRef.current;
    const start = typeof el?.selectionStart === 'number' ? el.selectionStart : pendingCursorPosRef.current;
    const end = typeof el?.selectionEnd === 'number' ? el.selectionEnd : start;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsLead = before.length > 0 && !/\s$/.test(before) && !/^[.,!?;:…)]/.test(cleaned);
    const needsTrail = after.length > 0 && !/^\s/.test(after) && !/[([{]$/.test(cleaned);
    const finalInsert = `${needsLead ? ' ' : ''}${cleaned}${needsTrail ? ' ' : ''}`;
    const nextText = before + finalInsert + after;
    const nextCursor = start + finalInsert.length;
    onTextChange(nextText, nextCursor);
    requestAnimationFrame(() => el?.setSelectionRange(nextCursor, nextCursor));
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    dragCounterRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0 && !e.currentTarget.contains(e.relatedTarget)) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);

    const files = Array.from(e.dataTransfer?.files || []);
    const pdfFile = files.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
    if (pdfFile) {
      await onDropPdfFile?.(pdfFile);
      return;
    }
    if (files.length > 0) {
      alert('Por favor arrastra un archivo en formato PDF (.pdf).');
      return;
    }
    const droppedText = e.dataTransfer?.getData('text/plain') || e.dataTransfer?.getData('text');
    if (droppedText?.trim()) {
      onDropPlainText?.(droppedText);
    }
  };

  const fontSizeStyle = { fontSize: `${fontSize}px` };

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl flex flex-col overflow-hidden">
      <div className="border-b border-slate-800 bg-slate-900/50">
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Modo de voz"
            className="relative inline-grid grid-cols-2 items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-700/80 select-none shrink-0"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-md transition-transform duration-200 ease-out shadow-sm ${
                isSttMode
                  ? isListening
                    ? 'translate-x-full bg-rose-600'
                    : 'translate-x-full bg-emerald-600'
                  : 'translate-x-0 bg-indigo-600'
              }`}
            />
            <button
              type="button"
              role="tab"
              aria-selected={!isSttMode}
              onClick={() => isSttMode && onToggleMode()}
              className={`relative z-10 px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                !isSttMode ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Texto a voz</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSttMode}
              onClick={() => !isSttMode && onToggleMode()}
              className={`relative z-10 px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                isSttMode ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Voz a texto</span>
            </button>
          </div>

          <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-lg px-1.5 py-1 text-xs text-slate-300">
            <button type="button" title="Reducir tamaño de fuente" onClick={() => onChangeFontSize(fontSize - 2)} className="w-6 h-6 rounded hover:bg-slate-700 text-slate-200 font-semibold flex items-center justify-center transition cursor-pointer">
              A−
            </button>
            <button type="button" title={`Restablecer tamaño de fuente (${DEFAULT_FONT_SIZE}px)`} onClick={() => onChangeFontSize(DEFAULT_FONT_SIZE)} className="px-1.5 py-0.5 rounded hover:bg-slate-700 text-indigo-300 font-mono text-[11px] transition cursor-pointer">
              {fontSize}px
            </button>
            <button type="button" title="Aumentar tamaño de fuente" onClick={() => onChangeFontSize(fontSize + 2)} className="w-6 h-6 rounded hover:bg-slate-700 text-slate-200 font-semibold flex items-center justify-center transition cursor-pointer">
              A+
            </button>
          </div>

          {!isSttMode && (
            <label className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={autoScroll} onChange={(e) => onToggleAutoScroll(e.target.checked)} className="accent-indigo-500 rounded cursor-pointer" />
              <span>Auto-scroll</span>
            </label>
          )}
          <button type="button" onClick={onPaste} className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer">
            Pegar
          </button>
          <button type="button" onClick={onClear} className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-800/60 text-slate-300 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer">
            Limpiar
          </button>
          {isSttMode ? (
            <button
              type="button"
              onClick={onCopyText}
              disabled={!text.trim()}
              className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 disabled:opacity-40 disabled:pointer-events-none text-indigo-200 border border-indigo-500/40 transition flex items-center gap-1.5 cursor-pointer"
            >
              {copiedNotice ? 'Texto copiado' : 'Copiar'}
            </button>
          ) : (
            <button type="button" onClick={onClearPasteRead} title="Limpiar, pegar del portapapeles, leer y enfocar pausa/reanudar (Ctrl+Shift+Enter)" className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 transition flex items-center gap-1.5 cursor-pointer">
              Limpiar, pegar y leer
            </button>
          )}

            <button
              type="button"
              onClick={() => setShowShortcuts((prev) => !prev)}
              aria-expanded={showShortcuts}
              aria-controls="keyboard-shortcuts-panel"
              title={showShortcuts ? 'Ocultar atajos de teclado' : 'Mostrar atajos de teclado'}
              className={`text-xs px-3 py-1.5 rounded-lg border transition flex items-center gap-1.5 cursor-pointer select-none ms-auto ${
                showShortcuts
                  ? 'bg-indigo-600/25 text-indigo-100 border-indigo-500/50 shadow-sm shadow-indigo-950/50'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" ry="2" />
                <line x1="6" y1="8" x2="6.01" y2="8" />
                <line x1="10" y1="8" x2="10.01" y2="8" />
                <line x1="14" y1="8" x2="14.01" y2="8" />
                <line x1="18" y1="8" x2="18.01" y2="8" />
                <line x1="8" y1="12" x2="8.01" y2="12" />
                <line x1="12" y1="12" x2="12.01" y2="12" />
                <line x1="16" y1="12" x2="16.01" y2="12" />
                <line x1="7" y1="16" x2="17" y2="16" />
              </svg>
              <span>Atajos</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${showShortcuts ? 'rotate-180 text-indigo-300' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            <div className="flex flex-wrap items-center gap-1.5 bg-slate-800/90 border border-slate-700 rounded-lg px-2.5 py-1 text-xs">
              <span className={`w-2 h-2 rounded-full shrink-0 ${syncBadge.dot}`} />
              <span className="text-slate-200 font-medium">{syncBadge.text}</span>
              <button
                type="button"
                onClick={onManualSync}
                disabled={syncBadge.disabled}
                className="ml-1 px-2 py-0.5 rounded bg-indigo-600/25 hover:bg-indigo-600/40 disabled:opacity-40 disabled:pointer-events-none text-indigo-200 border border-indigo-500/40 font-semibold transition cursor-pointer"
              >
                {syncBadge.btnText}
              </button>
            </div>
          </div>
        </div>

        {showShortcuts && (
          <div
            id="keyboard-shortcuts-panel"
            className="px-4 py-2.5 border-t border-slate-800/80 bg-slate-950/60"
          >
            {isSttMode ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-300">Iniciar o detener dictado y copiar</span>
                  <kbd className="px-2 py-0.5 bg-slate-800 border border-indigo-500/30 rounded text-indigo-300 font-mono text-[11px] whitespace-nowrap">Enter</kbd>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400">Salto de línea</span>
                  <kbd className="px-2 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono text-[11px] whitespace-nowrap">Shift + Enter</kbd>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400">Leer desde cursor</span>
                  <kbd className="px-2 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono text-[11px] whitespace-nowrap">Enter</kbd>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400">Salto de línea</span>
                  <kbd className="px-2 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono text-[11px] whitespace-nowrap">Shift + Enter</kbd>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-300">Limpiar, pegar y leer</span>
                  <kbd className="px-2 py-0.5 bg-slate-800 border border-indigo-500/30 rounded text-indigo-300 font-mono text-[11px] whitespace-nowrap">Ctrl + Shift + Enter</kbd>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-300">Pausar o reanudar al leer</span>
                  <kbd className="px-2 py-0.5 bg-slate-800 border border-indigo-500/30 rounded text-indigo-300 font-mono text-[11px] whitespace-nowrap">Enter / Espacio</kbd>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {isSttMode && !isSttSupported && (
        <div
          role="alert"
          className="px-4 py-2.5 bg-amber-950/50 border-b border-amber-500/40 text-amber-200 text-xs flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
          <span>
            Tu navegador no soporta el reconocimiento de voz (Web Speech API). Para dictar por voz, usa Google Chrome, Microsoft Edge o Brave; mientras tanto puedes seguir escribiendo y guardando tu texto aquí.
          </span>
        </div>
      )}

      {isSttMode && sttError && isSttSupported && (
        <div
          role="alert"
          className="px-4 py-2 bg-rose-950/50 border-b border-rose-500/40 text-rose-200 text-xs flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
          <span>{sttError}</span>
        </div>
      )}

      <div
        onDragEnter={isSttMode ? undefined : handleDragEnter}
        onDragOver={isSttMode ? undefined : handleDragOver}
        onDragLeave={isSttMode ? undefined : handleDragLeave}
        onDrop={isSttMode ? undefined : handleDrop}
        className={`relative flex-1 min-h-[340px] sm:min-h-[390px] bg-slate-900/40 transition-colors ${
          isSttMode && isListening ? 'ring-2 ring-inset ring-rose-500/60' : ''
        }`}
      >
        {!isSttMode && (
          <div
            ref={backdropRef}
            aria-hidden="true"
            style={fontSizeStyle}
            className="editor-metrics absolute inset-0 overflow-y-auto pointer-events-none text-transparent select-none"
            dangerouslySetInnerHTML={{ __html: highlightHtml }}
          />
        )}

        <textarea
          ref={textareaRef}
          value={text}
          style={fontSizeStyle}
          onChange={(e) => onTextChange(e.target.value, e.target.selectionStart)}
          onPaste={handlePasteInside}
          onScroll={handleScroll}
          onClick={(e) => onCursorSync(e.target.selectionStart)}
          onKeyUp={(e) => onCursorSync(e.target.selectionStart)}
          onSelect={(e) => onCursorSync(e.target.selectionStart)}
          onFocus={(e) => onCursorSync(e.target.selectionStart)}
          onBlur={(e) => onCursorSync(e.target.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
              e.preventDefault();
              e.stopPropagation();
              if (!e.repeat) {
                onEnterFromEditor(e.target.selectionStart);
              }
            }
          }}
          className="editor-metrics relative w-full h-full min-h-[340px] sm:min-h-[390px] bg-transparent text-slate-100 placeholder-slate-500 resize-none focus:outline-none overflow-y-auto"
          placeholder={
            isSttMode
              ? 'Presiona Enter (o el botón Grabar) para dictar en español. Presiona Enter nuevamente para detener y copiar el texto al portapapeles...'
              : 'Escribe o pega aquí un texto, o arrastra un archivo PDF aquí para leerlo automáticamente. Haz clic en cualquier palabra para empezar a leer desde allí...'
          }
        />

        {!isSttMode && isDragging && (
          <div className="flex absolute inset-0 z-20 pointer-events-none bg-indigo-950/75 border-2 border-dashed border-indigo-400 backdrop-blur-[2px] flex-col items-center justify-center gap-2 text-center p-6">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/50 flex items-center justify-center text-indigo-300">
              <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="12" y1="18" x2="12" y2="12" />
                <polyline points="9 15 12 12 15 15" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-indigo-100">Suelta el PDF aquí para extraer el texto y leerlo</p>
            <p className="text-xs text-indigo-300/80">El procesamiento se realiza de forma local en tu navegador</p>
          </div>
        )}
      </div>

      {isSttMode ? (
        <>
          {isListening && interimTranscript && (
            <div className="px-4 py-2 bg-rose-950/25 border-t border-rose-500/30 text-xs text-rose-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="italic truncate">{interimTranscript}</span>
            </div>
          )}

          <div className="px-4 py-2.5 bg-slate-900/90 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={recordBtnRef}
                type="button"
                disabled={!isSttSupported}
                onClick={onToggleListening}
                className={`px-3 py-1.5 rounded-lg font-semibold text-xs border transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                  isListening
                    ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400/60 shadow-sm shadow-rose-900/50'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400/50 shadow-sm shadow-indigo-900/50'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isListening ? 'bg-white animate-ping' : 'bg-white/90'}`} />
                <span>{isListening ? 'Detener y copiar' : 'Grabar voz'}</span>
              </button>

              {isListening ? (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-200 font-medium"
                >
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  <span>Grabando... Presiona Enter para detener</span>
                </span>
              ) : copiedNotice ? (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold"
                >
                  <span>✓ Texto copiado</span>
                </span>
              ) : isSttSupported ? (
                <span className="text-slate-400">
                  Idioma: <strong className="text-slate-200 font-medium">es-ES</strong> • Presiona{' '}
                  <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono text-[10px]">Enter</kbd> para grabar
                </span>
              ) : (
                <span className="text-amber-300">Reconocimiento de voz no disponible</span>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>
                <strong className="text-slate-200 font-medium tabular-nums">{text.length.toLocaleString('es-ES')}</strong> car.
              </span>
              <span className="text-slate-600">•</span>
              <span>
                <strong className="text-slate-200 font-medium tabular-nums">{wordCount.toLocaleString('es-ES')}</strong> palabras
              </span>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Barra unificada: controles de lectura + voz + PDF + máx. caracteres por bloque */}
          <div className="px-3 py-2 bg-slate-900/90 border-t border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-2 text-xs">
            <div className="flex flex-1 min-w-0 items-center">
              {controlsRow}
            </div>

            <span className="hidden lg:inline-block h-5 w-px bg-slate-700/80 mx-1 shrink-0" />

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 lg:gap-2 shrink-0">
              <label htmlFor="maxCharsSlider" className="font-medium text-slate-400 whitespace-nowrap">
                Bloque:
              </label>
              <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[11px] whitespace-nowrap">
                {chunkMaxChars}
              </span>
              <input
                id="maxCharsSlider"
                type="range"
                min={MIN_CHUNK_CHARS}
                max={MAX_CHUNK_CHARS}
                step={10}
                value={chunkMaxChars}
                title={`Máx. caracteres por bloque: ${chunkMaxChars}`}
                onChange={(e) => onChangeChunkMaxChars(parseInt(e.target.value, 10))}
                onMouseUp={(e) => onCommitChunkMaxChars(parseInt(e.target.value, 10))}
                onTouchEnd={(e) => onCommitChunkMaxChars(parseInt(e.target.value, 10))}
                className="w-24 sm:w-28 lg:w-24 xl:w-32 h-1.5 bg-slate-700 rounded-lg cursor-pointer accent-indigo-500 shrink-0"
              />
              <button
                type="button"
                title="Restablecer límite por bloque a 600 caracteres"
                onClick={() => onCommitChunkMaxChars(DEFAULT_CHUNK_CHARS)}
                className="px-1.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-medium transition cursor-pointer shrink-0"
              >
                600
              </button>
            </div>
          </div>

          {/* Panel unificado de progreso, métricas y estado de lectura */}
          <div
            className={`px-5 py-3 border-t flex flex-col gap-2.5 ${
              isBookCompleted
                ? 'bg-amber-950/35 border-amber-400/50'
                : 'bg-slate-950/80 border-slate-800'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`text-2xl sm:text-3xl font-extrabold tabular-nums leading-none ${
                    isBookCompleted ? 'text-amber-300' : 'text-emerald-400'
                  }`}
                >
                  {pct}%
                </span>
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">
                      {isBookCompleted
                        ? '★ Libro completado al 100%'
                        : isCompletedNow
                          ? 'Lectura finalizada'
                          : hasActiveBook
                            ? 'Progreso real de lectura'
                            : 'Progreso del texto'}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                        isBookCompleted
                          ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                          : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300'
                      }`}
                    >
                      {chunkIndicator}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300">
                    <span>
                      {totalSegments > 0
                        ? `Bloque ${currentBlockIdx + 1}/${totalSegments} • Completados: ${completedBlocks} • Faltan: ${remainingBlocks}`
                        : 'Carga un libro o pega un texto para seguir tu progreso.'}
                    </span>
                    <span className="text-slate-600 hidden sm:inline">|</span>
                    <span className="text-slate-400">
                      <strong className="text-slate-200 font-medium tabular-nums">{text.length.toLocaleString('es-ES')}</strong> car.
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="text-slate-400">
                      <strong className="text-slate-200 font-medium tabular-nums">{wordCount.toLocaleString('es-ES')}</strong> palabras
                    </span>
                    {text.length > 0 && (
                      <>
                        <span className="text-slate-600">•</span>
                        <span className="text-indigo-300/90 tabular-nums">
                          {blocksPreview} bloque(s) desde cursor (máx. {chunkMaxChars} car.)
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${isBookCompleted ? 'bg-amber-400' : 'bg-emerald-500'}`} />
                  <span>Completado</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400" />
                  <span>Actual</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-700" />
                  <span>Pendiente</span>
                </span>
                {completedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 font-bold">
                    ★ {formatCompletionLabel(completedCount)}
                  </span>
                )}
              </div>
            </div>

            {/* Barra segmentada */}
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progreso de lectura: ${pct}%`}
              className="w-full h-3 rounded-lg bg-slate-900 border border-slate-700/80 p-0.5 flex items-stretch gap-[1px] overflow-hidden"
            >
              {totalSegments > 0 ? (
                Array.from({ length: totalSegments }, (_, idx) => {
                  const isDone = completedSet.has(idx);
                  const isCurrent = idx === currentBlockIdx;
                  let colorClass = 'bg-slate-800';
                  if (isBookCompleted) {
                    colorClass = isCurrent ? 'bg-amber-200 ring-1 ring-white/70' : 'bg-amber-400';
                  } else if (isCompletedNow) {
                    colorClass = 'bg-emerald-500';
                  } else if (isCurrent) {
                    colorClass = 'bg-indigo-400 animate-pulse';
                  } else if (isDone) {
                    colorClass = 'bg-emerald-500';
                  }
                  return (
                    <div
                      key={idx}
                      title={`Bloque ${idx + 1} de ${totalSegments} (${
                        isCompletedNow || isDone ? 'Completado' : isCurrent ? 'En lectura' : 'Pendiente'
                      })`}
                      className={`flex-1 h-full rounded-[2px] transition-colors duration-200 ${colorClass}`}
                    />
                  );
                })
              ) : (
                <div className="w-full h-full rounded bg-slate-800/80" />
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
