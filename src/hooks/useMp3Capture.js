import { useCallback, useRef, useState } from 'react';

export function useMp3Capture({ voiceName, isPausedRef, onStatusMessage }) {
  const [isRecordingMp3, setIsRecordingMp3] = useState(false);
  const [isEncodingMp3, setIsEncodingMp3] = useState(false);

  const isRecordingRef = useRef(false);
  const captureStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const audioProcessorRef = useRef(null);
  const recordedLeftChannelRef = useRef([]);
  const recordedSampleRateRef = useRef(48000);

  const cleanupCaptureResources = useCallback(() => {
    if (audioProcessorRef.current) {
      try { audioProcessorRef.current.disconnect(); } catch {}
      audioProcessorRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (captureStreamRef.current) {
      captureStreamRef.current.getTracks().forEach((track) => track.stop());
      captureStreamRef.current = null;
    }
  }, []);

  const finishAndExportCapturedMp3 = useCallback(
    (shouldDownload = true) => {
      isRecordingRef.current = false;
      setIsRecordingMp3(false);
      cleanupCaptureResources();

      if (!shouldDownload || recordedLeftChannelRef.current.length === 0) {
        recordedLeftChannelRef.current = [];
        onStatusMessage?.('Grabación cancelada');
        return;
      }

      setIsEncodingMp3(true);
      onStatusMessage?.('Codificando audio capturado a MP3...');

      setTimeout(() => {
        try {
          const mp3Encoder = new window.lamejs.Mp3Encoder(1, recordedSampleRateRef.current, 128);
          const mp3Blocks = [];
          const blockSize = 1152;

          for (const floatChunk of recordedLeftChannelRef.current) {
            const samples = new Int16Array(floatChunk.length);
            for (let i = 0; i < floatChunk.length; i++) {
              const s = Math.max(-1, Math.min(1, floatChunk[i]));
              samples[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
            }
            for (let i = 0; i < samples.length; i += blockSize) {
              const mp3buf = mp3Encoder.encodeBuffer(samples.subarray(i, i + blockSize));
              if (mp3buf.length > 0) mp3Blocks.push(mp3buf);
            }
          }

          const endBuf = mp3Encoder.flush();
          if (endBuf.length > 0) mp3Blocks.push(endBuf);

          const mp3Blob = new Blob(mp3Blocks, { type: 'audio/mp3' });
          const downloadUrl = URL.createObjectURL(mp3Blob);
          const link = document.createElement('a');
          const dateStamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          const cleanVoiceName = (voiceName || 'voz-tts')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

          link.href = downloadUrl;
          link.download = `${cleanVoiceName}-${dateStamp}.mp3`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(downloadUrl), 2000);

          onStatusMessage?.('MP3 guardado correctamente');
        } catch (err) {
          console.error('Error al codificar MP3:', err);
          onStatusMessage?.('Error al codificar MP3');
          alert(`Ocurrió un error al generar el MP3: ${err.message}`);
        } finally {
          recordedLeftChannelRef.current = [];
          setIsEncodingMp3(false);
        }
      }, 50);
    },
    [cleanupCaptureResources, onStatusMessage, voiceName]
  );

  const startCapture = useCallback(
    async (onReadyToRead) => {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: 'monitor' },
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          systemAudio: 'include',
        });

        const audioTracks = stream.getAudioTracks();
        if (!audioTracks?.length) {
          stream.getTracks().forEach((t) => t.stop());
          alert(
            'No se recibió audio en la captura.\n\n' +
            'Vuelve a pulsar "Guardar MP3", selecciona la pestaña "Toda la pantalla" (Entire Screen) y asegúrate de encender el interruptor inferior "Compartir también el audio del sistema".'
          );
          return false;
        }

        captureStreamRef.current = stream;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioContext = new AudioCtx();
        audioContextRef.current = audioContext;
        recordedSampleRateRef.current = audioContext.sampleRate;
        recordedLeftChannelRef.current = [];

        const audioOnlyStream = new MediaStream(audioTracks);
        const source = audioContext.createMediaStreamSource(audioOnlyStream);
        const processor = audioContext.createScriptProcessor(4096, 1, 1);
        audioProcessorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (!isRecordingRef.current || isPausedRef.current) return;
          recordedLeftChannelRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
        };

        source.connect(processor);
        processor.connect(audioContext.destination);

        audioTracks[0].onended = () => {
          if (isRecordingRef.current) {
            onReadyToRead?.('stop');
          }
        };

        isRecordingRef.current = true;
        setIsRecordingMp3(true);
        setTimeout(() => onReadyToRead?.('start'), 200);
        return true;
      } catch (err) {
        console.warn('Captura cancelada o no permitida:', err);
        cleanupCaptureResources();
        isRecordingRef.current = false;
        setIsRecordingMp3(false);
        return false;
      }
    },
    [cleanupCaptureResources, isPausedRef]
  );

  return {
    isRecordingMp3,
    isEncodingMp3,
    isRecordingRef,
    startCapture,
    finishAndExportCapturedMp3,
    cleanupCaptureResources,
  };
}
