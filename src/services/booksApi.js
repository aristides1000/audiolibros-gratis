import {
  formatLanguageLabel,
  isSpanishEdition,
  normalizeCategoryTag,
  pickRandomSpanishWord,
  translateCategoryToSpanish,
} from '../utils/bookUtils';

export async function fetchOpenLibraryBooks(rawQuery, categoryFilter = '', page = 1) {
  const baseTerm = rawQuery || pickRandomSpanishWord();
  const qTerm = categoryFilter ? `${baseTerm} ${categoryFilter}`.trim() : baseTerm;
  const params = new URLSearchParams({
    q: qTerm,
    page: String(page),
    limit: '30',
    fields: 'key,title,author_name,cover_i,number_of_pages_median,ratings_average,first_publish_year,subject,language',
  });

  const res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`);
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
    const res = await fetch(url);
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
