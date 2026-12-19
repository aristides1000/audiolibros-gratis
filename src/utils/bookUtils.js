import {
  CATEGORY_TRANSLATIONS_ES,
  CATEGORY_WORD_REPLACEMENTS_ES,
  CURATED_SPANISH_WORDS,
  SESSION_WORD_KEY,
} from '../config/constants';

export function translateCategoryToSpanish(rawCategory) {
  const clean = String(rawCategory || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (CATEGORY_TRANSLATIONS_ES[lower]) return CATEGORY_TRANSLATIONS_ES[lower];

  let out = clean;
  for (const [regex, replacement] of CATEGORY_WORD_REPLACEMENTS_ES) {
    out = out.replace(regex, replacement);
  }
  out = out.replace(/\s{2,}/g, ' ').trim();
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function pickRandomSpanishWord(excludeWord = '') {
  const normalizedExclude = String(excludeWord || '').trim().toLowerCase();
  const pool = CURATED_SPANISH_WORDS.filter((w) => w.toLowerCase() !== normalizedExclude);
  const candidates = pool.length ? pool : CURATED_SPANISH_WORDS;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function getSessionSpanishWord() {
  let lastWord = '';
  try { lastWord = sessionStorage.getItem(SESSION_WORD_KEY) || ''; } catch {}
  const nextWord = pickRandomSpanishWord(lastWord);
  try { sessionStorage.setItem(SESSION_WORD_KEY, nextWord); } catch {}
  return nextWord;
}

export function saveSessionSpanishWord(word) {
  try { sessionStorage.setItem(SESSION_WORD_KEY, word); } catch {}
}

export function buildGoogleAiBookSearchUrl(title, authorsText) {
  const cleanTitle = (title || '').trim();
  const firstAuthor = (authorsText || '').split(',')[0].trim();
  const hasAuthor = firstAuthor && firstAuthor.toLowerCase() !== 'autor no especificado';
  const authorPart = hasAuthor ? ` de ${firstAuthor}` : '';
  const authorSlug = hasAuthor ? `${firstAuthor.toLowerCase().replace(/\s+/g, '+')}+` : '';

  const promptText =
    `dime con qué título salió a la venta el libro "${cleanTitle}"${authorPart} en español y me vas a dar el código en este formato: \n` +
    `https://www.google.com/search?q=%22resultado%22+${authorSlug}filetype%3Apdf`;

  return `https://www.google.com/search?udm=50&hl=es&q=${encodeURIComponent(promptText).replace(/%20/g, '+')}`;
}

export function normalizeAliasKey(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function findBookAliasEs(title, aliasesMap) {
  if (!aliasesMap || typeof aliasesMap !== 'object') return null;
  const key = normalizeAliasKey(title);
  if (!key) return null;

  if (Object.prototype.hasOwnProperty.call(aliasesMap, key)) {
    return aliasesMap[key];
  }

  for (const entry of Object.values(aliasesMap)) {
    if (!entry || typeof entry !== 'object') continue;
    if (normalizeAliasKey(entry.en) === key || normalizeAliasKey(entry.es) === key) {
      return entry;
    }
    if (Array.isArray(entry.aliases) && entry.aliases.some((alias) => normalizeAliasKey(alias) === key)) {
      return entry;
    }
  }

  return null;
}

export function buildGooglePdfSearchUrl(searchQuery) {
  const cleanQuery = String(searchQuery || '').trim();
  if (!cleanQuery) return 'https://www.google.com/';
  return `https://www.google.com/search?q=${encodeURIComponent(cleanQuery)}`;
}

export function isSpanishEdition(langsInput) {
  const langs = Array.isArray(langsInput) ? langsInput.map((l) => String(l).toLowerCase()) : [];
  return langs.some((code) => code === 'spa' || code === 'es' || code.startsWith('es-'));
}

export function formatLanguageLabel(langsInput) {
  if (Array.isArray(langsInput) && langsInput.length) {
    const cleanCodes = Array.from(new Set(langsInput.map((l) => String(l).trim().toUpperCase()).filter(Boolean)));
    if (cleanCodes.includes('SPA') || cleanCodes.includes('ES')) return 'Español';
    return cleanCodes.slice(0, 2).join(' / ');
  }
  return 'Español';
}

export function normalizeCategoryTag(rawCat) {
  return String(rawCat || '').replace(/\s+/g, ' ').trim();
}

export function buildBookDedupeKey(book) {
  const normTitle = String(book.title || '').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, ' ').trim();
  const firstAuthor = String(book.authors || '').split(',')[0].toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, ' ').trim();
  return `${normTitle}__${firstAuthor}`;
}

export function mergeBookLists(existing, incoming) {
  const mapByKey = new Map();
  for (const item of existing) mapByKey.set(buildBookDedupeKey(item), item);

  for (const next of incoming) {
    const key = buildBookDedupeKey(next);
    const prev = mapByKey.get(key);
    if (!prev) {
      mapByKey.set(key, next);
    } else if (next.isEs && !prev.isEs) {
      mapByKey.set(key, {
        ...next,
        id: next.id || prev.id,
        coverUrl: next.coverUrl || prev.coverUrl,
        ratingNum: next.ratingNum !== null ? next.ratingNum : prev.ratingNum,
        pages: next.pages || prev.pages,
        categories: Array.from(new Set([...(next.categories || []), ...(prev.categories || [])])).slice(0, 5),
      });
    } else {
      mapByKey.set(key, {
        ...prev,
        id: prev.id || next.id,
        coverUrl: prev.coverUrl || next.coverUrl,
        ratingNum: prev.ratingNum !== null ? prev.ratingNum : next.ratingNum,
        pages: prev.pages || next.pages,
        categories: Array.from(new Set([...(prev.categories || []), ...(next.categories || [])])).slice(0, 5),
      });
    }
  }
  return Array.from(mapByKey.values());
}

export function sortByRatingDescNullsLast(a, b) {
  const hasA = typeof a.ratingNum === 'number' && !Number.isNaN(a.ratingNum);
  const hasB = typeof b.ratingNum === 'number' && !Number.isNaN(b.ratingNum);
  if (hasA && hasB) {
    if (b.ratingNum !== a.ratingNum) return b.ratingNum - a.ratingNum;
    return Number(b.isEs) - Number(a.isEs);
  }
  if (hasA && !hasB) return -1;
  if (!hasA && hasB) return 1;
  return Number(b.isEs) - Number(a.isEs);
}

export function buildBookFilename(book) {
  const sanitize = (value) =>
    String(value || '')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const title = sanitize(book?.title);
  if (!title) return '';

  const firstAuthor = sanitize(String(book?.authors || '').split(',')[0]);
  const hasValidAuthor =
    firstAuthor &&
    !['autor no especificado', 'desconocido', 'unknown'].includes(firstAuthor.toLowerCase());

  const year = sanitize(book?.year);
  const parts = [title];
  if (hasValidAuthor) parts.push(firstAuthor);
  if (year) parts.push(year);

  return parts.join('--');
}
