import { act, render } from '@testing-library/react';
import App from './App';

describe('App', () => {
  beforeEach(() => {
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza la aplicación principal sin errores', async () => {
    let container;
    await act(async () => {
      ({ container } = render(<App />));
    });
    expect(container.firstChild).toBeTruthy();
  });
});
