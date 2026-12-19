import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MASTER_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'book_aliases_es.json');
const TMP_DIR = path.join(PROJECT_ROOT, 'scripts', 'aliases_tmp');
const EXCLUDED_KEYS_FILE = path.join(PROJECT_ROOT, 'scripts', 'excluded_keys.json');

function normalizeAliasKey(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function sortObjectKeys(obj) {
  const sorted = {};
  for (const key of Object.keys(obj).sort((a, b) => a.localeCompare(b, 'en'))) {
    sorted[key] = obj[key];
  }
  return sorted;
}

async function writeJsonAtomically(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(sortObjectKeys(data), null, 2)}\n`, 'utf8');
  await fs.rename(tempPath, filePath);
}

async function loadExcludedKeys() {
  const raw = await fs.readFile(EXCLUDED_KEYS_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('scripts/excluded_keys.json debe ser un arreglo JSON.');
  }
  return new Set(parsed.map((key) => normalizeAliasKey(key)).filter(Boolean));
}

async function listTargetFiles() {
  const files = [];
  try {
    const entries = await fs.readdir(TMP_DIR, { withFileTypes: true });
    const letterFiles = entries
      .filter((entry) => entry.isFile() && /^letter_.*\.json$/i.test(entry.name))
      .map((entry) => path.join(TMP_DIR, entry.name))
      .sort((a, b) => a.localeCompare(b, 'en'));
    files.push(...letterFiles);
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
  files.push(MASTER_FILE);
  return files;
}

async function pruneFile(filePath, excludedKeys) {
  let raw;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') {
      console.log(`- ${path.relative(PROJECT_ROOT, filePath)}: no existe (omitido)`);
      return;
    }
    throw err;
  }

  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    console.warn(`- ${path.relative(PROJECT_ROOT, filePath)}: formato inesperado (omitido)`);
    return;
  }

  const cleaned = {};
  let removed = 0;

  for (const [key, value] of Object.entries(data)) {
    if (excludedKeys.has(normalizeAliasKey(key))) {
      removed += 1;
      continue;
    }
    cleaned[key] = value;
  }

  if (removed > 0) {
    await writeJsonAtomically(filePath, cleaned);
  }

  console.log(
    `- ${path.relative(PROJECT_ROOT, filePath)}: ${removed} eliminada(s), ${Object.keys(cleaned).length} entrada(s) restante(s)`
  );
}

async function main() {
  const excludedKeys = await loadExcludedKeys();
  const targetFiles = await listTargetFiles();

  for (const filePath of targetFiles) {
    await pruneFile(filePath, excludedKeys);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
