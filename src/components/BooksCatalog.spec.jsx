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

  it('prioriza TXT, luego Buscar PDF (alias) y finalmente Buscar con IA, sin afectar el botón Formato', async () => {
    const onListenBookTxt = vi.fn();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('books_index.json')) {
        return Promise.resolve({
          ok: true,
          json: async () => [
            {
              id: 'war-and-peace--leo-tolstoy',
              title: 'War and Peace',
              author: 'Leo Tolstoy',
              category: 'General',
              language: 'es',
              url: 'https://aristides1000.github.io/libros-txt-vol1/books/war-and-peace--leo-tolstoy.txt',
            },
          ],
        });
      }
      if (String(url).includes('openlibrary.org/search.json')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            docs: [
              {
                key: '/works/OL1W',
                title: 'War and Peace',
                author_name: ['Leo Tolstoy'],
                first_publish_year: 1869,
                ratings_average: 4.8,
                language: ['eng'],
              },
              {
                key: '/works/OL2W',
                title: 'Crime and Punishment',
                author_name: ['Fyodor Dostoevsky'],
                first_publish_year: 1866,
                ratings_average: 4.6,
                language: ['eng'],
              },
              {
                key: '/works/OL3W',
                title: 'Unknown Experimental Novel',
                author_name: ['Jane Doe'],
                first_publish_year: 2020,
                ratings_average: 4.1,
                language: ['eng'],
              },
            ],
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ docs: [], items: [] }),
      });
    });

    await act(async () => {
      render(<BooksCatalog onListenBookTxt={onListenBookTxt} />);
    });

    // Prioridad 1: existe en TXT aunque también esté en book_aliases_es.json
    const txtAction = screen.getByText('▶ Escuchar TXT');
    fireEvent.click(txtAction);
    expect(onListenBookTxt).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();

    // Prioridad 2: no está en TXT, pero sí en book_aliases_es.json
    const pdfAction = screen.getByText('Buscar PDF');
    const pdfCard = pdfAction.closest('[role="button"]');
    const formatButton = pdfCard.querySelector('button[title^="Copiar formato"]');

    await act(async () => {
      fireEvent.click(formatButton);
    });
    expect(writeTextSpy).toHaveBeenCalledWith('Crime and Punishment--Fyodor Dostoevsky--1866');
    expect(openSpy).not.toHaveBeenCalled();

    fireEvent.click(pdfAction);
    expect(openSpy).toHaveBeenCalledWith(
      `https://www.google.com/search?q=${encodeURIComponent('Crimen y castigo filetype:pdf')}`,
      '_blank',
      'noopener,noreferrer'
    );

    // Prioridad 3: no está en TXT ni en book_aliases_es.json
    const aiAction = screen.getByText('Buscar con IA');
    fireEvent.click(aiAction);
    expect(openSpy).toHaveBeenCalledTimes(2);
    const [aiUrl, aiTarget, aiFeatures] = openSpy.mock.calls[1];
    expect(aiUrl).toContain('https://www.google.com/search?udm=50&hl=es&q=');
    expect(aiUrl).toContain('Unknown+Experimental+Novel');
    expect(aiTarget).toBe('_blank');
    expect(aiFeatures).toBe('noopener,noreferrer');
  });
});

