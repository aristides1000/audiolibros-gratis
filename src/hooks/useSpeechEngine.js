import { useCallback, useEffect, useRef, useState } from 'react';
import { LOOKAHEAD_SIZE } from '../config/constants';
import {
  extractWordSpansForChunk,
  getSpanWeightMsAt1x,
  getStartIndexFromCursor,
  splitTextIntoIndexedChunks,
} from '../utils/chunking';
import { prepareTextForSpeech } from '../utils/textUtils';

export function useSpeechEngine({
  textRef,
  chunkMaxChars,
  rate,
  voiceName,
  onSaveState,
  onSetVoiceName,
  onHighlightChange,
  onChunkCompleted,
  onChunkCompleteAll,
  isRecordingRef,
}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

  const [voices, setVoices] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [chunkIndicator, setChunkIndicator] = useState('Sin cola activa');

  const voicesRef = useRef([]);
  const chunksRef = useRef([]);
  const currentChunkIndexRef = useRef(0);
  const nextQueueIndexRef = useRef(0);
  const isPlayingRef = useRef(false);
  const isPausedRef = useRef(false);
  const speechSessionIdRef = useRef(0);
  const rateRef = useRef(rate);
  const voiceNameRef = useRef(voiceName);

  const pendingCursorPosRef = useRef(0);
  const lastReadOffsetRef = useRef(0);
  const hasValidCursorRef = useRef(false);

  const activeWordTimerRef = useRef(null);
  const syncSpansRef = useRef([]);
  const syncSpanWeightsRef = useRef([]);
  const syncTotalWeightRef = useRef(1);
  const syncEffectiveUnitsRef = useRef(0);
  const syncLastTickRef = useRef(null);
  const syncCurrentSpanIdxRef = useRef(0);

  useEffect(() => { rateRef.current = rate; }, [rate]);
  useEffect(() => { voiceNameRef.current = voiceName; }, [voiceName]);

  const clearWordTimer = useCallback(() => {
    if (activeWordTimerRef.current !== null) {
      clearTimeout(activeWordTimerRef.current);
      activeWordTimerRef.current = null;
    }
    syncLastTickRef.current = null;
  }, []);

  const clearHighlight = useCallback(() => {
    clearWordTimer();
    syncSpansRef.current = [];
    syncSpanWeightsRef.current = [];
    syncTotalWeightRef.current = 1;
    syncEffectiveUnitsRef.current = 0;
    syncCurrentSpanIdxRef.current = 0;
    onHighlightChange?.(null, null);
  }, [clearWordTimer, onHighlightChange]);

  const populateVoices = useCallback(() => {
    if (!synth || typeof synth.getVoices !== 'function') return;
    const allVoices = synth.getVoices() || [];
    if (!allVoices.length) return;

    const googleEsEn = allVoices.filter((v) => {
      const isGoogle = /google/i.test(v.name || '');
      const lang = (v.lang || '').toLowerCase();
      return isGoogle && (lang.startsWith('es') || lang.startsWith('en'));
    });

    const deviceEsEn = allVoices.filter((v) => {
      const lang = (v.lang || '').toLowerCase();
      return lang.startsWith('es') || lang.startsWith('en');
    });

    const candidateVoices = googleEsEn.length ? googleEsEn : deviceEsEn.length ? deviceEsEn : allVoices;
    const seen = new Set();
    const deduped = candidateVoices.filter((v) => {
      const key = `${v.name}__${v.lang}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    deduped.sort((a, b) => {
      const aEs = (a.lang || '').toLowerCase().startsWith('es');
      const bEs = (b.lang || '').toLowerCase().startsWith('es');
      if (aEs && !bEs) return -1;
      if (!aEs && bEs) return 1;
      return (a.name || '').localeCompare(b.name || '', 'es');
    });

    voicesRef.current = deduped;
    setVoices(deduped);

    const desired = voiceNameRef.current;
    if (desired && deduped.some((v) => v.name === desired)) {
      return;
    }
    const firstSpanish = deduped.find((v) => (v.lang || '').toLowerCase().startsWith('es'));
    const chosen = firstSpanish ? firstSpanish.name : deduped[0]?.name || '';
    if (chosen) {
      voiceNameRef.current = chosen;
      onSetVoiceName?.(chosen);
    }
  }, [synth, onSetVoiceName]);

  useEffect(() => {
    populateVoices();
    const timers = [150, 500, 1200, 2500].map((delay) =>
      setTimeout(() => {
        if (!voicesRef.current.length) populateVoices();
      }, delay)
    );
    if (synth && 'onvoiceschanged' in synth) {
      synth.onvoiceschanged = populateVoices;
    }
    return () => {
      timers.forEach(clearTimeout);
      if (synth && 'onvoiceschanged' in synth) {
        synth.onvoiceschanged = null;
      }
    };
  }, [populateVoices, synth]);

  const getCumulativeMsBefore = (idx) => {
    let sum = 0;
    const limit = Math.min(idx, syncSpanWeightsRef.current.length);
    for (let i = 0; i < limit; i++) sum += syncSpanWeightsRef.current[i];
    return sum;
  };

  const findSpanAtEffectiveMs = (targetMs) => {
    let cumulative = 0;
    const spans = syncSpansRef.current;
    const weights = syncSpanWeightsRef.current;
    for (let i = 0; i < spans.length; i++) {
      const nextCum = cumulative + weights[i];
      if (targetMs < nextCum || i === spans.length - 1) {
        return { index: i, spanEndEffectiveMs: nextCum };
      }
      cumulative = nextCum;
    }
    return { index: Math.max(0, spans.length - 1), spanEndEffectiveMs: syncTotalWeightRef.current };
  };

  const startWordSyncLoop = useCallback(
    (chunkObj, sessionId, initialSpanIndex = 0) => {
      clearWordTimer();
      const spans = extractWordSpansForChunk(textRef.current, chunkObj);
      syncSpansRef.current = spans;
      if (!spans.length) return;

      const weights = spans.map(getSpanWeightMsAt1x);
      syncSpanWeightsRef.current = weights;
      syncTotalWeightRef.current = Math.max(1, weights.reduce((a, b) => a + b, 0));

      const safeIdx = Math.max(0, Math.min(spans.length - 1, initialSpanIndex));
      syncCurrentSpanIdxRef.current = safeIdx;
      syncEffectiveUnitsRef.current = getCumulativeMsBefore(safeIdx);
      syncLastTickRef.current = performance.now();

      const tick = () => {
        if (sessionId !== speechSessionIdRef.current || !isPlayingRef.current) return;
        const now = performance.now();

        if (isPausedRef.current) {
          syncLastTickRef.current = now;
          activeWordTimerRef.current = setTimeout(tick, 80);
          return;
        }

        const currentRate = rateRef.current;
        if (syncLastTickRef.current !== null) {
          syncEffectiveUnitsRef.current += Math.max(0, now - syncLastTickRef.current) * currentRate;
        }
        syncLastTickRef.current = now;

        const { index, spanEndEffectiveMs } = findSpanAtEffectiveMs(syncEffectiveUnitsRef.current);
        syncCurrentSpanIdxRef.current = index;
        const activeSpan = syncSpansRef.current[index];
        if (activeSpan) {
          lastReadOffsetRef.current = activeSpan.start;
          pendingCursorPosRef.current = activeSpan.start;
          onHighlightChange?.({ start: chunkObj.start, end: chunkObj.end }, { start: activeSpan.start, end: activeSpan.end });
        }

        const remainingEffective = Math.max(20, spanEndEffectiveMs - syncEffectiveUnitsRef.current);
        const remainingReal = Math.max(25, Math.min(180, Math.round(remainingEffective / Math.max(0.5, currentRate))));

        if (index < syncSpansRef.current.length - 1 || syncEffectiveUnitsRef.current < syncTotalWeightRef.current) {
          activeWordTimerRef.current = setTimeout(tick, remainingReal);
        }
      };

      tick();
    },
    [clearWordTimer, onHighlightChange, textRef]
  );

  const stopSpeech = useCallback(
    (notifyRecording = true, onRecordingStop = null) => {
      speechSessionIdRef.current += 1;
      clearWordTimer();
      synth?.cancel();
      isPlayingRef.current = false;
      isPausedRef.current = false;
      setIsPlaying(false);
      setIsPaused(false);
      currentChunkIndexRef.current = 0;
      nextQueueIndexRef.current = 0;
      clearHighlight();

      if (isRecordingRef?.current && onRecordingStop) {
        onRecordingStop(notifyRecording);
      } else {
        setProgress(0);
        setChunkIndicator('Sin cola activa');
      }
    },
    [clearHighlight, clearWordTimer, isRecordingRef, synth]
  );

  const fillSpeechQueue = useCallback(
    (sessionId) => {
      if (sessionId !== speechSessionIdRef.current || !isPlayingRef.current || !synth) return;
      if (!voicesRef.current.length) populateVoices();

      const chunks = chunksRef.current;
      while (nextQueueIndexRef.current < chunks.length && nextQueueIndexRef.current - currentChunkIndexRef.current < LOOKAHEAD_SIZE) {
        const idx = nextQueueIndexRef.current;
        nextQueueIndexRef.current += 1;
        const chunkObj = chunks[idx];
        const spokenText = prepareTextForSpeech(chunkObj.text);

        if (!spokenText) {
          onChunkCompleted?.(chunkObj, idx, chunks.length);
          if (idx === chunks.length - 1) {
            isPlayingRef.current = false;
            isPausedRef.current = false;
            setIsPlaying(false);
            setIsPaused(false);
            setProgress(100);
            clearHighlight();
            onChunkCompleteAll?.(chunks.length);
          }
          continue;
        }

        const utterance = new SpeechSynthesisUtterance(spokenText);
        const selectedVoice = voicesRef.current.find((v) => v.name === voiceNameRef.current);
        if (selectedVoice) {
          utterance.voice = selectedVoice;
          if (selectedVoice.lang) utterance.lang = selectedVoice.lang;
        } else {
          utterance.lang = 'es-ES';
        }
        utterance.rate = rateRef.current;

        utterance.onstart = () => {
          if (sessionId !== speechSessionIdRef.current) return;
          currentChunkIndexRef.current = idx;
          lastReadOffsetRef.current = chunkObj.start;
          pendingCursorPosRef.current = chunkObj.start;
          hasValidCursorRef.current = true;
          onSaveState?.();

          const spans = extractWordSpansForChunk(textRef.current, chunkObj);
          let startSpanIdx = 0;
          if (spans.length && lastReadOffsetRef.current > chunkObj.start) {
            const foundIdx = spans.findIndex((s) => lastReadOffsetRef.current >= s.start && lastReadOffsetRef.current <= s.end);
            if (foundIdx >= 0) startSpanIdx = foundIdx;
          }
          const initialSpan = spans[startSpanIdx] || null;
          onHighlightChange?.(
            { start: chunkObj.start, end: chunkObj.end },
            initialSpan ? { start: initialSpan.start, end: initialSpan.end } : null
          );
          startWordSyncLoop(chunkObj, sessionId, startSpanIdx);

          setProgress(Math.round(((idx + 1) / chunks.length) * 100));
          setChunkIndicator(
            isRecordingRef?.current
              ? `Grabando bloque ${idx + 1} de ${chunks.length}...`
              : `Bloque ${idx + 1} de ${chunks.length}`
          );
        };

        utterance.onboundary = (event) => {
          if (sessionId !== speechSessionIdRef.current || !isPlayingRef.current || isPausedRef.current) return;
          if (event?.name && event.name !== 'word') return;

          const charIdx = typeof event.charIndex === 'number' ? event.charIndex : 0;
          const charLen = typeof event.charLength === 'number' && event.charLength > 0 ? event.charLength : 0;
          const approxOffset = chunkObj.start + charIdx;
          const spans = syncSpansRef.current.length
            ? syncSpansRef.current
            : extractWordSpansForChunk(textRef.current, chunkObj);

          let matchedIdx = spans.findIndex((s) => approxOffset >= s.start && approxOffset <= s.end + 1);
          if (matchedIdx < 0 && spans.length) {
            let bestDist = Infinity;
            spans.forEach((s, i) => {
              const dist = Math.abs(s.start - approxOffset);
              if (dist < bestDist) {
                bestDist = dist;
                matchedIdx = i;
              }
            });
          }

          if (matchedIdx >= 0 && spans[matchedIdx]) {
            const matchedSpan = spans[matchedIdx];
            lastReadOffsetRef.current = matchedSpan.start;
            pendingCursorPosRef.current = matchedSpan.start;
            onHighlightChange?.({ start: chunkObj.start, end: chunkObj.end }, { start: matchedSpan.start, end: matchedSpan.end });
            syncCurrentSpanIdxRef.current = matchedIdx;
            syncEffectiveUnitsRef.current = getCumulativeMsBefore(matchedIdx);
            syncLastTickRef.current = performance.now();
          } else if (charLen > 0) {
            onHighlightChange?.({ start: chunkObj.start, end: chunkObj.end }, { start: approxOffset, end: approxOffset + charLen });
          }
        };

        utterance.onend = () => {
          if (sessionId !== speechSessionIdRef.current) return;
          clearWordTimer();
          onChunkCompleted?.(chunkObj, idx, chunks.length);

          if (idx === chunks.length - 1) {
            isPlayingRef.current = false;
            isPausedRef.current = false;
            setIsPlaying(false);
            setIsPaused(false);
            lastReadOffsetRef.current = 0;
            pendingCursorPosRef.current = 0;
            hasValidCursorRef.current = false;
            onSaveState?.();
            setProgress(100);
            clearHighlight();
            onChunkCompleteAll?.(chunks.length);
          } else {
            fillSpeechQueue(sessionId);
          }
        };

        utterance.onerror = (event) => {
          if (event.error !== 'interrupted' && event.error !== 'canceled') {
            console.error('Error en síntesis de voz:', event.error);
            stopSpeech(false);
          }
        };

        synth.speak(utterance);
      }
    },
    [
      clearHighlight,
      clearWordTimer,
      isRecordingRef,
      onChunkCompleteAll,
      onChunkCompleted,
      onHighlightChange,
      onSaveState,
      populateVoices,
      startWordSyncLoop,
      stopSpeech,
      synth,
      textRef,
    ]
  );

  const startSpeech = useCallback(
    (fromChunkIndex = null, overrideText = null, overrideCursor = null) => {
      const rawText = overrideText !== null ? overrideText : textRef.current;
      if (!rawText?.trim() || !synth) return false;

      if (!voicesRef.current.length) populateVoices();

      speechSessionIdRef.current += 1;
      const currentSession = speechSessionIdRef.current;
      clearWordTimer();
      synth.cancel();

      if (fromChunkIndex === null) {
        const candidate = overrideCursor !== null
          ? overrideCursor
          : pendingCursorPosRef.current > 0
            ? pendingCursorPosRef.current
            : lastReadOffsetRef.current;
        const startOffset = getStartIndexFromCursor(rawText, candidate, hasValidCursorRef.current || candidate > 0);
        lastReadOffsetRef.current = startOffset;
        pendingCursorPosRef.current = startOffset;
        hasValidCursorRef.current = true;
        onSaveState?.();

        chunksRef.current = splitTextIntoIndexedChunks(rawText, startOffset, chunkMaxChars);
        currentChunkIndexRef.current = 0;
        nextQueueIndexRef.current = 0;
      } else {
        currentChunkIndexRef.current = fromChunkIndex;
        nextQueueIndexRef.current = fromChunkIndex;
      }

      if (!chunksRef.current.length) return false;

      isPlayingRef.current = true;
      isPausedRef.current = false;
      setIsPlaying(true);
      setIsPaused(false);
      fillSpeechQueue(currentSession);
      return true;
    },
    [chunkMaxChars, clearWordTimer, fillSpeechQueue, onSaveState, populateVoices, synth, textRef]
  );

  const togglePause = useCallback(() => {
    if (!isPlayingRef.current || !synth) return;
    if (!isPausedRef.current) {
      if (syncLastTickRef.current !== null) {
        syncEffectiveUnitsRef.current += Math.max(0, performance.now() - syncLastTickRef.current) * rateRef.current;
      }
      syncLastTickRef.current = null;
      synth.pause();
      isPausedRef.current = true;
      setIsPaused(true);
    } else {
      syncLastTickRef.current = performance.now();
      synth.resume();
      isPausedRef.current = false;
      setIsPaused(false);
    }
  }, [synth]);

  const rebuildActiveQueue = useCallback(
    (newMaxChars) => {
      if (!isPlayingRef.current || isPausedRef.current || !textRef.current?.trim() || !synth) return;
      const currentOffset = chunksRef.current[currentChunkIndexRef.current]?.start ?? lastReadOffsetRef.current;
      lastReadOffsetRef.current = currentOffset;
      pendingCursorPosRef.current = currentOffset;
      chunksRef.current = splitTextIntoIndexedChunks(textRef.current, currentOffset, newMaxChars);
      currentChunkIndexRef.current = 0;
      nextQueueIndexRef.current = 0;
      speechSessionIdRef.current += 1;
      clearWordTimer();
      synth.cancel();
      fillSpeechQueue(speechSessionIdRef.current);
    },
    [clearWordTimer, fillSpeechQueue, synth, textRef]
  );

  const restartCurrentChunk = useCallback(() => {
    if (!isPlayingRef.current || isPausedRef.current) return;
    const currentSpan = syncSpansRef.current[syncCurrentSpanIdxRef.current];
    if (currentSpan) {
      lastReadOffsetRef.current = currentSpan.start;
      pendingCursorPosRef.current = currentSpan.start;
    }
    startSpeech(currentChunkIndexRef.current);
  }, [startSpeech]);

  return {
    voices,
    populateVoices,
    isPlaying,
    isPaused,
    progress,
    chunkIndicator,
    setChunkIndicator,
    startSpeech,
    togglePause,
    stopSpeech,
    clearHighlight,
    rebuildActiveQueue,
    restartCurrentChunk,
    pendingCursorPosRef,
    lastReadOffsetRef,
    hasValidCursorRef,
    isPlayingRef,
    isPausedRef,
    synth,
  };
}
