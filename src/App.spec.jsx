import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { STORAGE_KEY } from './config/constants';

function createMockSpeechRecognition() {
  const instances = [];

  class MockSpeechRecognition {
    constructor() {
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instances.push(this);
    }
  }

  return { MockSpeechRecognition, instances };
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ docs: [], items: [] }),
    });

    Object.defineProperty(window, 'speechSynthesis', {
      writable: true,
      configurable: true,
      value: {
        getVoices: vi.fn(() => []),
        speak: vi.fn(),
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        onvoiceschanged: null,
      },
    });

    window.scrollTo = vi.fn();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
  });

  it('renderiza la aplicación principal sin errores con "Texto a voz" activo por defecto', async () => {
    let container;
    await act(async () => {
      ({ container } = render(<App />));
    });
    expect(container.firstChild).toBeTruthy();

    const ttsTab = screen.getByRole('tab', { name: 'Texto a voz' });
    const sttTab = screen.getByRole('tab', { name: 'Voz a texto' });
    expect(ttsTab).toHaveAttribute('aria-selected', 'true');
    expect(sttTab).toHaveAttribute('aria-selected', 'false');
  });

  it('muestra aviso claro en modo "Voz a texto" si el navegador no soporta Web Speech API', async () => {
    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Voz a texto' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/no soporta el reconocimiento de voz/i);
  });

  it('persiste el texto del textarea en localStorage al escribir y cambiar entre modos', async () => {
    await act(async () => {
      render(<App />);
    });

    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Hola mundo persistente' } });

    fireEvent.click(screen.getByRole('tab', { name: 'Voz a texto' }));
    expect(textarea).toHaveValue('Hola mundo persistente');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).text).toBe('Hola mundo persistente');

    fireEvent.change(textarea, { target: { value: 'Texto editado en STT' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Texto a voz' }));
    expect(textarea).toHaveValue('Texto editado en STT');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).text).toBe('Texto editado en STT');
  });

  it('inicia/detiene grabación con Enter en "Voz a texto", vuelca transcripción, guarda y copia', async () => {
    const { MockSpeechRecognition, instances } = createMockSpeechRecognition();
    window.SpeechRecognition = MockSpeechRecognition;

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      configurable: true,
      value: { writeText },
    });

    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Voz a texto' }));
    const textarea = screen.getByRole('textbox');
    textarea.focus();

    // Primer Enter: iniciar grabación
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(instances).toHaveLength(1);
    const rec = instances[0];
    expect(rec.lang).toBe('es-ES');
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(/Grabando/i);

    // Simular resultado parcial + final
    act(() => {
      rec.onresult?.({
        results: [
          { isFinal: true, 0: { transcript: 'Hola desde voz' } },
          { isFinal: false, 0: { transcript: 'en prueba' } },
        ],
      });
    });

    expect(textarea).toHaveValue('Hola desde voz');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).text).toBe('Hola desde voz');

    // Segundo Enter: detener, volcar transcripción final+interim formateada, guardar y copiar
    await act(async () => {
      fireEvent.keyDown(textarea, { key: 'Enter' });
    });

    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(textarea).toHaveValue('Hola, desde voz en prueba.');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).text).toBe('Hola, desde voz en prueba.');
    expect(writeText).toHaveBeenCalledWith('Hola, desde voz en prueba.');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Texto copiado/i);
    });
  });

  it('usa fallback execCommand cuando navigator.clipboard.writeText falla', async () => {
    const { MockSpeechRecognition, instances } = createMockSpeechRecognition();
    window.webkitSpeechRecognition = MockSpeechRecognition;

    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      configurable: true,
      value: { writeText },
    });

    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', {
      writable: true,
      configurable: true,
      value: execCommand,
    });

    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Voz a texto' }));
    const textarea = screen.getByRole('textbox');
    textarea.focus();

    fireEvent.keyDown(textarea, { key: 'Enter' });
    act(() => {
      instances[0].onresult?.({
        results: [{ isFinal: true, 0: { transcript: 'Copia con fallback' } }],
      });
    });

    await act(async () => {
      fireEvent.keyDown(textarea, { key: 'Enter' });
    });

    expect(writeText).toHaveBeenCalledWith('Copia con fallback.');
    expect(execCommand).toHaveBeenCalledWith('copy');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Texto copiado/i);
    });
  });

  it('no activa grabación con Enter si el foco está en un botón', async () => {
    const { MockSpeechRecognition, instances } = createMockSpeechRecognition();
    window.SpeechRecognition = MockSpeechRecognition;

    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Voz a texto' }));
    const clearBtn = screen.getByRole('button', { name: 'Limpiar' });
    clearBtn.focus();

    fireEvent.keyDown(clearBtn, { key: 'Enter' });
    expect(instances).toHaveLength(0);
  });

  it('borra el texto anterior al iniciar una nueva grabación en "Voz a texto"', async () => {
    const { MockSpeechRecognition, instances } = createMockSpeechRecognition();
    window.SpeechRecognition = MockSpeechRecognition;

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      configurable: true,
      value: { writeText },
    });

    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Voz a texto' }));
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensaje anterior.' } });
    expect(textarea).toHaveValue('Mensaje anterior.');

    // Iniciar nueva grabación con el botón "Grabar voz"
    fireEvent.click(screen.getByRole('button', { name: 'Grabar voz' }));
    expect(textarea).toHaveValue('');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).text).toBe('');

    act(() => {
      instances[0].onresult?.({
        results: [{ isFinal: true, 0: { transcript: 'nuevo mensaje' } }],
      });
    });

    await act(async () => {
      fireEvent.keyDown(textarea, { key: 'Enter' });
    });

    expect(textarea).toHaveValue('Nuevo mensaje.');
    expect(writeText).toHaveBeenCalledWith('Nuevo mensaje.');
  });
});
