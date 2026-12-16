if (typeof window !== 'undefined' && window.pdfjsLib?.GlobalWorkerOptions) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

export async function extractTextFromPdfFile(file) {
  if (!window.pdfjsLib?.getDocument) {
    throw new Error('La librería PDF.js no está disponible.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const pdfDoc = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pagesText = [];

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const linesMap = new Map();

    for (const item of textContent.items || []) {
      if (!item || typeof item.str !== 'string') continue;
      const str = item.str.trim();
      if (!str) continue;
      const transform = item.transform || [1, 0, 0, 1, 0, 0];
      const yBucket = Math.round((transform[5] || 0) / 4) * 4;
      if (!linesMap.has(yBucket)) linesMap.set(yBucket, { y: yBucket, parts: [] });
      linesMap.get(yBucket).parts.push({ x: transform[4] || 0, str });
    }

    const sortedLines = Array.from(linesMap.values())
      .sort((a, b) => b.y - a.y)
      .map((line) =>
        line.parts.sort((a, b) => a.x - b.x).map((p) => p.str).join(' ').replace(/\s{2,}/g, ' ').trim()
      )
      .filter(Boolean);

    if (sortedLines.length) pagesText.push(sortedLines.join('\n'));
  }

  return pagesText.join('\n');
}
