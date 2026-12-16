import { TXT_REPOS } from '../config/constants';

export async function fetchAllTxtIndexes() {
  const merged = {};
  await Promise.all(
    TXT_REPOS.map(async (repo) => {
      try {
        const res = await fetch(repo.indexUrl);
        if (!res.ok) return;
        const data = await res.json();
        for (const [bookId, meta] of Object.entries(data || {})) {
          merged[bookId] = {
            ...meta,
            source: meta.source || `${repo.baseUrl}/${meta.file || `books/${bookId}.txt`}`,
          };
        }
      } catch {
        // Silencioso mientras el repo vol1 aún no tenga books_index.json publicado
      }
    })
  );
  return merged;
}

export async function fetchBookTextByUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar el texto (${res.status})`);
  return res.text();
}
