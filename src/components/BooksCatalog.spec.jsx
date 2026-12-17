import { act, render } from '@testing-library/react';
import BooksCatalog from './BooksCatalog';

describe('BooksCatalog', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ docs: [], items: [] }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza el catálogo sin errores', async () => {
    const onListenBookTxt = vi.fn();
    let container;
    await act(async () => {
      ({ container } = render(<BooksCatalog onListenBookTxt={onListenBookTxt} />));
    });
    expect(container.firstChild).toBeTruthy();
  });
});
