/**
 * ocr.js — Tesseract.js OCR wrapper
 * Extracts text from an image using Tesseract.js v4 (loaded via CDN).
 *
 * Tesseract.js docs: https://github.com/naptha/tesseract.js
 * Language data is fetched from projectnaptha CDN on first use.
 */

const OCR = (() => {

  /**
   * Recognize text from an image source.
   * @param {File|Blob|string} imageSource - File object, Blob, data URL, or image URL
   * @param {Function} onProgress - callback({ status, progress }) called during recognition
   * @returns {Promise<string>} Extracted text
   */
  async function recognize(imageSource, onProgress = () => {}) {
    const { createWorker } = Tesseract;

    onProgress({ status: 'loading', progress: 0 });

    const worker = await createWorker('eng', 1, {
      logger(m) {
        if (m.status === 'recognizing text') {
          onProgress({ status: 'recognizing', progress: m.progress });
        } else if (m.status === 'loading language traineddata') {
          onProgress({ status: 'loading', progress: m.progress * 0.5 });
        } else if (m.status === 'initializing api') {
          onProgress({ status: 'init', progress: m.progress });
        }
      }
    });

    try {
      const { data } = await worker.recognize(imageSource);
      onProgress({ status: 'done', progress: 1 });
      return data.text;
    } finally {
      await worker.terminate();
    }
  }

  /**
   * Pre-process the extracted raw text:
   * — Remove lines that are too short or look like noise
   * — Normalize whitespace and line endings
   */
  function cleanRawText(raw) {
    return raw
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 1)           // drop single-char noise lines
      .filter(l => !/^[-_=*#|•·]+$/.test(l)) // drop lines that are only symbols
      .join('\n');
  }

  return { recognize, cleanRawText };
})();
