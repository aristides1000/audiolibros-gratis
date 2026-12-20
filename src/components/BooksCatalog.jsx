import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_SIZE } from '../config/constants';
import bookAliasesEs from '../data/book_aliases_es.json';
import {
  deduplicateBooks,
  fetchAllCatalogBooks,
  fetchGoogleBooks,
  fetchOpenLibraryBooks,
} from '../services/booksApi';
import { fetchAllTxtIndexes } from '../services/txtRepoService';
import {
  buildBookFilename,
  buildGoogleAiBookSearchUrl,
  buildGooglePdfSearchUrl,
  findBookAliasEs,
  getSessionSpanishWord,
  normalizeCategoryTag,
  pickRandomSpanishWord,
  saveSessionSpanishWord,
  sortByRatingDescNullsLast,
  translateCategoryToSpanish,
} from '../utils/bookUtils';
import {
  computeProgressMetrics,
  formatCompletionLabel,
  getBookProgressKey,
  loadAllBookProgress,
} from '../utils/progressUtils';

function slugifyTitle(text = '') {
  return text
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isUsableAuthor(author = '') {
  const clean = String(author || '').trim();
  if (!clean) return false;
  if (/^\d{4}$/.test(clean)) return false;
  const lower = clean.toLowerCase();
  return !['autor no especificado', 'desconocido', 'unknown', 'anonimo', 'anónimo'].includes(lower);
}

function normalizeYear(value = '') {
  const match = String(value || '').match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function buildTxtSearchQuery(title, author, year) {
  const parts = [String(title || '').trim()];
  if (isUsableAuthor(author)) {
    parts.push(String(author).trim());
  } else if (year) {
    parts.push(String(year).trim());
  }
  return parts.filter(Boolean).join(' ').trim();
}

const TITLE_STOPWORDS = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'en', 'y', 'o', 'a', 'the', 'of', 'and', 'in']);

function getSignificantTokens(slug = '') {
  return slug
    .split('-')
    .filter((token) => token.length > 0 && !TITLE_STOPWORDS.has(token));
}

function pickBestCoverMatch(candidates, title, author, year = '') {
  if (!Array.isArray(candidates) || !candidates.length) return null;

  const targetTitle = slugifyTitle(title);
  if (!targetTitle) return null;

  const targetTokens = getSignificantTokens(targetTitle);
  const hasAuthor = isUsableAuthor(author);
  const targetAuthor = hasAuthor ? slugifyTitle(author) : '';
  const targetAuthorTokens = hasAuthor ? getSignificantTokens(targetAuthor) : [];
  const targetYear = normalizeYear(year);

  const scored = candidates
    .map((item) => {
      const itemTitle = slugifyTitle(item?.title || '');
      if (!itemTitle) return null;

      const itemAuthor = slugifyTitle(item?.authors || '');
      const itemCombinedTokens = `${itemTitle}-${itemAuthor}`.split('-');
      const itemAuthorTokens = itemAuthor.split('-');
      const itemYear = normalizeYear(item?.year);

      let titleScore = 0;
      if (itemTitle === targetTitle) {
        titleScore = 24;
      } else if (itemTitle.includes(targetTitle) || targetTitle.includes(itemTitle)) {
        const minLen = Math.min(itemTitle.length, targetTitle.length);
        if (minLen >= 4) {
          titleScore = 14;
        }
      }

      if (titleScore === 0 && targetTokens.length > 0) {
        const matchedCount = targetTokens.filter((tok) => itemCombinedTokens.includes(tok)).length;
        const ratio = matchedCount / targetTokens.length;
        if (ratio === 1) {
          titleScore = 16;
        } else if (ratio >= 0.7 && matchedCount >= 2) {
          titleScore = 10;
        }
      }

      if (titleScore === 0) return null;

      let authorScore = 0;
      if (hasAuthor && itemAuthor) {
        if (itemAuthor === targetAuthor || itemAuthor.includes(targetAuthor) || targetAuthor.includes(itemAuthor)) {
          authorScore = 16;
        } else if (targetAuthorTokens.length > 0) {
          const authorHits = targetAuthorTokens.filter((tok) => itemAuthorTokens.includes(tok)).length;
          if (authorHits > 0) {
            authorScore = 8 + authorHits * 2;
          }
        }
      }

      let yearScore = 0;
      if (targetYear && itemYear) {
        const diff = Math.abs(targetYear - itemYear);
        if (diff === 0) yearScore = 8;
        else if (diff <= 2) yearScore = 4;
      }

      const tieBreak = (item?.coverUrl ? 4 : 0) + (item?.isEs ? 1 : 0);

      return {
        item,
        score: titleScore + authorScore + yearScore + tieBreak,
        hasAuthorMatch: authorScore > 0,
        hasExactTitle: itemTitle === targetTitle,
      };
    })
    .filter(Boolean);

  if (!scored.length) return null;

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (Number(b.hasAuthorMatch) !== Number(a.hasAuthorMatch)) {
      return Number(b.hasAuthorMatch) - Number(a.hasAuthorMatch);
    }
    return Number(b.hasExactTitle) - Number(a.hasExactTitle);
  });

  const best = scored[0];
  if (hasAuthor && !best.hasAuthorMatch && !best.hasExactTitle) {
    return null;
  }

  return best.item;
}

export default function BooksCatalog({ onListenBookTxt, onBackToReader, progressVersion = 0 }) {
  const [query, setQuery] = useState(() => getSessionSpanishWord());
  const [selectedCategory, setSelectedCategory] = useState('');
  const [minRating, setMinRating] = useState(0);
  const [onlyAvailableTxt, setOnlyAvailableTxt] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [txtIndex, setTxtIndex] = useState({});
  const [txtMetaById, setTxtMetaById] = useState({});
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [statusText, setStatusText] = useState('Cargando libros...');
  const [isLoading, setIsLoading] = useState(false);
  const [canFetchMore, setCanFetchMore] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  const apiPageRef = useRef(1);
  const catalogRef = useRef([]);
  const canFetchMoreRef = useRef(true);
  const isLoadingRef = useRef(false);
  const sentinelRef = useRef(null);
  const enrichedIdsRef = useRef(new Set());

  const savedProgressMap = useMemo(() => {
    void progressVersion;
    return loadAllBookProgress();
  }, [progressVersion]);

  useEffect(() => {
    fetchAllTxtIndexes().then(setTxtIndex);
  }, []);

  const findTxtEntry = useMemo(() => {
    const byTitleAndAuthor = {};
    const byTitle = {};

    for (const [id, meta] of Object.entries(txtIndex)) {
      const baseTitle = slugifyTitle(meta?.title || id.split('--')[0]);
      const baseAuthor = slugifyTitle(meta?.author || id.split('--')[1] || '');

      if (baseTitle && baseAuthor) {
        byTitleAndAuthor[`${baseTitle}--${baseAuthor}`] = meta;
      }
      if (baseTitle && !byTitle[baseTitle]) {
        byTitle[baseTitle] = meta;
      }
    }

    return (book) => {
      if (book.id && txtIndex[book.id]) return txtIndex[book.id];

      const titleSlug = slugifyTitle(book.title);
      if (!titleSlug) return null;

      if (txtIndex[titleSlug]) return txtIndex[titleSlug];

      const authorSlug = slugifyTitle(book.authors);
      if (authorSlug && byTitleAndAuthor[`${titleSlug}--${authorSlug}`]) {
        return byTitleAndAuthor[`${titleSlug}--${authorSlug}`];
      }

      const titleMeta = byTitle[titleSlug];
      if (titleMeta) {
        const metaAuthor = slugifyTitle(titleMeta.author || '');
        const bookHasNoAuthor =
          !authorSlug || authorSlug.includes('no-especificado') || authorSlug.includes('desconocido');
        if (!metaAuthor || bookHasNoAuthor || authorSlug === metaAuthor) {
          return titleMeta;
        }
      }

      return null;
    };
  }, [txtIndex]);

  const availableTxtBooks = useMemo(() => {
    return Object.entries(txtIndex)
      .map(([id, meta]) => {
        const enriched = txtMetaById[id] || {};
        const lang = (meta?.language || 'es').toLowerCase();
        const isEs = lang.startsWith('es');
        const details = [];
        if (meta?.words) details.push(`${Number(meta.words).toLocaleString('es-ES')} palabras`);
        if (meta?.size_kb) details.push(`${meta.size_kb} KB`);
        if (meta?.year) details.push(`Año ${meta.year}`);

        const rawCategory = meta?.category ? [meta.category] : [];
        const categories =
          Array.isArray(enriched.categories) && enriched.categories.length > 0
            ? enriched.categories
            : rawCategory;

        return {
          id,
          title: meta?.title || id,
          authors: meta?.author || 'Autor no especificado',
          categories,
          description: details.length
            ? `Listo para escuchar al instante • ${details.join(' • ')}.`
            : 'Texto disponible en el repositorio para escuchar al instante.',
          coverUrl: meta?.coverUrl || meta?.cover || enriched.coverUrl || null,
          pages: enriched.pages ?? null,
          ratingNum: enriched.ratingNum ?? null,
          isEs,
          langLabel: isEs ? 'ES' : lang.toUpperCase(),
          year: meta?.year || '',
        };
      })
      .sort((a, b) => a.title.localeCompare(b.title, 'es'));
  }, [txtIndex, txtMetaById]);

  useEffect(() => {
    if (!onlyAvailableTxt) return;

    const toFetch = Object.entries(txtIndex).filter(([id, meta]) => {
      if (meta?.coverUrl || meta?.cover) return false;
      return !enrichedIdsRef.current.has(id);
    });

    if (!toFetch.length) return;

    let cancelled = false;

    const enrichCovers = async () => {
      for (const [id, meta] of toFetch) {
        if (cancelled) return;
        enrichedIdsRef.current.add(id);

        const title = meta?.title || id;
        const author = meta?.author || '';
        const year = meta?.year || '';
        const searchQuery = buildTxtSearchQuery(title, author, year);
        let match = null;

        try {
          const olResults = await fetchOpenLibraryBooks(searchQuery, '', 1);
          match = pickBestCoverMatch(olResults, title, author, year);
        } catch {
          // Continúa con Google Books si Open Library falla
        }

        if (!match?.coverUrl) {
          try {
            const gbResults = await fetchGoogleBooks(searchQuery, '', 0);
            const gbMatch = pickBestCoverMatch(gbResults, title, author, year);
            if (gbMatch?.coverUrl || !match) {
              match = gbMatch;
            }
          } catch {
            // Sin portada disponible
          }
        }

        if (!cancelled && match) {
          setTxtMetaById((prev) => ({
            ...prev,
            [id]: {
              coverUrl: match.coverUrl || null,
              pages: match.pages ?? null,
              ratingNum: match.ratingNum ?? null,
              categories: match.categories || [],
            },
          }));
        }
      }
    };

    enrichCovers();
    return () => {
      cancelled = true;
    };
  }, [onlyAvailableTxt, txtIndex]);

  const categories = useMemo(() => {
    const sourceList = onlyAvailableTxt ? availableTxtBooks : catalog;
    const map = new Map();
    for (const book of sourceList) {
      for (const cat of book.categories || []) {
        const clean = normalizeCategoryTag(cat);
        if (clean && !map.has(clean)) {
          map.set(clean, translateCategoryToSpanish(clean));
        }
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [availableTxtBooks, catalog, onlyAvailableTxt]);

  const filteredBooks = useMemo(() => {
    if (onlyAvailableTxt) {
      return availableTxtBooks;
    }

    const catLower = selectedCategory.trim().toLowerCase();
    return catalog
      .filter((book) => {
        const matchesCat =
          !catLower ||
          (book.categories || []).some((c) => {
            const cL = c.toLowerCase();
            return cL === catLower || cL.includes(catLower) || catLower.includes(cL);
          });
        const matchesRating = minRating <= 0 || (book.ratingNum !== null && book.ratingNum >= minRating);
        return matchesCat && matchesRating;
      })
      .sort(sortByRatingDescNullsLast);
  }, [availableTxtBooks, catalog, onlyAvailableTxt, selectedCategory, minRating]);

  const visibleBooks = useMemo(
    () => (onlyAvailableTxt ? filteredBooks : filteredBooks.slice(0, visibleLimit)),
    [filteredBooks, onlyAvailableTxt, visibleLimit]
  );

  const updateStatusSummary = useCallback((sourceName, totalMatching, shownList, currentQuery, currentCat, currentMinRating) => {
    const spanishCount = shownList.filter((b) => b.isEs).length;
    const parts = [];
    if (currentQuery.trim()) parts.push(`Palabra: "${currentQuery.trim()}"`);
    parts.push(`Mostrando ${shownList.length} de ${totalMatching} libro(s) (${spanishCount} en español • ${sourceName})`);
    parts.push('Mejor rating primero • sin rating al final');
    if (currentCat) parts.push(`Categoría: ${translateCategoryToSpanish(currentCat)}`);
    if (currentMinRating > 0) parts.push(`Rating ${currentMinRating.toFixed(1)}+`);
    setStatusText(`${parts.join(' • ')}.`);
  }, []);

  const fetchNextBatch = useCallback(async (q, cat) => {
    if (isLoadingRef.current || !canFetchMoreRef.current) return;
    isLoadingRef.current = true;
    setIsLoading(true);

    const prevLen = catalogRef.current.length;
    const sourceName = 'Open Library + Google Books';
    let batch = [];

    try {
      batch = await fetchAllCatalogBooks(q, cat, apiPageRef.current);
      apiPageRef.current += 1;
    } catch (err) {
      console.error('Error al cargar libros:', err);
    }

    if (!batch.length) {
      canFetchMoreRef.current = false;
      setCanFetchMore(false);
    } else {
      const merged = deduplicateBooks([...catalogRef.current, ...batch]);
      if (merged.length === prevLen) {
        canFetchMoreRef.current = false;
        setCanFetchMore(false);
      }
      catalogRef.current = merged;
      setCatalog(merged);
    }

    isLoadingRef.current = false;
    setIsLoading(false);
    return sourceName;
  }, []);

  const resetAndLoad = useCallback(async (qOverride = null, catOverride = null) => {
    const q = (qOverride !== null ? qOverride : query).trim().replace(/\s+/g, ' ');
    const cat = (catOverride !== null ? catOverride : selectedCategory).trim();
    catalogRef.current = [];
    setCatalog([]);
    setVisibleLimit(PAGE_SIZE);
    apiPageRef.current = 1;
    canFetchMoreRef.current = true;
    setCanFetchMore(true);
    isLoadingRef.current = false;
    setStatusText('Buscando libros y traduciendo categorías...');

    await fetchNextBatch(q, cat);
    let safety = 0;
    while (catalogRef.current.length < PAGE_SIZE && canFetchMoreRef.current && safety < 2) {
      safety += 1;
      await fetchNextBatch(q, cat);
    }
  }, [fetchNextBatch, query, selectedCategory]);

  const handleCopyFormat = async (e, book, cardKey) => {
    e.stopPropagation();
    const filename = buildBookFilename(book);
    if (!filename) return;

    try {
      await navigator.clipboard.writeText(filename);
    } catch {
      const input = document.createElement('textarea');
      input.value = filename;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }

    setCopiedKey(cardKey);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === cardKey ? '' : prev));
    }, 1600);
  };

  useEffect(() => {
    resetAndLoad(query, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (onlyAvailableTxt) {
      setStatusText(
        availableTxtBooks.length > 0
          ? `Mostrando los ${availableTxtBooks.length} libro(s) disponibles en el repositorio TXT para escuchar al instante.`
          : 'Aún no hay libros disponibles en el repositorio TXT.'
      );
      return;
    }

    if (isLoading) {
      setStatusText(
        catalog.length > 0
          ? `Mostrando ${visibleBooks.length} libro(s) • Cargando más desde Open Library y Google Books...`
          : 'Buscando libros en Open Library y Google Books...'
      );
      return;
    }

    if (catalog.length > 0) {
      updateStatusSummary('Open Library + Google Books', filteredBooks.length, visibleBooks, query, selectedCategory, minRating);
    } else {
      setStatusText('No se encontraron libros con esos filtros.');
    }
  }, [availableTxtBooks.length, catalog.length, filteredBooks.length, isLoading, minRating, onlyAvailableTxt, query, selectedCategory, updateStatusSummary, visibleBooks]);

  const handleLoadMore = useCallback(async () => {
    if (onlyAvailableTxt || isLoadingRef.current) return;
    setVisibleLimit((prev) => prev + PAGE_SIZE);
    if (visibleLimit + PAGE_SIZE > filteredBooks.length && canFetchMoreRef.current) {
      await fetchNextBatch(query, selectedCategory);
    }
  }, [fetchNextBatch, filteredBooks.length, onlyAvailableTxt, query, selectedCategory, visibleLimit]);

  useEffect(() => {
    if (onlyAvailableTxt || !('IntersectionObserver' in window) || !sentinelRef.current) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isLoadingRef.current) {
          if (visibleLimit < filteredBooks.length || canFetchMoreRef.current) {
            handleLoadMore();
          }
        }
      },
      { rootMargin: '220px 0px' }
    );
    obs.observe(sentinelRef.current);
    return () => obs.disconnect();
  }, [filteredBooks.length, handleLoadMore, onlyAvailableTxt, visibleLimit]);

  const handleRandomWord = () => {
    const word = pickRandomSpanishWord(query);
    saveSessionSpanishWord(word);
    setOnlyAvailableTxt(false);
    setQuery(word);
    resetAndLoad(word, selectedCategory);
  };

  return (
    <section id="seccion-libros" className="scroll-mt-20 bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col gap-5">
      <div className="flex flex-col gap-1 border-b border-slate-800 pb-4">
        <span className="inline-block w-fit text-[11px] font-semibold uppercase tracking-wider text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 px-2.5 py-0.5 rounded-full mb-1">
          Búsqueda Asistida con IA en Google • Open Library + Google Books
        </span>
        <h2 className="text-xl font-bold text-white">Catálogo de libros por búsqueda, categoría y rating</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Si el libro ya tiene texto en <code className="text-emerald-300 font-mono">libros-txt-vol1</code>, puedes escucharlo al instante. Si no, haz clic para buscarlo con IA en Google (<code className="text-indigo-300 font-mono">udm=50&amp;hl=es</code>).
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setOnlyAvailableTxt(false);
          resetAndLoad();
        }}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-slate-950/60 border border-slate-800/90 rounded-2xl p-4"
      >
        <div className="md:col-span-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="bookQueryInput" className="text-xs font-medium text-slate-300">Buscar</label>
            <button type="button" onClick={handleRandomWord} className="text-[11px] font-semibold text-indigo-300 hover:text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 px-2 py-0.5 rounded-md transition cursor-pointer">
              🎲 Palabra aleatoria
            </button>
          </div>
          <input
            id="bookQueryInput"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej.: amor, historia, tiempo o Gabriel García Márquez..."
            className="w-full bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="md:col-span-4 flex flex-col gap-1.5">
          <label htmlFor="categorySelect" className="text-xs font-medium text-slate-300">Categoría (traducida al español)</label>
          <select
            id="categorySelect"
            value={selectedCategory}
            onChange={(e) => {
              setOnlyAvailableTxt(false);
              setSelectedCategory(e.target.value);
              resetAndLoad(query, e.target.value);
            }}
            className="w-full bg-slate-950 border border-slate-700 text-slate-200 text-sm rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="">Todas las categorías</option>
            {categories.map(([raw, labelEs]) => (
              <option key={raw} value={raw}>{labelEs}</option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 flex flex-col gap-1.5">
          <label htmlFor="minRatingSelect" className="text-xs font-medium text-slate-300">Rating</label>
          <select
            id="minRatingSelect"
            value={minRating}
            onChange={(e) => {
              setOnlyAvailableTxt(false);
              setMinRating(parseFloat(e.target.value) || 0);
              setVisibleLimit(PAGE_SIZE);
            }}
            className="w-full bg-slate-950 border border-slate-700 text-slate-200 text-sm rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="0">Todos</option>
            <option value="3.0">3.0+ ★</option>
            <option value="3.5">3.5+ ★</option>
            <option value="4.0">4.0+ ★</option>
            <option value="4.5">4.5+ ★</option>
          </select>
        </div>

        <div className="md:col-span-1">
          <button type="submit" className="w-full px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition cursor-pointer">
            Ir
          </button>
        </div>

        <div className="md:col-span-12 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="onlyAvailableTxtCheckbox"
            className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-medium text-slate-200 hover:text-white cursor-pointer select-none"
          >
            <input
              id="onlyAvailableTxtCheckbox"
              type="checkbox"
              checked={onlyAvailableTxt}
              onChange={(e) => {
                setOnlyAvailableTxt(e.target.checked);
                setVisibleLimit(PAGE_SIZE);
              }}
              className="w-4 h-4 rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-emerald-500/40 focus:ring-offset-0 accent-emerald-500 cursor-pointer"
            />
            <span>Mostrar solo libros listos para escuchar (TXT disponibles)</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              {availableTxtBooks.length} disponibles
            </span>
          </label>
        </div>
      </form>

      <div className="text-xs text-slate-400">{statusText}</div>

      <div className="grid grid-cols-1 sm:grid-cols-1 md:grid-cols-2  gap-4">
        {visibleBooks.map((book, index) => {
          const cardKey = `${book.id || book.title}-${index}`;
          const txtEntry = findTxtEntry(book);
          const aliasEntry = !txtEntry ? findBookAliasEs(book.title, bookAliasesEs) : null;
          const pdfSearchUrl = aliasEntry
            ? buildGooglePdfSearchUrl(aliasEntry.search_query || `${aliasEntry.es} filetype:pdf`)
            : '';
          const googleAiUrl = !txtEntry && !aliasEntry
            ? buildGoogleAiBookSearchUrl(book.title, book.authors)
            : '';
          const progressKey = getBookProgressKey(book);
          const rawProgress = savedProgressMap[progressKey] || (txtEntry?.id ? savedProgressMap[txtEntry.id] : null);
          const bookProgress = rawProgress ? computeProgressMetrics(rawProgress) : null;
          const isEverCompleted = Boolean(bookProgress?.isEverCompleted);
          const hasPartialProgress = Boolean(bookProgress && bookProgress.percent > 0 && !bookProgress.isCompletedNow);

          const handleCardClick = () => {
            if (txtEntry) {
              onListenBookTxt?.(book, txtEntry.source);
            } else if (aliasEntry) {
              window.open(pdfSearchUrl, '_blank', 'noopener,noreferrer');
            } else {
              window.open(googleAiUrl, '_blank', 'noopener,noreferrer');
            }
          };

          return (
            <div
              key={cardKey}
              role="button"
              tabIndex={0}
              onClick={handleCardClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleCardClick();
                }
              }}
              className={`group cursor-pointer rounded-2xl overflow-hidden flex items-stretch transition shadow-md min-h-[190px] border ${
                isEverCompleted
                  ? 'bg-gradient-to-br from-amber-950/35 via-slate-950/90 to-slate-950 hover:from-amber-950/50 border-amber-400/70 hover:border-amber-300 shadow-amber-500/10'
                  : 'bg-slate-950/75 hover:bg-slate-950 border-slate-800 hover:border-indigo-500/60'
              }`}
            >
              {book.coverUrl && (
                <div className={`w-28 sm:w-32 shrink-0 bg-slate-900 overflow-hidden border-r ${
                  isEverCompleted ? 'border-amber-400/40' : 'border-slate-800/80'
                }`}>
                  <img
                    src={book.coverUrl}
                    alt={book.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }}
                  />
                </div>
              )}

              <div className="p-3.5 flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                <div className="flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className={`text-sm font-bold transition line-clamp-2 ${
                      isEverCompleted ? 'text-amber-200 group-hover:text-amber-100' : 'text-white group-hover:text-indigo-300'
                    }`}>
                      {book.title}
                    </h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleCopyFormat(e, book, cardKey)}
                        title="Copiar formato: Titulo--autor--año"
                        className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-900 hover:bg-indigo-500/20 border border-slate-700 hover:border-indigo-500/50 text-slate-300 hover:text-indigo-200 transition cursor-pointer"
                      >
                        {copiedKey === cardKey ? '✓ Copiado' : 'Formato'}
                      </button>
                      <span className={book.isEs
                        ? 'text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 shrink-0'
                        : 'text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300 shrink-0'}>
                        {book.langLabel}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-indigo-300/90 font-medium line-clamp-1">{book.authors}</p>
                  {book.categories?.length > 0 && (
                    <p className="text-[11px] text-slate-400 line-clamp-1">
                      {book.categories.slice(0, 2).map(translateCategoryToSpanish).join(' • ')}
                    </p>
                  )}

                  {isEverCompleted && (
                    <div className="mt-1 inline-flex w-fit items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-[10px] font-bold">
                      <span>★</span>
                      <span>
                        {bookProgress?.completedCount > 0
                          ? formatCompletionLabel(bookProgress.completedCount)
                          : 'Completado'}
                      </span>
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">{book.description}</p>

                {hasPartialProgress && (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-emerald-300">{bookProgress.percent}% completado</span>
                      <span className="text-slate-400">{bookProgress.completedBlocks}/{bookProgress.totalSegments} bloques</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${bookProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                      {book.pages ? `${book.pages} págs.` : 'Págs. N/D'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-300 font-semibold">
                      {book.ratingNum !== null ? `★ ${book.ratingNum.toFixed(1)}` : '★ Sin rating'}
                    </span>
                  </div>

                  {txtEntry ? (
                    <span className={`px-2.5 py-1 rounded-md font-semibold shrink-0 transition border ${
                      isEverCompleted
                        ? 'bg-amber-500/20 group-hover:bg-amber-500/35 border-amber-400/50 text-amber-200'
                        : 'bg-emerald-600/20 group-hover:bg-emerald-600/35 border-emerald-500/40 text-emerald-300'
                    }`}>
                      ▶ Escuchar TXT
                    </span>
                  ) : aliasEntry ? (
                    <span className="text-sky-300 group-hover:text-sky-200 font-semibold shrink-0">
                      Buscar PDF
                    </span>
                  ) : (
                    <span className="text-indigo-300 group-hover:text-indigo-200 font-semibold shrink-0">
                      Buscar con IA
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!onlyAvailableTxt && (
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-800/70">
          <div ref={sentinelRef} className="text-xs text-slate-500">
            {isLoading
              ? 'Cargando más libros desde la API...'
              : visibleBooks.length < filteredBooks.length || canFetchMore
                ? 'Desplázate hacia abajo para cargar más resultados automáticamente.'
                : `Se muestran todos los ${visibleBooks.length} resultados disponibles.`}
          </div>
          <button
            type="button"
            disabled={isLoading || (visibleBooks.length >= filteredBooks.length && !canFetchMore)}
            onClick={handleLoadMore}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer"
          >
            {visibleBooks.length >= filteredBooks.length && !canFetchMore ? 'No hay más resultados' : 'Cargar más libros'}
          </button>
        </div>
      )}

      {onBackToReader && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onBackToReader}
            className="text-xs text-indigo-300 hover:text-indigo-200 hover:underline cursor-pointer"
          >
            ← Volver al lector de texto a voz
          </button>
        </div>
      )}
    </section>
  );
}
