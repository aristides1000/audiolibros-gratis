import { BOOK_PROGRESS_KEY } from '../config/constants';

export const PROGRESS_TOTAL_SEGMENTS = 100;

export function getBookProgressKey(book) {
  if (!book) return '';
  if (book.id) return String(book.id).trim();
  const parts = [book.title, book.authors, book.year]
    .filter(Boolean)
    .map((s) =>
      String(s)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
    )
    .filter(Boolean);
  return parts.join('--');
}

export function loadAllBookProgress() {
  try {
    const raw = localStorage.getItem(BOOK_PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getTotalSegmentsForLength(textLength) {
  if (!textLength || textLength <= 0) return 0;
  // Para textos cortos evita inflar a 100 segmentos; para libros usa 100 bloques lógicos
  return Math.min(PROGRESS_TOTAL_SEGMENTS, Math.max(1, Math.ceil(textLength / 250)));
}

export function normalizeSegmentsArray(segments, totalSegments) {
  if (!Array.isArray(segments) || totalSegments <= 0) return [];
  const valid = new Set();
  for (const s of segments) {
    const idx = Number(s);
    if (Number.isInteger(idx) && idx >= 0 && idx < totalSegments) {
      valid.add(idx);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

export function getSegmentsForRange(startOffset, endOffset, totalLength, totalSegments) {
  if (totalLength <= 0 || totalSegments <= 0) return [];
  const safeStart = Math.max(0, Math.min(totalLength - 1, startOffset));
  const safeEnd = Math.max(safeStart, Math.min(totalLength, endOffset));

  const startIdx = Math.min(totalSegments - 1, Math.floor((safeStart / totalLength) * totalSegments));
  const endPos = Math.max(safeStart, safeEnd - 1);
  const endIdx = Math.min(totalSegments - 1, Math.floor((endPos / totalLength) * totalSegments));

  const indices = [];
  for (let i = startIdx; i <= endIdx; i++) {
    indices.push(i);
  }
  return indices;
}

export function getSegmentIndexForOffset(offset, totalLength, totalSegments) {
  if (totalLength <= 0 || totalSegments <= 0) return 0;
  const safe = Math.max(0, Math.min(totalLength - 1, offset));
  return Math.min(totalSegments - 1, Math.floor((safe / totalLength) * totalSegments));
}

export function computeProgressMetrics(entry, totalLengthOverride = null) {
  const totalLength = Number(totalLengthOverride ?? entry?.totalLength ?? 0);
  const totalSegments =
    Number(entry?.totalSegments) > 0 && (!totalLengthOverride || entry?.totalLength === totalLengthOverride)
      ? Number(entry.totalSegments)
      : getTotalSegmentsForLength(totalLength);

  const completedSegments = normalizeSegmentsArray(entry?.completedSegments, totalSegments);
  const completedBlocks = completedSegments.length;
  const remainingBlocks = Math.max(0, totalSegments - completedBlocks);
  const percent = totalSegments > 0 ? Math.min(100, Math.round((completedBlocks / totalSegments) * 100)) : 0;
  const completedCount = Math.max(0, Number(entry?.completedCount || 0));
  const isCompletedNow = totalSegments > 0 && completedBlocks >= totalSegments;
  const cursorPos = Math.max(0, Number(entry?.cursorPos ?? entry?.lastReadOffset ?? 0));
  const currentBlock =
    totalSegments > 0 && totalLength > 0
      ? getSegmentIndexForOffset(cursorPos, totalLength, totalSegments)
      : 0;

  return {
    totalLength,
    totalSegments,
    completedSegments,
    completedSet: new Set(completedSegments),
    completedBlocks,
    remainingBlocks,
    percent,
    completedCount,
    isCompletedNow,
    isEverCompleted: completedCount > 0 || isCompletedNow,
    currentBlock,
    cursorPos,
    lastCompletedAt: entry?.lastCompletedAt || null,
  };
}

export function saveBookProgressEntry(key, patch = {}) {
  if (!key) return null;
  try {
    const all = loadAllBookProgress();
    const prev = all[key] || {};
    const totalLength = Number(patch.totalLength ?? prev.totalLength ?? 0);
    const totalSegments = Number(patch.totalSegments ?? getTotalSegmentsForLength(totalLength));
    const completedSegments = normalizeSegmentsArray(
      patch.completedSegments !== undefined ? patch.completedSegments : prev.completedSegments,
      totalSegments
    );

    const next = {
      cursorPos: Number(patch.cursorPos ?? prev.cursorPos ?? 0),
      lastReadOffset: Number(patch.lastReadOffset ?? prev.lastReadOffset ?? 0),
      totalLength,
      totalSegments,
      completedSegments,
      completedCount: Math.max(0, Number(patch.completedCount ?? prev.completedCount ?? 0)),
      lastCompletedAt: patch.lastCompletedAt !== undefined ? patch.lastCompletedAt : (prev.lastCompletedAt || null),
      updatedAt: Date.now(),
    };

    all[key] = next;
    localStorage.setItem(BOOK_PROGRESS_KEY, JSON.stringify(all));
    return next;
  } catch {
    return null;
  }
}

export function formatCompletionLabel(count) {
  if (count <= 0) return '';
  return count === 1 ? 'Terminado 1 vez' : `Terminado ${count} veces`;
}
