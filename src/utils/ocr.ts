export interface PlaqueOcrResult {
  bestMatch: string;
  candidates: string[];
  rawText: string;
}

async function preprocessForOcr(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const maxDim = 1000;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        // Increase contrast & grayscale for clearer house plaque digits
        const imgData = ctx.getImageData(0, 0, width, height);
        const d = imgData.data;
        const contrast = 1.45;
        const intercept = 128 * (1 - contrast);
        for (let i = 0; i < d.length; i += 4) {
          const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const adj = Math.max(0, Math.min(255, gray * contrast + intercept));
          d[i] = adj;
          d[i + 1] = adj;
          d[i + 2] = adj;
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function extractHouseNumberCandidates(rawText: string): string[] {
  const normalized = rawText
    .replace(/[|]/g, '1')
    .replace(/\r/g, '\n')
    .trim();
  const candidates: string[] = [];
  const seen = new Set<string>();

  const push = (val: string) => {
    const clean = val.replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > 24) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(clean);
  };

  // 1. Patterns like "Blok A2 No. 12", "BLOK B-05", "Blok C 14A"
  const blokRegex =
    /\b(?:BLOK|BLK)\.?\s*([A-Z0-9]{1,4})(?:\s*(?:NO\.?|NOMOR|[-/])\s*([A-Z0-9/-]{1,6}))?/gi;
  for (const m of normalized.matchAll(blokRegex)) {
    if (m[1] && m[2]) {
      push(`${m[1].toUpperCase()}-${m[2].toUpperCase()}`);
      push(`Blok ${m[1].toUpperCase()} No. ${m[2].toUpperCase()}`);
    } else if (m[1]) {
      push(`Blok ${m[1].toUpperCase()}`);
    }
  }

  // 2. Patterns like "No. 12A", "NO 36", "Nomor 7B"
  const noRegex = /\b(?:NO|NOMOR)\.?\s*[:#-]?\s*([A-Z]?\d{1,4}[A-Z]?(?:[/-]\d{1,3}[A-Z]?)?)\b/gi;
  for (const m of normalized.matchAll(noRegex)) {
    if (m[1]) push(m[1].toUpperCase());
  }

  // 3. Block-number codes like "A-12", "B2/05", "C14A"
  const codeRegex = /\b([A-Z]{1,2}\d?\s*[-/]\s*\d{1,4}[A-Z]?)\b/gi;
  for (const m of normalized.matchAll(codeRegex)) {
    if (m[1]) push(m[1].replace(/\s+/g, '').toUpperCase());
  }

  // 4. Standalone house numbers like "12A", "36", "B12"
  const numRegex = /\b([A-Z]?\d{1,4}[A-Z]?)\b/gi;
  for (const m of normalized.matchAll(numRegex)) {
    const val = m[1].toUpperCase();
    // Skip likely years (1900-2099) or postal codes (5+ digits)
    if (/^(19|20)\d{2}$/.test(val)) continue;
    if (/^\d{5,}$/.test(val)) continue;
    // Skip RT/RW numbers if preceded by RT or RW
    const idx = m.index ?? 0;
    const before = normalized.slice(Math.max(0, idx - 6), idx).toUpperCase();
    if (/\b(RT|RW)\.?\s*$/.test(before)) continue;
    push(val);
  }

  return candidates.slice(0, 6);
}

export async function scanHouseNumberPlaque(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<PlaqueOcrResult> {
  const preprocessedDataUrl = await preprocessForOcr(file);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (
        onProgress &&
        m.status === 'recognizing text' &&
        typeof m.progress === 'number'
      ) {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const {
      data: { text },
    } = await worker.recognize(preprocessedDataUrl);
    const candidates = extractHouseNumberCandidates(text);
    return {
      bestMatch: candidates[0] ?? '',
      candidates,
      rawText: text.trim(),
    };
  } finally {
    await worker.terminate();
  }
}
