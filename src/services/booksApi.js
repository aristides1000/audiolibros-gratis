import {
  formatLanguageLabel,
  isSpanishEdition,
  normalizeCategoryTag,
  pickRandomSpanishWord,
  translateCategoryToSpanish,
} from '../utils/bookUtils';

const API_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url, timeoutMs = API_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOpenLibraryBooks(rawQuery, categoryFilter = '', page = 1) {
  const baseTerm = rawQuery || pickRandomSpanishWord();
  const qTerm = categoryFilter ? `${baseTerm} ${categoryFilter}`.trim() : baseTerm;
  const params = new URLSearchParams({
    q: qTerm,
    page: String(page),
    limit: '30',
    fields: 'key,title,author_name,cover_i,number_of_pages_median,ratings_average,first_publish_year,subject,language',
  });

  const res = await fetchWithTimeout(`https://openlibrary.org/search.json?${params.toString()}`);
  if (!res.ok) throw new Error(`Open Library HTTP ${res.status}`);

  const data = await res.json();
  const docs = Array.isArray(data.docs) ? data.docs : [];

  return docs
    .filter((doc) => doc?.title)
    .map((doc) => {
      const id = doc.key ? String(doc.key).replace('/works/', '') : '';
      const title = String(doc.title).trim();
      const authors = Array.isArray(doc.author_name) && doc.author_name.length
        ? doc.author_name.slice(0, 2).join(', ')
        : 'Autor no especificado';
      const pages = typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
        ? doc.number_of_pages_median
        : null;
      const ratingNum = typeof doc.ratings_average === 'number' && doc.ratings_average > 0
        ? doc.ratings_average
        : null;
      const categories = Array.isArray(doc.subject)
        ? doc.subject.map((s) => normalizeCategoryTag(s)).filter(Boolean).slice(0, 5)
        : [];
      const coverUrl = doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : '';
      const yearText = doc.first_publish_year ? `Publicado en ${doc.first_publish_year}.` : '';
      const year = doc.first_publish_year ? String(doc.first_publish_year).trim() : '';
      const subjectsText = categories.length
        ? `Temas: ${categories.slice(0, 3).map(translateCategoryToSpanish).join(', ')}.`
        : '';

      return {
        id,
        title,
        authors,
        year,
        pages,
        ratingNum,
        categories,
        coverUrl,
        description: [yearText, subjectsText].filter(Boolean).join(' ') || 'Sin descripción disponible.',
        isEs: isSpanishEdition(doc.language),
        langLabel: formatLanguageLabel(doc.language),
      };
    })
    .sort((a, b) => Number(b.isEs) - Number(a.isEs));
}

export async function fetchGoogleBooks(rawQuery, categoryFilter = '', startIndex = 0) {
  const baseTerm = rawQuery || pickRandomSpanishWord();
  const fullQuery = categoryFilter ? `${baseTerm} subject:${categoryFilter}` : baseTerm;

  const fetchLang = async (lang) => {
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(fullQuery)}&langRestrict=${lang}&startIndex=${startIndex}&maxResults=12`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.items) ? data.items.map((item) => ({ item, lang })) : [];
  };

  const [esList, enList, frList] = await Promise.all([fetchLang('es'), fetchLang('en'), fetchLang('fr')]);

  return [...esList, ...enList, ...frList]
    .map(({ item, lang }) => {
      const info = item.volumeInfo || {};
      const title = (info.title || '').trim();
      if (!title) return null;

      const authors = Array.isArray(info.authors) && info.authors.length
        ? info.authors.slice(0, 2).join(', ')
        : 'Autor no especificado';
      const yearMatch = String(info.publishedDate || '').match(/\b(1[5-9]\d{2}|20\d{2})\b/);
      const year = yearMatch ? yearMatch[1] : '';
      const pages = typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null;
      const ratingNum = typeof info.averageRating === 'number' && info.averageRating > 0 ? info.averageRating : null;
      const categories = Array.isArray(info.categories)
        ? info.categories.map((c) => normalizeCategoryTag(c)).filter(Boolean)
        : [];
      const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || '';
      const coverUrl = rawThumb ? rawThumb.replace(/^http:\/\//i, 'https://').replace('&edge=curl', '') : '';
      const detectedCode = (info.language || lang || '').toUpperCase();

      return {
        id: item.id || '',
        title,
        authors,
        year,
        pages,
        ratingNum,
        categories,
        coverUrl,
        description:
          (info.description || '').trim() ||
          [
            info.publishedDate ? `Publicado en ${info.publishedDate}.` : '',
            info.publisher ? `Editorial: ${info.publisher}.` : '',
          ].filter(Boolean).join(' ') ||
          'Sin descripción disponible.',
        isEs: lang === 'es' || detectedCode === 'ES',
        langLabel: lang === 'es' || detectedCode === 'ES' ? 'Español' : detectedCode || 'Otro idioma',
      };
    })
    .filter(Boolean);
}

function normalizeTextForDedupe(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}


function extractFirstAuthorSurname(authorsText = '') {
  const firstAuthor = String(authorsText || '').split(',')[0].trim();
  const normalized = normalizeTextForDedupe(firstAuthor);
  if (
    !normalized ||
    normalized === 'autor no especificado' ||
    normalized === 'desconocido' ||
    normalized === 'unknown'
  ) {
    return '';
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return tokens.length ? tokens[tokens.length - 1] : '';
}

function parseNumericYear(yearValue) {
  const match = String(yearValue || '').match(/\b(1[4-9]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function computeBookQualityScore(book) {
  let score = 0;
  if (typeof book?.coverUrl === 'string' && book.coverUrl.trim().length > 0) score += 4;
  if (book?.isEs) score += 3;
  const desc = String(book?.description || '').trim();
  if (desc && desc !== 'Sin descripción disponible.') score += 2;
  if (parseNumericYear(book?.year) !== null) score += 1;
  if (typeof book?.pages === 'number' && book.pages > 0) score += 1;
  if (typeof book?.ratingNum === 'number' && !Number.isNaN(book.ratingNum)) score += 1;
  return score;
}


export function deduplicateBooks(books) {
  if (!Array.isArray(books) || !books.length) return [];

  const winners = new Map();

  for (const book of books) {
    if (!book || !book.title) continue;
    const normTitle = normalizeTextForDedupe(book.title).replace(/\s+/g, '');
    if (!normTitle) continue;
    const surname = extractFirstAuthorSurname(book.authors);
    const key = surname ? `${normTitle}__${surname}` : normTitle;

    if (!winners.has(key)) {
      winners.set(key, book);
      continue;
    }

    const currentBest = winners.get(key);
    const bestScore = computeBookQualityScore(currentBest);
    const nextScore = computeBookQualityScore(book);

    if (nextScore > bestScore) {
      winners.set(key, book);
    } else if (nextScore === bestScore) {
      const bestYear = parseNumericYear(currentBest.year);
      const nextYear = parseNumericYear(book.year);
      if (bestYear !== null && nextYear !== null && nextYear < bestYear) {
        winners.set(key, book);
      }
    }
  }

  return Array.from(winners.values());
}

export async function fetchAllCatalogBooks(rawQuery, categoryFilter = '', page = 1) {
  const startIndex = Math.max(0, (page - 1) * 12);
  const sources = [
    { name: 'Open Library', promise: fetchOpenLibraryBooks(rawQuery, categoryFilter, page) },
    { name: 'Google Books', promise: fetchGoogleBooks(rawQuery, categoryFilter, startIndex) },
  ];

  const settled = await Promise.allSettled(sources.map((s) => s.promise));
  const combined = [];

  settled.forEach((result, idx) => {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      combined.push(...result.value);
    } else if (result.status === 'rejected') {
      console.warn(`Fuente ${sources[idx].name} no disponible:`, result.reason);
    }
  });

  return deduplicateBooks(combined);
}
