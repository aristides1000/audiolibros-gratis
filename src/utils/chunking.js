import {
  DEFAULT_CHUNK_CHARS,
  MAX_CHUNK_CHARS,
  MIN_CHUNK_CHARS,
  SYNC_CONSTANTS,
} from '../config/constants';

export function extractWordSpansForChunk(fullText, chunkObj) {
  const slice = fullText.slice(chunkObj.start, chunkObj.end);
  const spans = [];
  // Excluye signos de apertura/cierre al inicio/fin, pero conserva puntos internos (ej. database.yml)
  const wordRegex = /[^\s.,!?;:…"'«»“”()[\]]+(?:[-’'.][^\s.,!?;:…"'«»“”()[\]]+)*/g;
  let m;
  while ((m = wordRegex.exec(slice)) !== null) {
    const wStart = chunkObj.start + m.index;
    const wEnd = wStart + m[0].length;
    const leadingChar = m.index > 0 ? slice[m.index - 1] : '';
    const trailingChar = slice[m.index + m[0].length] || '';
    spans.push({ start: wStart, end: wEnd, text: m[0], leadingChar, trailingChar });
  }
  return spans;
}

export function getSpanWeightMsAt1x(span) {
  let weight = Math.max(
    SYNC_CONSTANTS.minWordMsAt1x,
    Math.min(SYNC_CONSTANTS.maxWordMsAt1x, span.text.length * SYNC_CONSTANTS.msPerCharAt1x)
  );
  if (/[.!?…]/.test(span.trailingChar)) {
    weight += SYNC_CONSTANTS.pauseSentenceMsAt1x;
  } else if (/[,;:]/.test(span.trailingChar)) {
    weight += SYNC_CONSTANTS.pauseClauseMsAt1x;
  } else if (/[«»“”"]/.test(span.trailingChar)) {
    weight += SYNC_CONSTANTS.pauseQuoteMsAt1x || 0;
  }
  if (/[«“"]/.test(span.leadingChar || '')) {
    weight += Math.round((SYNC_CONSTANTS.pauseQuoteMsAt1x || 0) * 0.6);
  }
  return weight;
}

export function getStartIndexFromCursor(rawText, candidatePos, hasValidCursor) {
  if (!hasValidCursor && candidatePos <= 0) return 0;
  if (typeof candidatePos !== 'number' || candidatePos <= 0 || candidatePos >= rawText.length) {
    return 0;
  }
  if (!rawText.slice(candidatePos).trim()) return 0;

  let wordStart = candidatePos;
  if (!/\s/.test(rawText[candidatePos])) {
    while (wordStart > 0 && !/\s/.test(rawText[wordStart - 1])) wordStart--;
  } else {
    while (wordStart < rawText.length && /\s/.test(rawText[wordStart])) wordStart++;
  }
  return wordStart >= rawText.length ? 0 : wordStart;
}

function splitLongUnitByPunctuationAndWords(unitText, unitStart, unitEnd, maxLen) {
  if (unitText.length <= maxLen) return [{ text: unitText, start: unitStart, end: unitEnd }];
  const units = [];
  const clauseRegex = /[^,;:—–]+(?:[,;:—–]+|$)/g;
  let clauseMatch;
  const clauses = [];

  while ((clauseMatch = clauseRegex.exec(unitText)) !== null) {
    const rawClause = clauseMatch[0];
    if (!rawClause.trim()) continue;
    const leadWS = rawClause.match(/^\s*/)[0].length;
    const trailWS = rawClause.match(/\s*$/)[0].length;
    clauses.push({
      text: rawClause.trim(),
      start: unitStart + clauseMatch.index + leadWS,
      end: unitStart + clauseMatch.index + rawClause.length - trailWS,
    });
  }

  for (const clause of clauses) {
    if (clause.text.length <= maxLen) {
      units.push(clause);
      continue;
    }
    let localIdx = 0;
    while (localIdx < clause.text.length) {
      while (localIdx < clause.text.length && /\s/.test(clause.text[localIdx])) localIdx++;
      if (localIdx >= clause.text.length) break;

      if (clause.text.length - localIdx <= maxLen) {
        const piece = clause.text.slice(localIdx).trim();
        if (piece) {
          const pStart = clause.start + localIdx;
          units.push({ text: piece, start: pStart, end: pStart + piece.length });
        }
        break;
      }

      const candidateEnd = localIdx + maxLen;
      let cutIdx = clause.text.lastIndexOf(' ', candidateEnd);
      if (cutIdx <= localIdx) {
        const nextSpace = clause.text.indexOf(' ', candidateEnd);
        cutIdx = nextSpace !== -1 ? nextSpace : clause.text.length;
      }
      const piece = clause.text.slice(localIdx, cutIdx).trim();
      if (piece) {
        const pStart = clause.start + localIdx;
        units.push({ text: piece, start: pStart, end: pStart + piece.length });
      }
      localIdx = cutIdx;
    }
  }
  return units;
}

export function splitTextIntoIndexedChunks(rawText, startOffset = 0, maxBlockChars = DEFAULT_CHUNK_CHARS) {
  const maxLen = Math.min(MAX_CHUNK_CHARS, Math.max(MIN_CHUNK_CHARS, Number(maxBlockChars) || DEFAULT_CHUNK_CHARS));
  const result = [];
  const subText = rawText.slice(startOffset);
  // Corta en fin de oración solo si el signo NO va seguido de letra/número (preserva database.yml)
  const sentenceRegex = /(?:[^.!?…]|[.!?…](?=[a-zA-Z0-9áéíóúñüÁÉÍÓÚÑÜ]))+(?:[.!?…]+["'»”)\]]*(?![a-zA-Z0-9áéíóúñüÁÉÍÓÚÑÜ])|$)/g;
  let match;

  while ((match = sentenceRegex.exec(subText)) !== null) {
    const segment = match[0];
    if (!segment.trim()) continue;
    const baseOffset = startOffset + match.index;
    const leadingSpaces = segment.match(/^\s*/)[0].length;
    const trailingSpaces = segment.match(/\s*$/)[0].length;
    const subUnits = splitLongUnitByPunctuationAndWords(
      segment.trim(),
      baseOffset + leadingSpaces,
      baseOffset + segment.length - trailingSpaces,
      maxLen
    );
    // Cada oración queda como su propio bloque si entra en maxLen; así el resaltado se resincroniza en cada punto
    result.push(...subUnits);
  }

  return result;
}
