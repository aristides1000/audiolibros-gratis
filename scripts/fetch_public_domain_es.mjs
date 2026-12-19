import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const OUTPUT_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'public_domain_es.json');
const REQUEST_TIMEOUT_MS = 15000;
const WIKIDATA_ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'texto-a-voz-online-gratis/1.0 (educational project)';

function normalizeText(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractFirstAuthorSurname(author = '') {
  const firstAuthor = String(author || '').split(';')[0].trim();
  const base = firstAuthor.includes(',') ? firstAuthor.split(',')[0].trim() : firstAuthor;
  const normalized = normalizeText(base);
  if (!normalized || ['autor desconocido', 'desconocido', 'anonimo'].includes(normalized)) {
    return '';
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return tokens.length ? tokens[tokens.length - 1] : '';
}

function buildDedupeKey(title, author) {
  const titleNorm = normalizeText(title).replace(/\s+/g, '');
  const surname = extractFirstAuthorSurname(author);
  return surname ? `${titleNorm}__${surname}` : titleNorm;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readExistingEntries(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeJsonAtomically(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fs.rename(tempPath, filePath);
}

async function executeWikidataSparql(sparqlQuery) {
  const url = `${WIKIDATA_ENDPOINT}?query=${encodeURIComponent(sparqlQuery)}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/sparql-results+json',
    },
  });

  if (!res.ok) {
    throw new Error(`Wikidata respondió HTTP ${res.status}`);
  }

  const data = await res.json();
  return Array.isArray(data?.results?.bindings) ? data.results.bindings : [];
}

function mapBindingsToEntries(bindings) {
  return bindings
    .map((row) => {
      const title = String(row?.title?.value || '').trim();
      if (!title) return null;

      const author = String(row?.authorName?.value || '').trim() || 'Autor desconocido';
      const bvmcWorkId = String(row?.bvmcWorkId?.value || '').trim();
      const wikidataUrl = String(row?.work?.value || '').trim();
      const workUrl = bvmcWorkId
        ? `https://www.cervantesvirtual.com/obra/${bvmcWorkId}`
        : wikidataUrl;

      return {
        key: buildDedupeKey(title, author),
        title,
        author,
        source: 'bvmc_wikidata',
        language: 'es',
        url: workUrl,
      };
    })
    .filter((entry) => entry && entry.key);
}

async function fetchBvmcFromWikidata() {
  const workQuery = `
    PREFIX wdt: <http://www.wikidata.org/prop/direct/>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT DISTINCT ?work ?title ?authorName ?bvmcWorkId WHERE {
      ?work wdt:P3976 ?bvmcWorkId ;
            rdfs:label ?title ;
            wdt:P50 ?author .
      FILTER(LANG(?title) = "es")
      ?author rdfs:label ?authorName .
      FILTER(LANG(?authorName) = "es")
    }
    LIMIT 100
  `.trim();

  const workBindings = await executeWikidataSparql(workQuery);
  const entries = mapBindingsToEntries(workBindings);

  if (entries.length < 100) {
    const remaining = 100 - entries.length;
    const authorQuery = `
      PREFIX wdt: <http://www.wikidata.org/prop/direct/>
      PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

      SELECT DISTINCT ?work ?title ?authorName ?bvmcWorkId WHERE {
        {
          SELECT ?author ?authorName WHERE {
            ?author wdt:P2799 ?bvmcAuthorId ;
                    rdfs:label ?authorName .
            FILTER(LANG(?authorName) = "es")
          }
          LIMIT 50
        }
        ?work wdt:P50 ?author ;
              rdfs:label ?title .
        FILTER(LANG(?title) = "es")
        OPTIONAL { ?work wdt:P3976 ?bvmcWorkId . }
      }
      LIMIT ${remaining}
    `.trim();

    try {
      const authorBindings = await executeWikidataSparql(authorQuery);
      entries.push(...mapBindingsToEntries(authorBindings));
    } catch (err) {
      console.warn(`  - Advertencia: consulta complementaria P2799 falló: ${err.message}`);
    }
  }

  return entries;
}

function deduplicateAndSort(entries) {
  const byKey = new Map();
  for (const entry of entries) {
    if (!entry?.key || byKey.has(entry.key)) continue;
    byKey.set(entry.key, entry);
  }
  return Array.from(byKey.values()).sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

async function main() {
  console.log('Consultando clásicos de dominio público en español vía Wikidata (BVMC)...');

  const entries = await fetchBvmcFromWikidata();
  console.log(`  - Wikidata (BVMC): ${entries.length} registro(s) recibido(s)`);

  const cleanList = deduplicateAndSort(entries);

  if (!cleanList.length) {
    const existing = await readExistingEntries(OUTPUT_FILE);
    if (existing.length > 0) {
      console.warn(
        `Advertencia: la consulta devolvió 0 obras. Se conserva ${path.relative(PROJECT_ROOT, OUTPUT_FILE)} existente (${existing.length} obra(s)).`
      );
      return;
    }
  }

  await writeJsonAtomically(OUTPUT_FILE, cleanList);
  console.log(
    `Archivo actualizado: ${path.relative(PROJECT_ROOT, OUTPUT_FILE)} (${cleanList.length} obra(s) única(s)).`
  );
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
