import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MASTER_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'book_aliases_es.json');
const TMP_DIR = path.join(PROJECT_ROOT, 'scripts', 'aliases_tmp');
const EXCLUDED_KEYS_FILE = path.join(PROJECT_ROOT, 'scripts', 'excluded_keys.json');

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_DELAY_SECONDS = 6;
const DEFAULT_LIMIT = 20;
const DEFAULT_BATCH_SIZE = 10;
const EXIT_RETRYABLE_ERROR = 2;

export function normalizeAliasKey(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function loadExcludedKeys() {
  try {
    const raw = await fs.readFile(EXCLUDED_KEYS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((key) => normalizeAliasKey(key)).filter(Boolean));
  } catch (err) {
    if (err?.code === 'ENOENT') return new Set();
    throw err;
  }
}

function parseArgs(argv) {
  const args = {
    letter: '',
    input: '',
    limit: DEFAULT_LIMIT,
    batchSize: DEFAULT_BATCH_SIZE,
    merge: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--merge') {
      args.merge = true;
    } else if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--letter' && i + 1 < argv.length) {
      args.letter = String(argv[i + 1] || '').trim().toUpperCase();
      i += 1;
    } else if (token.startsWith('--letter=')) {
      args.letter = token.slice('--letter='.length).trim().toUpperCase();
    } else if (token === '--input' && i + 1 < argv.length) {
      args.input = String(argv[i + 1] || '').trim();
      i += 1;
    } else if (token.startsWith('--input=')) {
      args.input = token.slice('--input='.length).trim();
    } else if (token === '--limit' && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) args.limit = parsed;
      else throw new Error('--limit debe ser un entero positivo.');
      i += 1;
    } else if (token.startsWith('--limit=')) {
      const parsed = Number.parseInt(token.slice('--limit='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) args.limit = parsed;
      else throw new Error('--limit debe ser un entero positivo.');
    } else if (token === '--batch-size' && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) args.batchSize = parsed;
      else throw new Error('--batch-size debe ser un entero positivo.');
      i += 1;
    } else if (token.startsWith('--batch-size=')) {
      const parsed = Number.parseInt(token.slice('--batch-size='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) args.batchSize = parsed;
      else throw new Error('--batch-size debe ser un entero positivo.');
    } else {
      throw new Error(`Argumento no reconocido: ${token}`);
    }
  }

  return args;
}

function printUsage() {
  console.log(`
Uso:
  node --env-file=.env scripts/generate_aliases.mjs --letter A [--limit 20] [--batch-size 10]
  node --env-file=.env scripts/generate_aliases.mjs --input titulos.txt [--letter A] [--limit 20] [--batch-size 10]
  node scripts/generate_aliases.mjs --merge

Opciones:
  --letter <A-Z>     Procesa títulos cuya inicial coincida con la letra indicada.
  --input <ruta>     Archivo local opcional (.json o .txt) con títulos a procesar.
  --limit <N>        Máximo de títulos nuevos por ejecución (por defecto: ${DEFAULT_LIMIT}).
  --batch-size <N>   Cantidad de títulos enviados por petición a Gemini (por defecto: ${DEFAULT_BATCH_SIZE}).
  --merge            Une todos los lotes JSON de scripts/aliases_tmp/ en src/data/book_aliases_es.json.
  --help, -h         Muestra esta ayuda.

Códigos de salida:
  0  Ejecución completada correctamente.
  1  Error de configuración o argumentos.
  2  Error temporal/reintentable de Gemini (HTTP 429, 503, red, respuesta vacía o JSON inválido).

Variables de entorno (definidas en .env local, sin prefijo VITE_):
  GEMINI_API_KEY        Clave de API de Gemini (requerida para generar).
  GEMINI_MODEL          Modelo a usar (por defecto: ${DEFAULT_MODEL}).
  GEMINI_DELAY_SECONDS  Pausa en segundos entre lotes (por defecto: ${DEFAULT_DELAY_SECONDS}).
`.trim());
}

async function readJsonFile(filePath, fallback = {}) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch (err) {
    if (err?.code === 'ENOENT') return fallback;
    throw err;
  }
}

function sortObjectKeys(obj) {
  const sorted = {};
  for (const key of Object.keys(obj).sort((a, b) => a.localeCompare(b, 'en'))) {
    sorted[key] = obj[key];
  }
  return sorted;
}

async function writeJsonFile(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(sortObjectKeys(data), null, 2)}\n`, 'utf8');
  await fs.rename(tempPath, filePath);
}

function createRetryableError(message) {
  const err = new Error(message);
  err.exitCode = EXIT_RETRYABLE_ERROR;
  err.retryable = true;
  return err;
}

async function loadAllTmpKeys() {
  const keys = new Set();
  let entries;
  try {
    entries = await fs.readdir(TMP_DIR, { withFileTypes: true });
  } catch (err) {
    if (err?.code === 'ENOENT') return keys;
    throw err;
  }

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const data = await readJsonFile(path.join(TMP_DIR, entry.name), {});
    for (const rawKey of Object.keys(data)) {
      const normalized = normalizeAliasKey(rawKey);
      if (normalized) keys.add(normalized);
    }
  }
  return keys;
}

function chunkItems(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeAliasEntry(candidate, fallbackTitle) {
  const en = String(candidate?.en || fallbackTitle || '').trim();
  const es = String(candidate?.es || '').trim();
  if (!en || !es) return null;

  const rawAliases = Array.isArray(candidate?.aliases) ? candidate.aliases : [];
  const aliases = Array.from(
    new Set([es, ...rawAliases].map((item) => String(item || '').trim()).filter(Boolean))
  );

  const rawQuery = String(candidate?.search_query || '').trim();
  const searchQuery = rawQuery || `${es} filetype:pdf`;

  return {
    en,
    es,
    aliases,
    search_query: /filetype:pdf/i.test(searchQuery) ? searchQuery : `${searchQuery} filetype:pdf`,
  };
}

async function loadCandidatesFromFile(inputPath) {
  const resolved = path.resolve(process.cwd(), inputPath);
  const raw = await fs.readFile(resolved, 'utf8');
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (resolved.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      throw new Error('El archivo JSON de --input debe ser un arreglo de títulos u objetos.');
    }
    return parsed
      .map((item) => {
        if (typeof item === 'string') return { title: item.trim(), author: '' };
        if (item && typeof item === 'object') {
          return {
            title: String(item.en || item.title || '').trim(),
            author: String(item.author || item.authors || '').trim(),
          };
        }
        return null;
      })
      .filter((item) => item?.title);
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((title) => ({ title, author: '' }));
}

async function fetchCandidatesFromOpenLibrary(letter, maxCount) {
  const limit = Math.min(Math.max(maxCount * 3, 50), 100);
  const params = new URLSearchParams({
    title: `${letter}*`,
    language: 'eng',
    limit: String(limit),
    fields: 'title,author_name,first_publish_year',
    sort: 'editions',
  });

  const url = `https://openlibrary.org/search.json?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Open Library respondió HTTP ${res.status}`);
  }

  const data = await res.json();
  const docs = Array.isArray(data.docs) ? data.docs : [];
  const targetInitial = normalizeAliasKey(letter).charAt(0);
  const seen = new Set();
  const candidates = [];

  for (const doc of docs) {
    const title = String(doc?.title || '').trim();
    const key = normalizeAliasKey(title);
    if (!title || !key || !key.startsWith(targetInitial) || seen.has(key)) continue;
    seen.add(key);

    const author = Array.isArray(doc?.author_name) && doc.author_name.length
      ? String(doc.author_name[0] || '').trim()
      : '';
    candidates.push({ title, author });
  }

  return candidates;
}

async function fetchCandidatesFromGoogleBooks(letter) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=intitle:${encodeURIComponent(letter)}&langRestrict=en&maxResults=40&printType=books`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Google Books respondió HTTP ${res.status}`);
  }

  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  const targetInitial = normalizeAliasKey(letter).charAt(0);
  const seen = new Set();
  const candidates = [];

  for (const item of items) {
    const info = item?.volumeInfo || {};
    const title = String(info.title || '').trim();
    const key = normalizeAliasKey(title);
    if (!title || !key || !key.startsWith(targetInitial) || seen.has(key)) continue;
    seen.add(key);

    const author = Array.isArray(info.authors) && info.authors.length
      ? String(info.authors[0] || '').trim()
      : '';
    candidates.push({ title, author });
  }

  return candidates;
}

async function fetchCandidatesFromGutendex(letter) {
  const url = `https://gutendex.com/books/?languages=en&search=${encodeURIComponent(letter)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Gutendex respondió HTTP ${res.status}`);
  }

  const data = await res.json();
  const results = Array.isArray(data.results) ? data.results : [];
  const targetInitial = normalizeAliasKey(letter).charAt(0);
  const seen = new Set();
  const candidates = [];

  for (const book of results) {
    const title = String(book?.title || '').trim();
    const key = normalizeAliasKey(title);
    if (!title || !key || !key.startsWith(targetInitial) || seen.has(key)) continue;
    seen.add(key);

    const author = Array.isArray(book?.authors) && book.authors.length
      ? String(book.authors[0]?.name || '').trim()
      : '';
    candidates.push({ title, author });
  }

  return candidates;
}

async function queryGeminiForBatch(batchItems, { apiKey, model }) {
  const requestList = batchItems.map((item) => ({
    key: item.key,
    title: item.title,
    ...(item.author ? { author: item.author } : {}),
  }));

  const prompt = [
    'Para cada libro de la siguiente lista JSON, identifica cómo se comercializó oficialmente en español.',
    'Responde únicamente con un objeto JSON válido donde cada clave sea exactamente la propiedad "key" recibida y cada valor sea un objeto con exactamente estas propiedades:',
    '- "en": título original o en inglés',
    '- "es": título comercial más conocido en español',
    '- "aliases": arreglo de strings con variantes comerciales conocidas en español (incluye el valor de "es")',
    '- "search_query": consulta corta en Google para encontrarlo en PDF, con formato "<nombre en español> filetype:pdf"',
    '',
    'Lista de libros:',
    JSON.stringify(requestList, null, 2),
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });
  } catch (err) {
    throw createRetryableError(`Fallo de red al consultar Gemini: ${err.message}`);
  }

  if (!res.ok) {
    const errorText = await res.text().catch(() => '');
    const msg = `Gemini HTTP ${res.status}: ${errorText.slice(0, 240)}`;
    if (res.status === 429 || res.status === 503 || res.status >= 500) {
      throw createRetryableError(msg);
    }
    throw new Error(msg);
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw createRetryableError(`Respuesta JSON inválida del servicio de Gemini: ${err.message}`);
  }

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!text.trim()) {
    throw createRetryableError('Gemini devolvió una respuesta vacía para el lote.');
  }

  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw createRetryableError(`Gemini devolvió JSON inválido para el lote: ${err.message}`);
  }

  const byKey = new Map(batchItems.map((item) => [item.key, item]));
  const results = {};

  if (Array.isArray(parsed)) {
    for (const rawEntry of parsed) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const candidateKey = normalizeAliasKey(rawEntry.key || rawEntry.en || rawEntry.title);
      const matched = byKey.get(candidateKey);
      if (!matched) continue;
      const sanitized = sanitizeAliasEntry(rawEntry, matched.title);
      if (sanitized) results[matched.key] = sanitized;
    }
  } else if (parsed && typeof parsed === 'object') {
    for (const [rawKey, rawEntry] of Object.entries(parsed)) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const candidateKey = normalizeAliasKey(rawKey || rawEntry.key || rawEntry.en || rawEntry.title);
      const matched = byKey.get(candidateKey) || byKey.get(normalizeAliasKey(rawEntry.en || rawEntry.title));
      if (!matched) continue;
      const sanitized = sanitizeAliasEntry(rawEntry, matched.title);
      if (sanitized) results[matched.key] = sanitized;
    }
  } else {
    throw createRetryableError('Gemini devolvió un formato JSON inesperado para el lote.');
  }

  if (!Object.keys(results).length) {
    throw createRetryableError('Gemini no devolvió entradas válidas reconocibles para el lote.');
  }

  return results;
}

async function mergeTmpBatches() {
  const master = await readJsonFile(MASTER_FILE, {});
  let entries;
  try {
    entries = await fs.readdir(TMP_DIR, { withFileTypes: true });
  } catch (err) {
    if (err?.code === 'ENOENT') {
      console.log('No existe scripts/aliases_tmp/; no hay lotes para fusionar.');
      return;
    }
    throw err;
  }

  const batchFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  if (!batchFiles.length) {
    console.log('No hay archivos .json en scripts/aliases_tmp/ para fusionar.');
    return;
  }

  let added = 0;
  let updated = 0;

  for (const filename of batchFiles) {
    const batchPath = path.join(TMP_DIR, filename);
    const batchData = await readJsonFile(batchPath, {});

    for (const [rawKey, rawEntry] of Object.entries(batchData)) {
      const key = normalizeAliasKey(rawKey || rawEntry?.en);
      if (!key) continue;
      const sanitized = sanitizeAliasEntry(rawEntry, rawEntry?.en || rawKey);
      if (!sanitized) continue;

      if (!master[key]) {
        master[key] = sanitized;
        added += 1;
      } else {
        const mergedAliases = Array.from(
          new Set([...(master[key].aliases || []), ...sanitized.aliases])
        );
        master[key] = {
          ...master[key],
          aliases: mergedAliases,
        };
        updated += 1;
      }
    }
  }

  await writeJsonFile(MASTER_FILE, master);
  console.log(
    `Fusión completada: ${batchFiles.length} lote(s), ${added} nueva(s), ${updated} existente(s) combinada(s). Total en diccionario: ${Object.keys(master).length}.`
  );
}

async function generateForBatch(args) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Falta GEMINI_API_KEY en el entorno. Ejecuta con: node --env-file=.env scripts/generate_aliases.mjs ...'
    );
  }

  if (args.letter && !/^[A-Z0-9]$/.test(args.letter)) {
    throw new Error('--letter debe ser una sola letra o dígito (ej. --letter A).');
  }

  if (!args.letter && !args.input) {
    throw new Error('Debes indicar --letter <A-Z>, --input <ruta> o --merge.');
  }

  const model = String(process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const parsedDelay = Number(process.env.GEMINI_DELAY_SECONDS);
  const delaySeconds = Number.isFinite(parsedDelay) && parsedDelay >= 0
    ? parsedDelay
    : DEFAULT_DELAY_SECONDS;

  const master = await readJsonFile(MASTER_FILE, {});
  const allTmpKeys = await loadAllTmpKeys();
  const batchName = args.letter ? `letter_${args.letter}.json` : 'custom_input.json';
  const batchFile = path.join(TMP_DIR, batchName);
  const batch = await readJsonFile(batchFile, {});

  let candidates = [];
  if (args.input) {
    candidates = await loadCandidatesFromFile(args.input);
    if (args.letter) {
      const targetInitial = normalizeAliasKey(args.letter).charAt(0);
      candidates = candidates.filter((item) => normalizeAliasKey(item.title).startsWith(targetInitial));
    }
  } else {
    console.log(`Consultando candidatos en 3 fuentes para la letra "${args.letter}"...`);
    const sources = [
      { name: 'Open Library', promise: fetchCandidatesFromOpenLibrary(args.letter, args.limit) },
      { name: 'Google Books', promise: fetchCandidatesFromGoogleBooks(args.letter) },
      { name: 'Gutendex', promise: fetchCandidatesFromGutendex(args.letter) },
    ];

    const settled = await Promise.allSettled(sources.map((s) => s.promise));
    const dedupedByKey = new Map();
    let failedCount = 0;

    settled.forEach((result, idx) => {
      const sourceName = sources[idx].name;
      if (result.status === 'fulfilled') {
        for (const item of result.value) {
          const key = normalizeAliasKey(item?.title);
          if (!key || dedupedByKey.has(key)) continue;
          dedupedByKey.set(key, item);
        }
        console.log(`  - ${sourceName}: ${result.value.length} candidato(s)`);
      } else {
        failedCount += 1;
        console.warn(`  - Advertencia: falló ${sourceName}: ${result.reason?.message || result.reason}`);
      }
    });

    candidates = Array.from(dedupedByKey.values());
    if (failedCount === sources.length || (failedCount > 0 && candidates.length === 0)) {
      throw createRetryableError(
        `Todas las fuentes fallaron o no devolvieron resultados para la letra "${args.letter}".`
      );
    }
  }

  const EXCLUDED_KEYS = await loadExcludedKeys();
  const pending = [];
  const seenPending = new Set();
  for (const item of candidates) {
    const key = normalizeAliasKey(item.title);
    if (
      !key ||
      EXCLUDED_KEYS.has(key) ||
      master[key] ||
      batch[key] ||
      allTmpKeys.has(key) ||
      seenPending.has(key)
    ) {
      continue;
    }
    seenPending.add(key);
    pending.push({ ...item, key });
    if (pending.length >= args.limit) break;
  }

  const batches = chunkItems(pending, args.batchSize);

  console.log(
    `Candidatos: ${candidates.length} | Nuevos a procesar (máx. ${args.limit}): ${pending.length} | Lotes: ${batches.length} (batch-size=${args.batchSize}) | Modelo: ${model}`
  );

  if (!pending.length) {
    console.log('No hay títulos nuevos pendientes; todo ya existe en el diccionario o en scripts/aliases_tmp/.');
    return;
  }

  let savedCount = 0;
  let hadRetryableFailure = false;

  for (let i = 0; i < batches.length; i += 1) {
    const currentBatch = batches[i];
    const titlesPreview = currentBatch.map((item) => item.title).join(', ');
    console.log(`[Lote ${i + 1}/${batches.length}] Enviando ${currentBatch.length} título(s): ${titlesPreview}`);

    try {
      const entries = await queryGeminiForBatch(currentBatch, { apiKey, model });
      let batchSaved = 0;
      for (const [key, entry] of Object.entries(entries)) {
        batch[key] = entry;
        batchSaved += 1;
        savedCount += 1;
      }

      if (batchSaved > 0) {
        await writeJsonFile(batchFile, batch);
        console.log(
          `  -> Lote guardado (${batchSaved}/${currentBatch.length}) en ${path.relative(PROJECT_ROOT, batchFile)}`
        );
      }
    } catch (err) {
      console.error(`  -> Error en lote ${i + 1}: ${err.message}`);
      if (err.retryable) {
        hadRetryableFailure = true;
        process.exitCode = EXIT_RETRYABLE_ERROR;
        break;
      }
      process.exitCode = 1;
      break;
    }

    if (i < batches.length - 1 && delaySeconds > 0) {
      await sleep(delaySeconds * 1000);
    }
  }

  console.log(
    `Ejecución finalizada. ${savedCount} entrada(s) guardada(s) en ${path.relative(PROJECT_ROOT, batchFile)}.`
  );

  if (hadRetryableFailure) {
    console.warn('Se detuvo la corrida por un error temporal/reintentable; el progreso previo quedó guardado en scripts/aliases_tmp/.');
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  if (args.merge) {
    await mergeTmpBatches();
    return;
  }
  await generateForBatch(args);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = err?.exitCode || 1;
});
