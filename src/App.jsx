import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useSpeechToText } from './hooks/useSpeechToText';
import { applySnapshotToLocalStorage } from './services/progressSyncService';
import { extractTextFromPdfFile } from './services/pdfService';
import { fetchBookTextByUrl } from './services/txtRepoService';
import {
  computeProgressMetrics,
  formatCompletionLabel,
  getBookProgressKey,
  getSegmentIndexForOffset,
  getSegmentsForRange,
  getTotalSegmentsForLength,
  loadAllBookProgress,
  saveBookProgressEntry,
} from './utils/progressUtils';
import { cleanTextForTTS, copyTextToClipboard, formatDictatedSpanish, isWindowsOS, joinDictatedText } from './utils/textUtils';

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
  const initialBook = initial.activeBook && initial.activeBook.title ? initial.activeBook : null;
  const initialText = typeof initial.text === 'string' ? initial.text : '';
  const initialProgressEntry = initialBook?.key ? loadAllBookProgress()[initialBook.key] : null;

  const [activeView, setActiveView] = useState('reader');
  const [mode, setMode] = useState('tts');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [activeBook, setActiveBook] = useState(initialBook);
  const [text, setText] = useState(initialText);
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
  const [justCompletedNotice, setJustCompletedNotice] = useState(false);
  const [progressVersion, setProgressVersion] = useState(0);

  const [googleSession, setGoogleSession] = useState(null);
  const [syncStatus, setSyncStatus] = useState('signed_out');
  const [syncMessage, setSyncMessage] = useState('');
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false);
  const [manualSyncSignal, setManualSyncSignal] = useState(0);

  const handleSyncStatusChange = useCallback(({ status, message }) => {
    setSyncStatus(status);
    setSyncMessage(message);
  }, []);

  const [completedSegments, setCompletedSegments] = useState(() =>
    Array.isArray(initialProgressEntry?.completedSegments)
      ? initialProgressEntry.completedSegments
      : Array.isArray(initial.completedSegments)
        ? initial.completedSegments
        : []
  );
  const [completedCount, setCompletedCount] = useState(() =>
    Math.max(0, Number(initialProgressEntry?.completedCount ?? initial.completedCount ?? 0))
  );
  const [activeCursorPos, setActiveCursorPos] = useState(() =>
    typeof initial.cursorPos === 'number' ? initial.cursorPos : 0
  );

  const textareaRef = useRef(null);
  const speakBtnRef = useRef(null);
  const recordBtnRef = useRef(null);
  const pauseBtnRef = useRef(null);
  const pendingFocusPauseRef = useRef(false);
  const textRef = useRef(text);
  const modeRef = useRef(mode);
  const baseTextBeforeDictationRef = useRef('');
  const suppressCopyOnStopRef = useRef(false);
  const copiedTimerRef = useRef(null);
  const activeBookRef = useRef(activeBook);
  const completedSegmentsRef = useRef(completedSegments);
  const completedCountRef = useRef(completedCount);
  const passAwardedRef = useRef(false);
  const stateRef = useRef({ fontSize, rate, chunkMaxChars, voiceName });
  const hasGoogleSessionRef = useRef(false);
  const isApplyingRemoteRef = useRef(false);
  const remoteSyncCooldownUntilRef = useRef(0);

  useEffect(() => { textRef.current = text; }, [text]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { activeBookRef.current = activeBook; }, [activeBook]);
  useEffect(() => { completedSegmentsRef.current = completedSegments; }, [completedSegments]);
  useEffect(() => { completedCountRef.current = completedCount; }, [completedCount]);
  useEffect(() => { stateRef.current = { fontSize, rate, chunkMaxChars, voiceName }; }, [fontSize, rate, chunkMaxChars, voiceName]);
  useEffect(() => { hasGoogleSessionRef.current = Boolean(googleSession?.accessToken); }, [googleSession]);

  useEffect(() => () => {
    if (copiedTimerRef.current !== null) {
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
  }, []);

  const handleChangeView = useCallback((view) => {
    setActiveView(view);
    if (view === 'books') {
      setProgressVersion((v) => v + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleHighlightChange = useCallback((chunk, word) => {
    setHighlightChunk(chunk);
    setHighlightWord(word);
    if (word && typeof word.start === 'number') {
      setActiveCursorPos(word.start);
    } else if (chunk && typeof chunk.start === 'number') {
      setActiveCursorPos(chunk.start);
    }
  }, []);

  const mp3Ref = useRef(null);
  const engineRef = useRef(null);

  const saveState = useCallback(() => {
    try {
      const eng = engineRef.current;
      const curText = textRef.current;
      const curBook = activeBookRef.current;
      const totalSegments = getTotalSegmentsForLength(curText.length);
      const cursorPos = eng ? Math.max(0, Math.min(curText.length, eng.pendingCursorPosRef.current)) : 0;
      const lastReadOffset = eng ? Math.max(0, Math.min(curText.length, eng.lastReadOffsetRef.current)) : 0;

      if (curBook?.key && curText.length > 0) {
        saveBookProgressEntry(curBook.key, {
          cursorPos,
          lastReadOffset,
          totalLength: curText.length,
          totalSegments,
          completedSegments: completedSegmentsRef.current,
          completedCount: completedCountRef.current,
        });
      }

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...stateRef.current,
          text: curText,
          activeBook: curBook,
          cursorPos,
          lastReadOffset,
          completedSegments: completedSegmentsRef.current,
          completedCount: completedCountRef.current,
          hasValidCursor: Boolean(eng?.hasValidCursorRef.current) || cursorPos > 0,
          updatedAt: Date.now(),
        })
      );

      if (
        hasGoogleSessionRef.current && !isApplyingRemoteRef.current &&
        Date.now() > remoteSyncCooldownUntilRef.current
      ) {
        setHasUnsyncedChanges(true);
      }
    } catch {}
  }, []);

  const handleChunkCompleted = useCallback((chunkObj) => {
    const curText = textRef.current;
    if (!curText.length || !chunkObj) return;

    const totalSegments = getTotalSegmentsForLength(curText.length);
    if (totalSegments <= 0) return;

    const newlyFinished = getSegmentsForRange(
      chunkObj.start,
      chunkObj.end,
      curText.length,
      totalSegments
    );
    if (!newlyFinished.length) return;

    const merged = new Set(completedSegmentsRef.current);
    let changed = false;
    for (const seg of newlyFinished) {
      if (!merged.has(seg)) {
        merged.add(seg);
        changed = true;
      }
    }

    if (!changed) return;

    const nextSegments = Array.from(merged).sort((a, b) => a - b);
    completedSegmentsRef.current = nextSegments;
    setCompletedSegments(nextSegments);

    const curBook = activeBookRef.current;
    let nextCount = completedCountRef.current;
    let lastCompletedAt = null;

    if (curBook?.key && nextSegments.length >= totalSegments && !passAwardedRef.current) {
      passAwardedRef.current = true;
      nextCount += 1;
      completedCountRef.current = nextCount;
      setCompletedCount(nextCount);
      setJustCompletedNotice(true);
      lastCompletedAt = Date.now();
    }

    if (curBook?.key) {
      const eng = engineRef.current;
      saveBookProgressEntry(curBook.key, {
        cursorPos: eng ? eng.pendingCursorPosRef.current : chunkObj.end,
        lastReadOffset: eng ? eng.lastReadOffsetRef.current : chunkObj.end,
        totalLength: curText.length,
        totalSegments,
        completedSegments: nextSegments,
        completedCount: nextCount,
        ...(lastCompletedAt ? { lastCompletedAt } : {}),
      });
      setProgressVersion((v) => v + 1);
    }

    saveState();
  }, [saveState]);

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
    onChunkCompleted: handleChunkCompleted,
    isRecordingRef: isRecordingProxyRef,
    onChunkCompleteAll: (totalChunks) => {
      if (mp3Ref.current?.isRecordingRef.current) {
        setTimeout(() => mp3Ref.current.finishAndExportCapturedMp3(true), 300);
        return;
      }
      const totalSegments = getTotalSegmentsForLength(textRef.current.length);
      const done = completedSegmentsRef.current.length;
      if (totalSegments > 0 && done >= totalSegments) {
        engineRef.current?.setChunkIndicator(
          activeBookRef.current
            ? '★ ¡Libro completado al 100%!'
            : `Lectura finalizada (${totalChunks} ${totalChunks === 1 ? 'bloque' : 'bloques'})`
        );
      } else {
        const pct = totalSegments > 0 ? Math.round((done / totalSegments) * 100) : 0;
        engineRef.current?.setChunkIndicator(
          `Llegaste al final (${totalChunks} bloques) • Progreso real: ${pct}% (${done}/${totalSegments})`
        );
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

  const showCopiedNotice = useCallback(() => {
    if (copiedTimerRef.current !== null) {
      clearTimeout(copiedTimerRef.current);
    }
    setCopiedNotice(true);
    copiedTimerRef.current = setTimeout(() => {
      setCopiedNotice(false);
      copiedTimerRef.current = null;
    }, 2500);
  }, []);

  const handleCopyCurrentText = useCallback(async () => {
    const content = textRef.current;
    if (!content.trim()) return;
    const copied = await copyTextToClipboard(content);
    if (copied) showCopiedNotice();
  }, [showCopiedNotice]);

  const handleDictationTranscriptUpdate = useCallback(({ finalTranscript }) => {
    if (!finalTranscript) return;
    const nextText = joinDictatedText(baseTextBeforeDictationRef.current, finalTranscript);
    if (nextText !== textRef.current) {
      setText(nextText);
      textRef.current = nextText;
      saveState();
    }
  }, [saveState]);

  const handleDictationSessionEnd = useCallback(async (combinedTranscript) => {
    const shouldSuppressCopy = suppressCopyOnStopRef.current;
    suppressCopyOnStopRef.current = false;

    const formatted = formatDictatedSpanish(combinedTranscript);
    if (!formatted) return;

    const nextText = joinDictatedText(baseTextBeforeDictationRef.current, formatted);
    setText(nextText);
    textRef.current = nextText;
    engineRef.current.pendingCursorPosRef.current = nextText.length;
    engineRef.current.lastReadOffsetRef.current = nextText.length;
    engineRef.current.hasValidCursorRef.current = nextText.length > 0;
    setActiveCursorPos(nextText.length);
    saveState();

    requestAnimationFrame(() => {
      textareaRef.current?.setSelectionRange(nextText.length, nextText.length);
    });

    if (!shouldSuppressCopy) {
      const copied = await copyTextToClipboard(nextText);
      if (copied) showCopiedNotice();
    }
  }, [saveState, showCopiedNotice]);

  const stt = useSpeechToText({
    lang: 'es-ES',
    onTranscriptUpdate: handleDictationTranscriptUpdate,
    onSessionEnd: handleDictationSessionEnd,
  });

  const handleToggleDictation = useCallback(() => {
    if (stt.isListeningRef.current) {
      stt.stopListening();
      return;
    }
    if (!stt.isSupported) return;
    if (engineRef.current?.isPlayingRef.current) {
      engineRef.current.stopSpeech(false);
    }
    if (copiedTimerRef.current !== null) {
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
    setCopiedNotice(false);
    suppressCopyOnStopRef.current = false;
    baseTextBeforeDictationRef.current = '';
    setText('');
    textRef.current = '';
    if (engineRef.current) {
      engineRef.current.pendingCursorPosRef.current = 0;
      engineRef.current.lastReadOffsetRef.current = 0;
      engineRef.current.hasValidCursorRef.current = false;
    }
    setActiveCursorPos(0);
    saveState();
    stt.startListening();
  }, [saveState, stt]);

  const handleChangeMode = useCallback((nextMode) => {
    if (nextMode === modeRef.current) return;
    if (modeRef.current === 'tts' && engineRef.current?.isPlayingRef.current) {
      engineRef.current.stopSpeech(false);
    }
    if (modeRef.current === 'stt' && stt.isListeningRef.current) {
      suppressCopyOnStopRef.current = true;
      stt.stopListening();
    }
    setMode(nextMode);
    modeRef.current = nextMode;
    saveState();

    requestAnimationFrame(() => {
      if (nextMode === 'stt') {
        if (recordBtnRef.current && !recordBtnRef.current.disabled) {
          recordBtnRef.current.focus();
        }
      } else {
        if (pauseBtnRef.current && !pauseBtnRef.current.disabled) {
          pauseBtnRef.current.focus();
        } else if (speakBtnRef.current && !speakBtnRef.current.disabled) {
          speakBtnRef.current.focus();
        }
      }
    });
  }, [saveState, stt]);

  const handleToggleMode = useCallback(() => {
    handleChangeMode(modeRef.current === 'tts' ? 'stt' : 'tts');
  }, [handleChangeMode]);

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
    setActiveCursorPos(chosen);
    if (chosen > 0) textareaRef.current?.setSelectionRange(chosen, chosen);

    const totalSeg = getTotalSegmentsForLength(text.length);
    if (totalSeg > 0 && completedSegmentsRef.current.length >= totalSeg) {
      passAwardedRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveState();
  }, [fontSize, rate, chunkMaxChars, voiceName, activeBook, text, mode, saveState]);

  const handleCursorSync = useCallback((pos) => {
    if (typeof pos !== 'number') return;
    const safe = Math.max(0, Math.min(textRef.current.length, pos));
    engine.pendingCursorPosRef.current = safe;
    engine.lastReadOffsetRef.current = safe;
    setActiveCursorPos(safe);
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
      setActiveCursorPos(safe);
      engine.hasValidCursorRef.current = true;
    }
    if (!activeBookRef.current) {
      completedSegmentsRef.current = [];
      setCompletedSegments([]);
      completedCountRef.current = 0;
      setCompletedCount(0);
      passAwardedRef.current = false;
      setJustCompletedNotice(false);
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

  const handleEnterFromEditor = useCallback((cursorPos) => {
    if (modeRef.current === 'stt') {
      handleToggleDictation();
      return;
    }
    handleStartFromCursor(cursorPos);
  }, [handleStartFromCursor, handleToggleDictation]);

  const handleStop = useCallback(() => {
    engine.stopSpeech(true, mp3.finishAndExportCapturedMp3);
  }, [engine, mp3]);

  const handleRestartBookFromStart = useCallback(() => {
    if (!textRef.current.trim()) return;
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    engine.clearHighlight();
    engine.pendingCursorPosRef.current = 0;
    engine.lastReadOffsetRef.current = 0;
    engine.hasValidCursorRef.current = false;
    setActiveCursorPos(0);
    completedSegmentsRef.current = [];
    setCompletedSegments([]);
    passAwardedRef.current = false;
    setJustCompletedNotice(false);

    if (activeBookRef.current?.key) {
      saveBookProgressEntry(activeBookRef.current.key, {
        cursorPos: 0,
        lastReadOffset: 0,
        totalLength: textRef.current.length,
        totalSegments: getTotalSegmentsForLength(textRef.current.length),
        completedSegments: [],
        completedCount: completedCountRef.current,
      });
      setProgressVersion((v) => v + 1);
    }
    saveState();
    requestAnimationFrame(() => textareaRef.current?.setSelectionRange(0, 0));
    if (engine.startSpeech(null, textRef.current, 0)) requestPauseFocus();
  }, [engine, requestPauseFocus, saveState]);

  const resetLocalProgress = useCallback(() => {
    completedSegmentsRef.current = [];
    setCompletedSegments([]);
    completedCountRef.current = 0;
    setCompletedCount(0);
    passAwardedRef.current = false;
    setJustCompletedNotice(false);
    setActiveCursorPos(0);
  }, []);

  const handlePdfFile = useCallback(async (file) => {
    if (!file || isExtractingPdf) return;
    setIsExtractingPdf(true);
    setActiveView('reader');
    setActiveBook(null);
    activeBookRef.current = null;
    resetLocalProgress();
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
  }, [engine, isExtractingPdf, requestPauseFocus, resetLocalProgress, saveState]);

  const handleDropPlainText = useCallback((droppedText) => {
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    engine.clearHighlight();
    setActiveBook(null);
    activeBookRef.current = null;
    resetLocalProgress();
    const cleaned = cleanTextForTTS(droppedText);
    setText(cleaned);
    textRef.current = cleaned;
    engine.pendingCursorPosRef.current = 0;
    engine.lastReadOffsetRef.current = 0;
    engine.hasValidCursorRef.current = false;
    saveState();
    if (engine.startSpeech(null, cleaned, 0)) requestPauseFocus();
  }, [engine, requestPauseFocus, resetLocalProgress, saveState]);

  const handleListenBookTxt = useCallback(async (book, sourceUrl) => {
    const bookKey = getBookProgressKey(book);
    const nextBookMeta = {
      key: bookKey,
      id: book.id || '',
      title: book.title || 'Sin título',
      authors: book.authors || 'Autor no especificado',
      year: book.year || '',
      coverUrl: book.coverUrl || '',
    };

    saveState();

    setIsDownloadingTxt(true);
    setActiveView('reader');
    if (engine.isPlayingRef.current) engine.stopSpeech(false);
    engine.clearHighlight();
    engine.setChunkIndicator(`Descargando "${nextBookMeta.title}"...`);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const rawTxt = await fetchBookTextByUrl(sourceUrl);
      const cleaned = cleanTextForTTS(rawTxt, { preserveFormatting: true });

      const allProgress = loadAllBookProgress();
      const savedEntry = allProgress[bookKey];
      const metrics = computeProgressMetrics(savedEntry, cleaned.length);
      const rawSavedOffset = Number(savedEntry?.cursorPos || savedEntry?.lastReadOffset || 0);
      const resumeOffset =
        rawSavedOffset > 0 && rawSavedOffset < cleaned.length ? rawSavedOffset : 0;

      setActiveBook(nextBookMeta);
      activeBookRef.current = nextBookMeta;
      setText(cleaned);
      textRef.current = cleaned;

      completedSegmentsRef.current = metrics.completedSegments;
      setCompletedSegments(metrics.completedSegments);
      completedCountRef.current = metrics.completedCount;
      setCompletedCount(metrics.completedCount);
      passAwardedRef.current = metrics.isCompletedNow;
      setJustCompletedNotice(metrics.isCompletedNow);

      engine.pendingCursorPosRef.current = resumeOffset;
      engine.lastReadOffsetRef.current = resumeOffset;
      engine.hasValidCursorRef.current = resumeOffset > 0;
      setActiveCursorPos(resumeOffset);
      saveState();

      requestAnimationFrame(() => {
        textareaRef.current?.setSelectionRange(resumeOffset, resumeOffset);
      });

      if (engine.startSpeech(null, cleaned, resumeOffset)) requestPauseFocus();
    } catch (err) {
      console.error('Error al cargar libro TXT:', err);
      engine.setChunkIndicator('Error al cargar libro');
      alert(`No se pudo cargar el texto de "${nextBookMeta.title}": ${err.message}`);
    } finally {
      setIsDownloadingTxt(false);
    }
  }, [engine, requestPauseFocus, saveState]);

  const handlePasteBtn = useCallback(async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const cleaned = cleanTextForTTS(clip);
      setActiveBook(null);
      activeBookRef.current = null;
      resetLocalProgress();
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
  }, [engine, resetLocalProgress, saveState]);

  const handleClearBtn = useCallback(() => {
    if (stt.isListeningRef.current) {
      suppressCopyOnStopRef.current = true;
      stt.stopListening();
    }
    engine.stopSpeech(false);
    setActiveBook(null);
    activeBookRef.current = null;
    resetLocalProgress();
    setText('');
    textRef.current = '';
    baseTextBeforeDictationRef.current = '';
    engine.pendingCursorPosRef.current = 0;
    engine.lastReadOffsetRef.current = 0;
    engine.hasValidCursorRef.current = false;
    saveState();
    textareaRef.current?.focus();
  }, [engine, resetLocalProgress, saveState, stt]);

  const handleClearPasteRead = useCallback(async () => {
    engine.stopSpeech(false);
    setActiveBook(null);
    activeBookRef.current = null;
    resetLocalProgress();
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
  }, [engine, requestPauseFocus, resetLocalProgress, saveState]);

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
        if (isCaptureModalOpen || modeRef.current !== 'tts') return;
        e.preventDefault();
        handleClearPasteRead();
        return;
      }
      if (e.key === 'Enter' && !e.repeat && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (isCaptureModalOpen || e.defaultPrevented) return;
        const activeEl = document.activeElement;
        const tag = activeEl?.tagName?.toLowerCase() || '';
        if (tag === 'button' || tag === 'select' || tag === 'input' || tag === 'a' || activeEl?.isContentEditable) return;
        if (modeRef.current === 'stt') {
          e.preventDefault();
          handleToggleDictation();
          return;
        }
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
  }, [activeView, engine, handleClearPasteRead, handleStartFromCursor, handleToggleDictation, isCaptureModalOpen, mp3, saveState]);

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

  const statusState = stt.isListening
    ? 'dictating'
    : isDownloadingTxt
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

  const progressMetrics = useMemo(() => {
    const totalSegments = getTotalSegmentsForLength(text.length);
    const validCompleted = completedSegments.filter((idx) => idx >= 0 && idx < totalSegments);
    const completedBlocks = validCompleted.length;
    const remainingBlocks = Math.max(0, totalSegments - completedBlocks);
    const percent = totalSegments > 0 ? Math.min(100, Math.round((completedBlocks / totalSegments) * 100)) : 0;
    const currentBlock =
      totalSegments > 0 && text.length > 0
        ? getSegmentIndexForOffset(activeCursorPos, text.length, totalSegments)
        : 0;
    const hasActiveBook = Boolean(activeBook);
    const isCompletedNow = totalSegments > 0 && completedBlocks >= totalSegments;

    return {
      hasActiveBook,
      totalSegments,
      completedSegments: validCompleted,
      completedBlocks,
      remainingBlocks,
      percent,
      currentBlock,
      completedCount: hasActiveBook ? completedCount : 0,
      isCompletedNow,
      isEverCompleted: hasActiveBook && (completedCount > 0 || isCompletedNow),
    };
  }, [activeBook, activeCursorPos, completedCount, completedSegments, text.length]);

  const isGoldBanner = progressMetrics.isEverCompleted;

  const handleSyncedSnapshot = useCallback((syncedSnap) => {
    if (!syncedSnap) return;
    isApplyingRemoteRef.current = true;
    remoteSyncCooldownUntilRef.current = Date.now() + 800;
    const saved = applySnapshotToLocalStorage(syncedSnap);

    if (typeof saved.preferences?.fontSize === 'number') {
      setFontSize(Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(saved.preferences.fontSize))));
    }
    if (typeof saved.preferences?.rate === 'number') {
      setRate(Math.min(2.5, Math.max(0.5, parseFloat(saved.preferences.rate.toFixed(1)))));
    }
    if (typeof saved.preferences?.chunkMaxChars === 'number') {
      setChunkMaxChars(
        Math.min(MAX_CHUNK_CHARS, Math.max(MIN_CHUNK_CHARS, Math.round(saved.preferences.chunkMaxChars / 10) * 10))
      );
    }
    if (typeof saved.preferences?.voiceName === 'string') {
      setVoiceName(saved.preferences.voiceName);
    }

    if (typeof saved.text === 'string' && saved.text.length > 0) {
      setText(saved.text);
      textRef.current = saved.text;
    }

    const nextBook = saved.activeBook && saved.activeBook.title ? saved.activeBook : activeBookRef.current;
    if (nextBook) {
      setActiveBook(nextBook);
      activeBookRef.current = nextBook;
      const bookEntry = saved.books?.[nextBook.key];
      if (bookEntry) {
        const nextSegs = Array.isArray(bookEntry.completedSegments) ? bookEntry.completedSegments : [];
        const nextCnt = Math.max(0, Number(bookEntry.completedCount || 0));
        const nextPos = Math.max(0, Number(bookEntry.cursorPos ?? bookEntry.lastReadOffset ?? 0));
        const nextOffset = Math.max(0, Number(bookEntry.lastReadOffset ?? nextPos));
        completedSegmentsRef.current = nextSegs;
        setCompletedSegments(nextSegs);
        completedCountRef.current = nextCnt;
        setCompletedCount(nextCnt);
        setActiveCursorPos(nextPos);
        const totalSeg = getTotalSegmentsForLength((saved.text || textRef.current || '').length);
        passAwardedRef.current = totalSeg > 0 && nextSegs.length >= totalSeg;
        if (engineRef.current) {
          engineRef.current.pendingCursorPosRef.current = nextPos;
          engineRef.current.lastReadOffsetRef.current = nextOffset;
          engineRef.current.hasValidCursorRef.current = nextPos > 0;
        }
      }
    } else if (typeof saved.cursorPos === 'number') {
      const nextPos = Math.max(0, Math.min(textRef.current.length, saved.cursorPos));
      setActiveCursorPos(nextPos);
      if (engineRef.current) {
        engineRef.current.pendingCursorPosRef.current = nextPos;
        engineRef.current.lastReadOffsetRef.current = Math.max(nextPos, Number(saved.lastReadOffset || 0));
        engineRef.current.hasValidCursorRef.current = nextPos > 0;
      }
    }

    setHasUnsyncedChanges(false);
    setSyncStatus('synced');
    setSyncMessage('Sincronizado');
    setProgressVersion((v) => v + 1);
    isApplyingRemoteRef.current = false;
    setTimeout(() => {
      isApplyingRemoteRef.current = false;
      setHasUnsyncedChanges(false);
    }, 0);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        statusState={statusState}
        activeView={activeView}
        onChangeView={handleChangeView}
        onSynced={handleSyncedSnapshot}
        onSessionChange={setGoogleSession}
        onSyncStatusChange={handleSyncStatusChange}
        manualSyncSignal={manualSyncSignal}
        hasUnsyncedChanges={hasUnsyncedChanges}
      />

      <main id="top" className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        <div className={activeView === 'reader' ? 'flex flex-col gap-4' : 'hidden'}>
          {mode === 'tts' && activeBook && (
            <div
              className={`rounded-2xl px-4 py-3.5 shadow-lg flex flex-wrap items-center justify-between gap-3 border transition ${
                isGoldBanner
                  ? 'bg-gradient-to-r from-amber-950/60 via-slate-900 to-amber-950/40 border-amber-400/60 shadow-amber-500/10'
                  : 'bg-slate-900 border-slate-800'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {activeBook.coverUrl && (
                  <img
                    src={activeBook.coverUrl}
                    alt={activeBook.title}
                    className={`w-12 h-16 rounded-lg object-cover shrink-0 border ${
                      isGoldBanner ? 'border-amber-400/70' : 'border-slate-700'
                    }`}
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                )}
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        progressMetrics.isCompletedNow
                          ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                          : isGoldBanner
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                            : 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                      }`}
                    >
                      {progressMetrics.isCompletedNow
                        ? '★ ¡Libro completado! • 100%'
                        : `Libro actual • ${progressMetrics.percent}% completado`}
                    </span>

                    {progressMetrics.completedCount > 0 && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200">
                        ★ {formatCompletionLabel(progressMetrics.completedCount)}
                      </span>
                    )}
                  </div>

                  <h2 className={`text-sm sm:text-base font-bold truncate ${isGoldBanner ? 'text-amber-100' : 'text-white'}`}>
                    {activeBook.title}
                  </h2>
                  <p className="text-xs text-slate-300 truncate">
                    {activeBook.authors}{activeBook.year ? ` • ${activeBook.year}` : ''} •{' '}
                    <span className={progressMetrics.isCompletedNow ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                      {progressMetrics.completedBlocks}/{progressMetrics.totalSegments} bloques leídos
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRestartBookFromStart}
                  title="Reiniciar la lectura de este libro desde el principio (conserva el contador de veces terminado)"
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                    isGoldBanner
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border-amber-400/50'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  }`}
                >
                  {progressMetrics.isCompletedNow ? 'Leer de nuevo' : 'Desde el inicio'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveBook(null);
                    setJustCompletedNotice(false);
                  }}
                  title="Ocultar información del libro"
                  aria-label="Ocultar información del libro"
                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 flex items-center justify-center text-xs transition cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {mode === 'tts' && activeBook && justCompletedNotice && progressMetrics.isCompletedNow && (
            <div className="bg-amber-500/15 border border-amber-400/60 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-amber-100 shadow-lg shadow-amber-500/10">
              <p className="text-sm font-semibold">
                ★ ¡Felicidades! Completaste el 100% de los bloques de este libro
                {progressMetrics.completedCount > 0 ? ` (${formatCompletionLabel(progressMetrics.completedCount)})` : ''}.
              </p>
              <button
                type="button"
                onClick={() => setJustCompletedNotice(false)}
                className="text-xs px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 cursor-pointer"
              >
                Cerrar aviso
              </button>
            </div>
          )}

          <EditorPanel
            mode={mode}
            onToggleMode={handleToggleMode}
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
            progressMetrics={progressMetrics}
            chunkIndicator={engine.chunkIndicator}
            onPaste={handlePasteBtn}
            onClear={handleClearBtn}
            onClearPasteRead={handleClearPasteRead}
            onCursorSync={handleCursorSync}
            onEnterFromEditor={handleEnterFromEditor}
            onDropPdfFile={handlePdfFile}
            onDropPlainText={handleDropPlainText}
            onStopIfPlaying={() => engine.isPlayingRef.current && engine.stopSpeech(false)}
            pendingCursorPosRef={engine.pendingCursorPosRef}
            hasValidCursorRef={engine.hasValidCursorRef}
            isSttSupported={stt.isSupported}
            isListening={stt.isListening}
            interimTranscript={stt.interimTranscript}
            sttError={stt.error}
            copiedNotice={copiedNotice}
            recordBtnRef={recordBtnRef}
            onToggleListening={handleToggleDictation}
            onCopyText={handleCopyCurrentText}
            controlsRow={
              <ControlsPanel
                speakBtnRef={speakBtnRef}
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
            }
            hasGoogleSession={Boolean(googleSession?.accessToken)}
            syncStatus={syncStatus}
            syncMessage={syncMessage}
            hasUnsyncedChanges={hasUnsyncedChanges}
            onManualSync={() => setManualSyncSignal((n) => n + 1)}
          />
        </div>

        <div className={activeView === 'books' ? 'block' : 'hidden'}>
          <BooksCatalog
            progressVersion={progressVersion}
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
