import {
  isWindowsOS,
  stripEmojisAndMarkdown,
  cleanTextForTTS,
  prepareTextForSpeech,
  escapeHTML,
} from './textUtils';

describe('textUtils', () => {
  const originalUserAgent = navigator.userAgent;

  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
  });

  it('detecta Windows correctamente en isWindowsOS', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      configurable: true,
    });
    expect(isWindowsOS()).toBe(true);

    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (X11; Linux x86_64)',
      configurable: true,
    });
    expect(isWindowsOS()).toBe(false);
  });

  it('elimina emojis y sintaxis básica de markdown en stripEmojisAndMarkdown', () => {
    const result = stripEmojisAndMarkdown('**Hola** 🚀 *mundo*');
    expect(result).toContain('Hola');
    expect(result).toContain('mundo');
    expect(result).not.toContain('**');
    expect(result).not.toContain('🚀');
  });

  it('limpia texto para TTS y devuelve string en cleanTextForTTS', () => {
    const result = cleanTextForTTS('  Hola\n\n  mundo   ');
    expect(typeof result).toBe('string');
    expect(result).toContain('Hola');
    expect(result).toContain('mundo');
  });

  it('prepara un bloque de texto para síntesis en prepareTextForSpeech', () => {
    const result = prepareTextForSpeech('Texto de prueba.');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('escapa caracteres HTML peligrosos en escapeHTML', () => {
    const escaped = escapeHTML('<script>alert("x")</script>');
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
  });

  it('respeta saltos de línea y párrafos cuando preserveFormatting es true', () => {
    const input = 'Capítulo 1\r\n\r\n\r\nPrimer párrafo.\nSegunda línea.   ';
    const result = cleanTextForTTS(input, { preserveFormatting: true });
    expect(result).toBe('Capítulo 1\n\nPrimer párrafo.\nSegunda línea.');
  });
});
