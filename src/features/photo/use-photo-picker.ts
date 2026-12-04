import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';

export const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  // The photo is scaled down and compressed again before upload (preparePhoto).
  quality: 0.8,
  exif: false,
};

export type PickProblem = 'camera_denied' | 'camera_blocked';

/**
 * Taking a photo with the camera (asking for access first) or picking one from the gallery;
 * `onPicked` gets the photo unless the person cancels.
 */
export function usePhotoPicker(onPicked: (asset: ImagePicker.ImagePickerAsset) => void) {
  const [problem, setProblem] = useState<PickProblem | null>(null);
  const handle = (result: ImagePicker.ImagePickerResult) => {
    if (!result.canceled && result.assets[0]) onPicked(result.assets[0]);
  };
  return {
    problem,
    takePhoto: async () => {
      setProblem(null);
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setProblem(permission.canAskAgain ? 'camera_denied' : 'camera_blocked');
        return;
      }
      handle(await ImagePicker.launchCameraAsync(PICKER_OPTIONS));
    },
    pickPhoto: async () => {
      setProblem(null);
      handle(await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));
    },
  };
}
