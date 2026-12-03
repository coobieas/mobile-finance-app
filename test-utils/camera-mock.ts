/**
 * Replacement for expo-camera in screen tests: CameraView renders a plain View that keeps its
 * props, so a test can fire `barcodeScanned` on it and read `enableTorch`.
 * Use with: jest.mock('expo-camera', () => require('../test-utils/camera-mock').cameraMock());
 * and call setCameraPermission() in beforeEach.
 */
export function cameraMock() {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    CameraView: (props: object) => createElement(View, props),
    useCameraPermissions: jest.fn(),
  };
}

type Permission = { granted: boolean; canAskAgain: boolean } | null;

export const CAMERA_GRANTED: Permission = { granted: true, canAskAgain: true };

/** Sets what useCameraPermissions returns; null means it is still loading. */
export function setCameraPermission(
  permission: Permission,
  request: jest.Mock = jest.fn(),
): jest.Mock {
  const { useCameraPermissions } = jest.requireMock('expo-camera');
  const response = permission && {
    ...permission,
    status: permission.granted ? 'granted' : permission.canAskAgain ? 'undetermined' : 'denied',
    expires: 'never',
  };
  (useCameraPermissions as jest.Mock).mockReset().mockReturnValue([response, request, jest.fn()]);
  return request;
}
