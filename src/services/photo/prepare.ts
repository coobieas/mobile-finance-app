import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { PhotoImage } from './client';

/**
 * Longest side sent for recognition. A plate is easy to read at this size, and every extra
 * pixel costs upload time on mobile data and image tokens on the server.
 */
export const MAX_EDGE = 1568;
const JPEG_QUALITY = 0.7;

export interface PreparedPhoto extends PhotoImage {
  /** The smaller copy, also fine for the preview. */
  uri: string;
}

/**
 * A picked photo scaled down to MAX_EDGE and saved as JPEG. Decoding is already bounded, so
 * a 50-megapixel original never sits in memory at full size.
 */
export async function preparePhoto(uri: string): Promise<PreparedPhoto> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: MAX_EDGE, maxHeight: MAX_EDGE });
  try {
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({
        format: SaveFormat.JPEG,
        compress: JPEG_QUALITY,
        base64: true,
      });
      if (!saved.base64) throw new Error('The resized photo has no data');
      return { uri: saved.uri, base64: saved.base64, mimeType: 'image/jpeg' };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}
