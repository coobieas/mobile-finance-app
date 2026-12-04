import type { ImageResult } from 'expo-image-manipulator';

/**
 * Replacement for expo-image-manipulator in tests: every photo "resizes" to PREPARED, or the
 * save fails after setManipulatorResult(new Error(...)).
 * Use with: jest.mock('expo-image-manipulator', () =>
 *   require('../test-utils/image-manipulator-mock').imageManipulatorMock());
 * and call setManipulatorResult() in beforeEach.
 */
export const PREPARED: ImageResult = {
  uri: 'file:///prepared.jpg',
  width: 1568,
  height: 1176,
  base64: 'cHJlcGFyZWQ=',
};

let next: ImageResult | Error = PREPARED;
/** Native objects released so far, in order. */
export const released: string[] = [];

export function setManipulatorResult(result: ImageResult | Error = PREPARED) {
  next = result;
  released.length = 0;
}

export function imageManipulatorMock() {
  return {
    SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
    ImageManipulator: {
      manipulate: jest.fn(() => ({
        renderAsync: jest.fn(async () => ({
          saveAsync: jest.fn(async () => {
            if (next instanceof Error) throw next;
            return next;
          }),
          release: jest.fn(() => released.push('image')),
        })),
        release: jest.fn(() => released.push('context')),
      })),
    },
  };
}
