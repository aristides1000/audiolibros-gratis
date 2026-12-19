import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function getFriendlyErrorMessage(errorCode) {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Permiso de micrófono denegado. Habilita el acceso al micrófono en tu navegador.';
    case 'audio-capture':
      return 'No se detectó ningún micrófono disponible.';
    case 'no-speech':
      return 'No se detectó voz. Intenta hablar más cerca del micrófono.';
    case 'network':
      return 'Error de red al transcribir la voz. Verifica tu conexión.';
    case 'aborted':
      return '';
    default:
      return errorCode
        ? `No se pudo continuar el dictado (${errorCode}).`
        : 'Ocurrió un error al reconocer la voz.';
  }
}

function combineTranscripts(finalPart, interimPart) {
  const f = String(finalPart || '').trim();
  const i = String(interimPart || '').trim();
  if (!f) return i;
  if (!i) return f;
  return `${f} ${i}`;
}

export function useSpeechToText({
  lang = 'es-ES',
  onTranscriptUpdate,
  onSessionEnd,
} = {}) {
  const isSupported = useMemo(() => Boolean(getSpeechRecognitionConstructor()), []);

  const [isListening, setIsListening] = useState(false);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');

  const recognitionRef = useRef(null);
  const isListeningRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const sessionCommittedRef = useRef(false);

  const onTranscriptUpdateRef = useRef(onTranscriptUpdate);
  const onSessionEndRef = useRef(onSessionEnd);

  useEffect(() => {
    onTranscriptUpdateRef.current = onTranscriptUpdate;
  }, [onTranscriptUpdate]);

  useEffect(() => {
    onSessionEndRef.current = onSessionEnd;
  }, [onSessionEnd]);

  const commitSessionEnd = useCallback(() => {
    if (sessionCommittedRef.current) return '';
    sessionCommittedRef.current = true;

    const combined = combineTranscripts(finalTranscriptRef.current, interimTranscriptRef.current);
    finalTranscriptRef.current = combined;
    interimTranscriptRef.current = '';
    isListeningRef.current = false;

    setIsListening(false);
    setFinalTranscript(combined);
    setInterimTranscript('');

    onSessionEndRef.current?.(combined);
    return combined;
  }, []);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;

    if (!isListeningRef.current && !rec) {
      return '';
    }

    const combined = commitSessionEnd();

    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {}
      }
    }

    return combined;
  }, [commitSessionEnd]);

  const startListening = useCallback(() => {
    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) {
      setError('Tu navegador no soporta el reconocimiento de voz (Web Speech API). Usa Google Chrome o Microsoft Edge.');
      return false;
    }

    if (isListeningRef.current) return true;

    setError('');
    setFinalTranscript('');
    setInterimTranscript('');
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    sessionCommittedRef.current = false;

    let recognition;
    try {
      recognition = new SpeechRecognitionCtor();
    } catch {
      setError('No se pudo inicializar el reconocimiento de voz en este navegador.');
      return false;
    }

    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      if (sessionCommittedRef.current) return;
      let sessionFinal = '';
      let sessionInterim = '';

      const results = event?.results;
      if (results) {
        for (let i = 0; i < results.length; i += 1) {
          const result = results[i];
          const transcript = result?.[0]?.transcript || '';
          if (result?.isFinal) {
            sessionFinal += `${sessionFinal && !/\s$/.test(sessionFinal) && transcript && !/^\s/.test(transcript) ? ' ' : ''}${transcript}`;
          } else {
            sessionInterim += `${sessionInterim && !/\s$/.test(sessionInterim) && transcript && !/^\s/.test(transcript) ? ' ' : ''}${transcript}`;
          }
        }
      }

      const trimmedFinal = sessionFinal.trim();
      const trimmedInterim = sessionInterim.trim();

      finalTranscriptRef.current = trimmedFinal;
      interimTranscriptRef.current = trimmedInterim;
      setFinalTranscript(trimmedFinal);
      setInterimTranscript(trimmedInterim);

      onTranscriptUpdateRef.current?.({
        finalTranscript: trimmedFinal,
        interimTranscript: trimmedInterim,
        combinedTranscript: combineTranscripts(trimmedFinal, trimmedInterim),
      });
    };

    recognition.onerror = (event) => {
      const msg = getFriendlyErrorMessage(event?.error);
      if (msg) setError(msg);
      if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed' || event?.error === 'audio-capture') {
        recognitionRef.current = null;
        commitSessionEnd();
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      if (!sessionCommittedRef.current) {
        commitSessionEnd();
      }
    };

    recognitionRef.current = recognition;
    isListeningRef.current = true;
    setIsListening(true);

    try {
      recognition.start();
      return true;
    } catch {
      recognitionRef.current = null;
      isListeningRef.current = false;
      sessionCommittedRef.current = true;
      setIsListening(false);
      setError('No se pudo iniciar la grabación de voz. Inténtalo nuevamente.');
      return false;
    }
  }, [commitSessionEnd, lang]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      return stopListening();
    }
    return startListening();
  }, [startListening, stopListening]);

  const resetTranscript = useCallback(() => {
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setFinalTranscript('');
    setInterimTranscript('');
    setError('');
  }, []);

  useEffect(() => {
    return () => {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      isListeningRef.current = false;
      if (rec) {
        try {
          rec.onresult = null;
          rec.onerror = null;
          rec.onend = null;
          rec.abort();
        } catch {}
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    isListeningRef,
    finalTranscript,
    interimTranscript,
    error,
    startListening,
    stopListening,
    toggleListening,
    resetTranscript,
  };
}
