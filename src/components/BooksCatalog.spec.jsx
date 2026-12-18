import { act, fireEvent, render, screen } from '@testing-library/react';
import BooksCatalog from './BooksCatalog';

describe('BooksCatalog', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('books_index.json')) {
        return Promise.resolve({
          ok: true,
          json: async () => [
            {
              id: 'huasipungo--jorge-icaza',
              title: 'Huasipungo',
              author: 'Jorge Icaza',
              category: 'General',
              language: 'es',
              url: 'https://aristides1000.github.io/libros-txt-vol1/books/huasipungo--jorge-icaza.txt',
              words: 53755,
              size_kb: 328.4,
            },
          ],
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ docs: [], items: [] }),
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza el catálogo con la casilla TXT desmarcada por defecto', async () => {
    const onListenBookTxt = vi.fn();
    await act(async () => {
      render(<BooksCatalog onListenBookTxt={onListenBookTxt} />);
    });

    const checkbox = screen.getByLabelText(/Mostrar solo libros listos para escuchar/i);
    expect(checkbox).not.toBeChecked();
  });

  it('muestra todos los libros disponibles al marcar la casilla TXT', async () => {
    const onListenBookTxt = vi.fn();
    await act(async () => {
      render(<BooksCatalog onListenBookTxt={onListenBookTxt} />);
    });

    const checkbox = screen.getByLabelText(/Mostrar solo libros listos para escuchar/i);
    await act(async () => {
      fireEvent.click(checkbox);
    });

    expect(checkbox).toBeChecked();
    expect(screen.getByText('Huasipungo')).toBeInTheDocument();
    expect(screen.getByText('▶ Escuchar TXT')).toBeInTheDocument();
  });
});

