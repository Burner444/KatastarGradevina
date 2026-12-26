/**
 * Utilities for importing an existing architectural floorplan image (JPG/PNG/WebP/SVG)
 * or raster-embedded PDF as a calibrated 2D tracing underlay inside FloorplanEditorModal.
 */

export interface FloorplanUnderlayState {
  dataUrl: string;
  fileName: string;
  naturalWidthPx: number;
  naturalHeightPx: number;
  opacity: number; // 0.1..0.95
  scaleFactor: number; // 0.4..2.5 relative to current building box
  offsetXNorm: number; // -0.5..0.5 of building width
  offsetYNorm: number; // -0.5..0.5 of building length
  rotationDeg: 0 | 90 | 180 | 270;
  calibratedMetersPerSvgUnit?: number;
}

export interface CalibrationMeasurement {
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  knownLengthM: number;
  currentDrawingSpanM: number;
}

export interface CalibrationResult {
  measuredDrawingM: number;
  scaleCorrectionRatio: number;
  recommendedScaleFactor: number;
  recommendedWidthM: number;
  recommendedLengthM: number;
}

/**
 * Given two points clicked on the underlay in current building meter coordinates
 * and the real known length of that wall (e.g. 10.50 m), computes both:
 * 1) the exact underlay scale adjustment to fit the existing house box, AND
 * 2) the recommended real building dimensions (widthM × lengthM) if the user wants
 *    to resize the 3D building to match the imported drawing!
 */
export function computeUnderlayCalibration(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  knownLengthM: number,
  currentScaleFactor: number,
  currentWidthM: number,
  currentLengthM: number,
): CalibrationResult | null {
  const measuredDrawingM = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (!Number.isFinite(measuredDrawingM) || measuredDrawingM < 0.15) return null;
  if (!Number.isFinite(knownLengthM) || knownLengthM < 0.5 || knownLengthM > 80) return null;

  // If the line on screen currently measures 8.0 m in our grid, but the real wall is 10.0 m:
  // - To fit the underlay image onto the existing grid, scale it up by 10/8 = 1.25×
  // - Or resize the 3D building itself by 10/8 = 1.25×
  const scaleCorrectionRatio = knownLengthM / measuredDrawingM;
  const recommendedScaleFactor = Math.max(
    0.35,
    Math.min(3.0, Number((currentScaleFactor * scaleCorrectionRatio).toFixed(3))),
  );
  const recommendedWidthM = Math.max(
    5.0,
    Math.min(36.0, Math.round(currentWidthM * scaleCorrectionRatio * 10) / 10),
  );
  const recommendedLengthM = Math.max(
    5.0,
    Math.min(36.0, Math.round(currentLengthM * scaleCorrectionRatio * 10) / 10),
  );

  return {
    measuredDrawingM: Number(measuredDrawingM.toFixed(2)),
    scaleCorrectionRatio: Number(scaleCorrectionRatio.toFixed(3)),
    recommendedScaleFactor,
    recommendedWidthM,
    recommendedLengthM,
  };
}

/**
 * Attempts to extract an embedded JPEG image (FFD8..FFD9) directly from a scanned PDF ArrayBuffer.
 * Works zero-dependency on architectural scanned PDF floorplans (most common format from agents/cadastre).
 */
export function extractEmbeddedJpegFromPdfBytes(bytes: Uint8Array): Uint8Array | null {
  let bestSlice: Uint8Array | null = null;
  for (let i = 0; i < bytes.length - 4; i++) {
    // JPEG SOI marker: FF D8 FF
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      // Find matching EOI marker FF D9 after at least 1024 bytes
      for (let j = i + 1024; j < bytes.length - 1; j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          const candidate = bytes.subarray(i, j + 2);
          if (!bestSlice || candidate.length > bestSlice.length) {
            bestSlice = candidate;
          }
          i = j + 1;
          break;
        }
      }
    }
  }
  return bestSlice && bestSlice.length > 2048 ? bestSlice : null;
}

export async function loadFloorplanUnderlayFile(
  file: File,
): Promise<{ dataUrl: string; width: number; height: number; note?: string }> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  let imageBlob: Blob = file;
  let note: string | undefined;

  if (isPdf) {
    const buf = await file.arrayBuffer();
    const extractedJpeg = extractEmbeddedJpegFromPdfBytes(new Uint8Array(buf));
    if (!extractedJpeg) {
      throw new Error(
        'Ovaj PDF je čisto vektorski bez ugrađene slike. Napravi brzi screenshot stranice (⌘⇧4 na Macu) i zalijepi ga izravno s ⌘V / Ctrl+V u editor!',
      );
    }
    const copy = new Uint8Array(extractedJpeg.byteLength);
    copy.set(extractedJpeg);
    imageBlob = new Blob([copy.buffer], { type: 'image/jpeg' });
    note = 'Izvučena skenirana stranica tlocrta iz PDF-a.';
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Nije moguće učitati datoteku slike.'));
    reader.readAsDataURL(imageBlob);
  });

  const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 1200,
        height: img.naturalHeight || 900,
      });
    img.onerror = () => reject(new Error('Datoteka nije valjana slika tlocrta.'));
    img.src = dataUrl;
  });

  return { dataUrl, width: dims.width, height: dims.height, note };
}
