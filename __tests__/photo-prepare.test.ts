import { MAX_EDGE, preparePhoto } from '@/services/photo/prepare';

import { PREPARED, released, setManipulatorResult } from '../test-utils/image-manipulator-mock';

jest.mock('expo-image-manipulator', () =>
  require('../test-utils/image-manipulator-mock').imageManipulatorMock(),
);

beforeEach(() => setManipulatorResult());

describe('preparePhoto', () => {
  it('returns the smaller JPEG copy and frees the native image', async () => {
    expect(MAX_EDGE).toBe(1568);
    await expect(preparePhoto('file:///big.jpg')).resolves.toEqual({
      uri: PREPARED.uri,
      base64: PREPARED.base64,
      mimeType: 'image/jpeg',
    });
    expect(released).toEqual(['image', 'context']);
  });

  it('fails when the saved copy has no data, still freeing the native image', async () => {
    setManipulatorResult({ ...PREPARED, base64: undefined });
    await expect(preparePhoto('file:///big.jpg')).rejects.toThrow('no data');
    expect(released).toEqual(['image', 'context']);
  });
});
