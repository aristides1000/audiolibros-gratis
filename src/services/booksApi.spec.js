import { deduplicateBooks } from './booksApi';

describe('deduplicateBooks', () => {
  it('reduce el mismo libro repetido en las 3 fuentes con distintos años a 1 sola tarjeta y conserva la más completa', () => {
    const books = [
      {
        id: 'ol-1',
        title: 'War and Peace',
        authors: 'Leo Tolstoy',
        year: '1869',
        pages: 1225,
        ratingNum: 4.5,
        coverUrl: '',
        description: 'Sin descripción disponible.',
        isEs: false,
        langLabel: 'EN',
      },
      {
        id: 'gb-1',
        title: 'War and Peace!',
        authors: 'Leo Tolstoy',
        year: '1998',
        pages: 1200,
        ratingNum: 4.4,
        coverUrl: 'https://books.google.com/cover.jpg',
        description: 'Edición clásica traducida al español con prólogo histórico.',
        isEs: true,
        langLabel: 'Español',
      },
      {
        id: 'gutenberg-2600',
        title: 'war and peace',
        authors: 'Leo Tolstoy',
        year: '',
        pages: null,
        ratingNum: null,
        coverUrl: 'https://gutenberg.org/cover.jpg',
        description: 'Novela épica ambientada en la Rusia napoleónica.',
        isEs: false,
        langLabel: 'EN',
      },
    ];

    const result = deduplicateBooks(books);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('gb-1');
    expect(result[0].coverUrl).toBe('https://books.google.com/cover.jpg');
    expect(result[0].isEs).toBe(true);
    expect(result[0].description).toBe('Edición clásica traducida al español con prólogo histórico.');
  });

  it('en empate exacto conserva la edición con año más antiguo', () => {
    const books = [
      {
        id: 'new-edition',
        title: 'Crimen y castigo',
        authors: 'Fiódor Dostoyevski',
        year: '2021',
        pages: 650,
        ratingNum: 4.7,
        coverUrl: 'https://example.com/new.jpg',
        description: 'Sinopsis completa de la obra.',
        isEs: true,
        langLabel: 'Español',
      },
      {
        id: 'old-edition',
        title: 'Crimen y Castigo',
        authors: 'Fiodor Dostoyevski',
        year: '1866',
        pages: 650,
        ratingNum: 4.7,
        coverUrl: 'https://example.com/old.jpg',
        description: 'Sinopsis completa de la obra.',
        isEs: true,
        langLabel: 'Español',
      },
    ];

    const result = deduplicateBooks(books);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('old-edition');
    expect(result[0].year).toBe('1866');
  });
});
