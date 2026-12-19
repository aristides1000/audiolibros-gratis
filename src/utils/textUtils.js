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

export function joinDictatedText(baseText, addition) {
  const base = String(baseText || '');
  const extra = String(addition || '').trim();
  if (!extra) return base;
  if (!base.trim()) return extra;
  const separator = /\s$/.test(base) ? '' : ' ';
  return `${base}${separator}${extra}`;
}

export async function copyTextToClipboard(text) {
  const content = String(text ?? '');
  if (!content) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      return true;
    } catch {
      // Fallback a execCommand cuando Clipboard API no está disponible o es denegada
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const previousFocus = document.activeElement;
    const temp = document.createElement('textarea');
    temp.value = content;
    temp.setAttribute('readonly', '');
    temp.style.position = 'fixed';
    temp.style.top = '-9999px';
    temp.style.left = '-9999px';
    document.body.appendChild(temp);
    temp.focus();
    temp.select();
    temp.setSelectionRange(0, content.length);
    const copied = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(temp);
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
    return Boolean(copied);
  } catch {
    return false;
  }
}

export function formatDictatedSpanish(rawText) {
  let text = String(rawText || '').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  // Coma después de saludos o muletillas al inicio si no la tienen
  text = text.replace(
    /^(hola|buenos días|buenas tardes|buenas noches|oye|mira|bueno|disculpa|perdón)\s+(?=[a-záéíóúüñ¿])/i,
    (match) => `${match.trim()}, `
  );

  // Detectar preguntas comunes sin signos de interrogación
  const questionPattern =
    /(?:^|[.,!]\s+|\s+)(cómo estás|cómo te va|cómo funciona|qué tal|qué hora es|qué haces|qué es|qué opinas|dónde está|dónde queda|cuándo es|cuál es|quién es|por qué|para qué|cuánto cuesta|puedes|tienes|sabes|quieres)(?:\s+[^.?!]*)?$/i;

  if (!text.includes('?')) {
    text = text.replace(questionPattern, (match) => {
      const lead = match.match(/^(?:[.,!]\s+|\s+)?/)?.[0] || '';
      const body = match.slice(lead.length).trim();
      const capitalized = body.charAt(0).toUpperCase() + body.slice(1);
      if (lead.includes(',')) {
        return `, ¿${body}?`;
      }
      return `${lead}${lead.includes('.') || lead.includes('!') ? '' : lead ? ' ' : ''}¿${capitalized}?`;
    });
  }

  // Capitalizar primera letra al inicio y después de . ! ?
  text = text.replace(/(^|[.!?]\s+|¿)([a-záéíóúüñ])/g, (_, prefix, char) => {
    if (prefix === '¿') return `¿${char}`;
    return `${prefix}${char.toUpperCase()}`;
  });
  text = text.replace(/^¿([a-záéíóúüñ])/, (_, c) => `¿${c.toUpperCase()}`);

  // Punto final si no termina en signo de cierre
  if (!/[.!?…]$/.test(text)) {
    text += '.';
  }

  return text;
}
