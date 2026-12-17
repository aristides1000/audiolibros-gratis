import { fetchAllTxtIndexes, fetchBookTextByUrl } from './txtRepoService';

describe('txtRepoService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetchAllTxtIndexes devuelve un mapa/objeto cuando el índice es válido', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { id: '1', title: 'Libro Demo', url: 'https://example.com/libro-demo.txt' },
      ],
    });

    const result = await fetchAllTxtIndexes();
    expect(globalThis.fetch).toHaveBeenCalled();
    expect(result).toBeTruthy();
  });

  it('fetchBookTextByUrl descarga y devuelve el texto del libro', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => 'Contenido del libro de prueba.',
    });

    const text = await fetchBookTextByUrl('https://example.com/libro-demo.txt');
    expect(globalThis.fetch).toHaveBeenCalledWith('https://example.com/libro-demo.txt');
    expect(text).toBe('Contenido del libro de prueba.');
  });

  it('fetchBookTextByUrl lanza error si la respuesta HTTP no es ok', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => '',
    });

    await expect(fetchBookTextByUrl('https://example.com/no-existe.txt')).rejects.toThrow();
  });
});
