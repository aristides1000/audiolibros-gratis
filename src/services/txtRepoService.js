import { TXT_REPOS } from '../config/constants';

export async function fetchAllTxtIndexes() {
  const merged = {};
  await Promise.all(
    TXT_REPOS.map(async (repo) => {
      try {
        const res = await fetch(repo.indexUrl);
        if (!res.ok) return;
        const data = await res.json();

        const entries = Array.isArray(data)
          ? data.map((meta) => [meta?.id || meta?.slug, meta])
          : Object.entries(data || {});

        for (const [rawId, meta] of entries) {
          if (!rawId || !meta) continue;
          const relativePath = meta.file || meta.path || `books/${rawId}.txt`;
          merged[rawId] = {
            ...meta,
            source: meta.source || meta.url || `${repo.baseUrl}/${relativePath}`,
          };
        }
      } catch {
        // Silencioso mientras el repo aún no tenga books_index.json publicado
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
