import { useCallback, useEffect, useRef, useState } from 'react';
import BooksCatalog from './components/BooksCatalog';
import CaptureGuideModal from './components/CaptureGuideModal';
import ControlsPanel from './components/ControlsPanel';
import EditorPanel from './components/EditorPanel';
import Navbar from './components/Navbar';
import {
  DEFAULT_CHUNK_CHARS,
  DEFAULT_FONT_SIZE,
  MAX_CHUNK_CHARS,
  MAX_FONT_SIZE,
  MIN_CHUNK_CHARS,
  MIN_FONT_SIZE,
  STORAGE_KEY,
} from './config/constants';
import { useMp3Capture } from './hooks/useMp3Capture';
import { useSpeechEngine } from './hooks/useSpeechEngine';
import { extractTextFromPdfFile } from './services/pdfService';
import { fetchBookTextByUrl } from './services/txtRepoService';
import { cleanTextForTTS, isWindowsOS } from './utils/textUtils';

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const initial = loadSavedState() || {};
  const [activeView, setActiveView] = useState('reader');
  const [text, setText] = useState(typeof initial.text === 'string' ? initial.text : '');
  const [fontSize, setFontSize] = useState(
    typeof initial.fontSize === 'number' ? Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, initial.fontSize)) : DEFAULT_FONT_SIZE
  );
  const [rate, setRate] = useState(
    typeof initial.rate === 'number' ? Math.min(2.5, Math.max(0.5, parseFloat(initial.rate.toFixed(1)))) : 1.0
  );
  const [chunkMaxChars, setChunkMaxChars] = useState(() => {
    const val = typeof initial.chunkMaxChars === 'number' ? initial.chunkMaxChars : initial.maxCharsLimit;
    return typeof val === 'number' ? Math.min(MAX_CHUNK_CHARS, Math.max(MIN_CHUNK_CHARS, Math.round(val / 10) * 10)) : DEFAULT_CHUNK_CHARS;
  });
  const [voiceName, setVoiceName] = useState(typeof initial.voiceName === 'string' ? initial.voiceName : '');
  const [autoScroll, setAutoScroll] = useState(true);
  const [isCaptureModalOpen, setIsCaptureModalOpen] = useState(false);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [isDownloadingTxt, setIsDownloadingTxt] = useState(false);
  const [highlightChunk, setHighlightChunk] = useState(null);
  const [highlightWord, setHighlightWord] = useState(null);

  const textareaRef = useRef(null);
  const pauseBtnRef = useRef(null);
  const pendingFocusPauseRef = useRef(false);
  const textRef = useRef(text);
  const stateRef = useRef({ fontSize, rate, chunkMaxChars, voiceName });

  useEffect(() => { textRef.current = text; }, [text]);
  useEffect(() => { stateRef.current = { fontSize, rate, chunkMaxChars, voiceName }; }, [fontSize, rate, chunkMaxChars, voiceName]);

  const handleChangeView = useCallback((view) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleHighlightChange = useCallback((chunk, word) => {
    setHighlightChunk(chunk);
    setHighlightWord(word);
  }, []);

  const mp3Ref = useRef(null);
  const engineRef = useRef(null);

  const saveState = useCallback(() => {
    try {
      const eng = engineRef.current;
      const curText = textRef.current;
      const cursorPos = eng ? Math.max(0, Math.min(curText.length, eng.pendingCursorPosRef.current)) : 0;
      const lastReadOffset = eng ? Math.max(0, Math.min(curText.length, eng.lastReadOffsetRef.current)) : 0;
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...stateRef.current,
          text: curText,
          cursorPos,
          lastReadOffset,
          hasValidCursor: Boolean(eng?.hasValidCursorRef.current) || cursorPos > 0,
        })
      );
    } catch {}
  }, []);

  const isRecordingProxyRef = useRef(false);
  const isPausedProxyRef = useRef(false);

  const engine = useSpeechEngine({
    textRef,
    chunkMaxChars,
    rate,
    voiceName,
    onSaveState: saveState,
    onSetVoiceName: setVoiceName,
    onHighlightChange: handleHighlightChange,
    isRecordingRef: isRecordingProxyRef,
    onChunkCompleteAll: (totalChunks) => {
      if (mp3Ref.current?.isRecordingRef.current) {
        setTimeout(() => mp3Ref.current.finishAndExportCapturedMp3(true), 300);
      } else {
        engineRef.current?.setChunkIndicator(`Lectura completada (${totalChunks} bloques)`);
      }
    },
  });
  engineRef.current = engine;

  const mp3 = useMp3Capture({
    voiceName,
    isPausedRef: isPausedProxyRef,
    onStatusMessage: (msg) => engine.setChunkIndicator(msg),
  });
  mp3Ref.current = mp3;

  useEffect(() => { isRecordingProxyRef.current = mp3.isRecordingMp3; }, [mp3.isRecordingMp3]);
  useEffect(() => { isPausedProxyRef.current = engine.isPaused; }, [engine.isPaused]);

  const requestPauseFocus = useCallback(() => {
    pendingFocusPauseRef.current = true;
    if (engineRef.current?.isPlaying) {
      requestAnimationFrame(() => {
        if (pauseBtnRef.current && !pauseBtnRef.current.disabled) {
          pendingFocusPauseRef.current = false;
          pauseBtnRef.current.focus();
        }
      });
    }
  }, []);

  useEffect(() => {
    const rawCursor = typeof initial.cursorPos === 'number' ? initial.cursorPos : 0;
    const rawOffset = typeof initial.lastReadOffset === 'number' ? initial.lastReadOffset : 0;
    const chosen = Math.max(0, Math.min(text.length, rawCursor > 0 ? rawCursor : rawOffset));
    engine.pendingCursorPosRef.current = chosen;
    engine.lastReadOffsetRef.current = rawOffset > 0 ? Math.min(text.length, rawOffset) : chosen;
    engine.hasValidCursorRef.current = Boolean(initial.hasValidCursor) || chosen > 0;
    if (chosen > 0) textareaRef.current?.setSelectionRange(chosen, chosen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveState();
  }, [fontSize, rate, chunkMaxChars, voiceName, saveState]);

  const handleCursorSync = useCallback((pos) => {
    if (typeof pos !== 'number') return;
    const safe = Math.max(0, Math.min(textRef.current.length, pos));
    engine.pendingCursorPosRef.current = safe;
    engine.lastReadOffsetRef.current = safe;
    if (safe > 0) engine.hasValidCursorRef.current = true;
    saveState();
  }, [engine, saveState]);

  const handleTextChange = useCallback((nextText, nextCursor = null) => {
    setText(nextText);
    textRef.current = nextText;
    if (typeof nextCursor === 'number') {
      const safe = Math.max(0, Math.min(nextText.length, nextCursor));
      engine.pendingCursorPosRef.current = safe;
      engine.lastReadOffsetRef.current = safe;
      engine.hasValidCursorRef.current = true;
    }
    if (engine.isPlayingRef.current) {
      engine.stopSpeech(false);
    } else {
      engine.clearHighlight();
    }
    saveState();
  }, [engine, saveState]);

  const handleStartFromCursor = useCallback((cursorOverride = null) => {
    if (engine.startSpeech(null, textRef.current, cursorOverride)) {
      requestPauseFocus();
    } else {
      textareaRef.current?.focus();
    }
  }, [engine, requestPauseFocus]);

  const handleStop = useCallback(() => {
    engine.stopSpeech(true, mp3.finishAndExportCapturedMp3);
  }, [engine, mp3]);

  const handlePdfFile = useCallback(async (file) => {
    if (!file || isExtractingPdf) return;
    setIsExtractingPdf(true);
    setActiveView('reader');
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    engine.clearHighlight();
    engine.setChunkIndicator(`Leyendo PDF: ${file.name}`);

    try {
      const raw = await extractTextFromPdfFile(file);
      const cleaned = cleanTextForTTS(raw);
      if (!cleaned.trim()) {
        engine.setChunkIndicator('Sin cola activa');
        alert(`No se encontró texto seleccionable en "${file.name}" (puede ser un documento escaneado o solo imágenes).`);
        return;
      }
      setText(cleaned);
      textRef.current = cleaned;
      engine.pendingCursorPosRef.current = 0;
      engine.lastReadOffsetRef.current = 0;
      engine.hasValidCursorRef.current = false;
      requestAnimationFrame(() => textareaRef.current?.setSelectionRange(0, 0));
      saveState();
      if (engine.startSpeech(null, cleaned, 0)) requestPauseFocus();
    } catch (err) {
      console.error('Error al extraer PDF:', err);
      engine.setChunkIndicator('Error al leer PDF');
      alert(`No se pudo extraer el texto del PDF: ${err.message}`);
    } finally {
      setIsExtractingPdf(false);
    }
  }, [engine, isExtractingPdf, requestPauseFocus, saveState]);

  const handleDropPlainText = useCallback((droppedText) => {
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    engine.clearHighlight();
    const cleaned = cleanTextForTTS(droppedText);
    setText(cleaned);
    textRef.current = cleaned;
    engine.pendingCursorPosRef.current = 0;
    engine.lastReadOffsetRef.current = 0;
    engine.hasValidCursorRef.current = false;
    saveState();
    if (engine.startSpeech(null, cleaned, 0)) requestPauseFocus();
  }, [engine, requestPauseFocus, saveState]);

  const handleListenBookTxt = useCallback(async (book, sourceUrl) => {
    setIsDownloadingTxt(true);
    setActiveView('reader');
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    engine.clearHighlight();
    engine.setChunkIndicator(`Descargando "${book.title}"...`);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const rawTxt = await fetchBookTextByUrl(sourceUrl);
      const cleaned = cleanTextForTTS(rawTxt, { preserveFormatting: true });
      setText(cleaned);
      textRef.current = cleaned;
      engine.pendingCursorPosRef.current = 0;
      engine.lastReadOffsetRef.current = 0;
      engine.hasValidCursorRef.current = false;
      saveState();
      if (engine.startSpeech(null, cleaned, 0)) requestPauseFocus();
    } catch (err) {
      console.error('Error al cargar libro TXT:', err);
      engine.setChunkIndicator('Error al cargar libro');
      alert(`No se pudo cargar el texto de "${book.title}": ${err.message}`);
    } finally {
      setIsDownloadingTxt(false);
    }
  }, [engine, requestPauseFocus, saveState]);

  const handlePasteBtn = useCallback(async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const cleaned = cleanTextForTTS(clip);
      setText(cleaned);
      textRef.current = cleaned;
      engine.pendingCursorPosRef.current = 0;
      engine.lastReadOffsetRef.current = 0;
      engine.hasValidCursorRef.current = false;
      engine.clearHighlight();
      saveState();
    } catch {
      alert('No se pudo acceder al portapapeles. Usa Ctrl+V dentro del cuadro de texto.');
    }
  }, [engine, saveState]);

  const handleClearBtn = useCallback(() => {
    engine.stopSpeech(false);
    setText('');
    textRef.current = '';
    engine.pendingCursorPosRef.current = 0;
    engine.lastReadOffsetRef.current = 0;
    engine.hasValidCursorRef.current = false;
    saveState();
    textareaRef.current?.focus();
  }, [engine, saveState]);

  const handleClearPasteRead = useCallback(async () => {
    engine.stopSpeech(false);
    setText('');
    textRef.current = '';
    engine.pendingCursorPosRef.current = 0;
    engine.lastReadOffsetRef.current = 0;
    engine.hasValidCursorRef.current = false;
    engine.clearHighlight();
    saveState();

    try {
      const clip = await navigator.clipboard.readText();
      const cleaned = cleanTextForTTS(clip);
      setText(cleaned);
      textRef.current = cleaned;
      saveState();
      if (cleaned.trim()) {
        if (engine.startSpeech(null, cleaned, 0)) requestPauseFocus();
      } else {
        textareaRef.current?.focus();
      }
    } catch {
      alert('No se pudo acceder al portapapeles. Usa Ctrl+V dentro del cuadro de texto.');
      textareaRef.current?.focus();
    }
  }, [engine, requestPauseFocus, saveState]);

  const handleOpenMp3Modal = useCallback(() => {
    if (!isWindowsOS()) return;
    if (!textRef.current.trim()) {
      textareaRef.current?.focus();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      alert('Tu navegador actual no soporta captura de audio de pantalla. Usa Chrome, Edge o Brave en computadora.');
      return;
    }
    if (!window.lamejs) {
      alert('El codificador MP3 aún se está cargando. Inténtalo de nuevo en un segundo.');
      return;
    }
    setIsCaptureModalOpen(true);
  }, []);

  const handleConfirmCapture = useCallback(async () => {
    setIsCaptureModalOpen(false);
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    await mp3.startCapture((action) => {
      if (action === 'start') {
        if (engine.startSpeech(null, textRef.current)) requestPauseFocus();
      } else if (action === 'stop') {
        engine.stopSpeech(true, mp3.finishAndExportCapturedMp3);
      }
    });
  }, [engine, mp3, requestPauseFocus]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && isCaptureModalOpen) {
        setIsCaptureModalOpen(false);
        return;
      }
      if (activeView !== 'reader') return;

      if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key === 'Enter') {
        if (isCaptureModalOpen) return;
        e.preventDefault();
        handleClearPasteRead();
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (isCaptureModalOpen) return;
        const tag = document.activeElement?.tagName?.toLowerCase() || '';
        if (tag === 'button' || tag === 'select' || tag === 'input') return;
        if (!engine.isPlayingRef.current && textRef.current.trim()) {
          e.preventDefault();
          handleStartFromCursor();
        }
      }
    };
    const onBeforeUnload = () => {
      saveState();
      engine.synth?.cancel();
      mp3.cleanupCaptureResources();
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [activeView, engine, handleClearPasteRead, handleStartFromCursor, isCaptureModalOpen, mp3, saveState]);

  useEffect(() => {
    if (engine.isPlaying && pendingFocusPauseRef.current && activeView === 'reader') {
      pendingFocusPauseRef.current = false;
      requestAnimationFrame(() => {
        if (pauseBtnRef.current && !pauseBtnRef.current.disabled) {
          pauseBtnRef.current.focus();
        }
      });
    }
  }, [activeView, engine.isPlaying]);

  const statusState = isDownloadingTxt
    ? 'downloading'
    : isExtractingPdf
      ? 'extracting'
      : mp3.isRecordingMp3
        ? 'recording'
        : engine.isPaused
          ? 'paused'
          : engine.isPlaying
            ? 'playing'
            : 'idle';

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        statusState={statusState}
        activeView={activeView}
        onChangeView={handleChangeView}
      />

      <main id="top" className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        <div className={activeView === 'reader' ? 'flex flex-col gap-6' : 'hidden'}>
          <EditorPanel
            text={text}
            onTextChange={handleTextChange}
            textareaRef={textareaRef}
            fontSize={fontSize}
            onChangeFontSize={(size) => setFontSize(Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size))))}
            chunkMaxChars={chunkMaxChars}
            onChangeChunkMaxChars={(val) => setChunkMaxChars(Math.min(MAX_CHUNK_CHARS, Math.max(MIN_CHUNK_CHARS, Math.round(val / 10) * 10)))}
            onCommitChunkMaxChars={(val) => {
              const clamped = Math.min(MAX_CHUNK_CHARS, Math.max(MIN_CHUNK_CHARS, Math.round(val / 10) * 10));
              setChunkMaxChars(clamped);
              engine.rebuildActiveQueue(clamped);
            }}
            autoScroll={autoScroll}
            onToggleAutoScroll={setAutoScroll}
            highlightChunk={highlightChunk}
            highlightWord={highlightWord}
            progress={engine.progress}
            chunkIndicator={engine.chunkIndicator}
            onPaste={handlePasteBtn}
            onClear={handleClearBtn}
            onClearPasteRead={handleClearPasteRead}
            onCursorSync={handleCursorSync}
            onEnterFromEditor={handleStartFromCursor}
            onDropPdfFile={handlePdfFile}
            onDropPlainText={handleDropPlainText}
            onStopIfPlaying={() => engine.isPlayingRef.current && engine.stopSpeech(false)}
            pendingCursorPosRef={engine.pendingCursorPosRef}
            hasValidCursorRef={engine.hasValidCursorRef}
          />

          <ControlsPanel
            pauseBtnRef={pauseBtnRef}
            isPlaying={engine.isPlaying}
            isPaused={engine.isPaused}
            isRecordingMp3={mp3.isRecordingMp3}
            isEncodingMp3={mp3.isEncodingMp3}
            rate={rate}
            onChangeRate={(newRate) => {
              const clamped = Math.min(2.5, Math.max(0.5, parseFloat(newRate.toFixed(1))));
              setRate(clamped);
              setTimeout(() => engine.restartCurrentChunk(), 0);
            }}
            voices={engine.voices}
            voiceName={voiceName}
            onChangeVoice={(v) => {
              setVoiceName(v);
              setTimeout(() => engine.restartCurrentChunk(), 0);
            }}
            onRefreshVoices={engine.populateVoices}
            onSpeak={() => handleStartFromCursor()}
            onTogglePause={engine.togglePause}
            onStop={handleStop}
            onOpenMp3Modal={handleOpenMp3Modal}
            onSelectPdfFile={handlePdfFile}
          />
        </div>

        <div className={activeView === 'books' ? 'block' : 'hidden'}>
          <BooksCatalog
            onListenBookTxt={handleListenBookTxt}
            onBackToReader={() => handleChangeView('reader')}
          />
        </div>
      </main>

      <CaptureGuideModal
        isOpen={isCaptureModalOpen}
        onClose={() => setIsCaptureModalOpen(false)}
        onConfirm={handleConfirmCapture}
      />
    </div>
  );
}
