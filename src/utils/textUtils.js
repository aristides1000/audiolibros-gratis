export function isWindowsOS() {
  const uaDataPlatform = navigator.userAgentData?.platform;
  if (uaDataPlatform) return /win/i.test(uaDataPlatform);
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return /windows|win32|win64|wow64/i.test(ua) || /win/i.test(platform);
}

export function stripEmojisAndMarkdown(text) {
  return String(text || '')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/[\uFE0F\u200D]/g, '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ''))
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(~~)(.*?)\1/g, '$2')
    // Ahora también limpia (*cursiva*) cuando va pegada a paréntesis, corchetes o comillas
    .replace(/(^|[\s([«"“])(\*|_)(?=\S)(.+?)(?<=\S)\2(?=\s|[.,!?;:…)\]"”»]|$)/g, '$1$3')
    .replace(/(^|\s)(?:\*{2,}|#{2,}|`+)(?=\s|$)/gm, '$1');
}

export function cleanTextForTTS(rawText, { preserveFormatting = false } = {}) {
  if (!rawText) return '';

  if (preserveFormatting) {
    return String(rawText)
      .replace(/[\uE000-\uF8FF]/g, ' ')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
      .replace(/\r\n|\r/g, '\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const cleaned = stripEmojisAndMarkdown(rawText)
    .replace(/[\uE000-\uF8FF]/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');

  const lines = cleaned.split(/\r\n|\r|\n/);
  const processedParts = [];

  for (const line of lines) {
    let trimmed = line.trim();
    if (!trimmed) continue;
    if (/^[•●▪➢\-*.…]+$/.test(trimmed)) continue;

    const hadBullet = /^[•●▪➢\-*]\s*/.test(trimmed);
    trimmed = trimmed.replace(/^[•●▪➢\-*]\s*/, '');
    if (!trimmed) continue;

    if (hadBullet && processedParts.length > 0) {
      const prev = processedParts[processedParts.length - 1];
      if (!/[.!?…]$/.test(prev)) {
        processedParts[processedParts.length - 1] = `${prev}.`;
      }
    }
    processedParts.push(trimmed);
  }

  return processedParts
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();
}

export function prepareTextForSpeech(chunkText) {
  return stripEmojisAndMarkdown(chunkText)
    .replace(/\$/g, '')
    .replace(/\s*(?:→|⇒|➜|➔|->)\s*/g, ' a ')
    .replace(/[<>]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function escapeHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
