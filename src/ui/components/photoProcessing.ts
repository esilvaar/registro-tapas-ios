import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { MAX_PHOTO_SIDE } from '../../reader/labelReader';

/**
 * Photo reduced to the reader's size, as JPEG base64 (the reader would shrink it anyway). Rendering it
 * again also writes the pixels upright, so the reader never depends on the EXIF orientation.
 */
export async function shrinkPhoto(uri: string, width: number, height: number): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  const longest = Math.max(width, height);
  if (longest > MAX_PHOTO_SIDE) {
    context.resize(width >= height ? { width: MAX_PHOTO_SIDE, height: null } : { width: null, height: MAX_PHOTO_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
  return saved.base64 ?? '';
}

/**
 * A photo from the phone's gallery, ready for a reader (JPEG base64), or null if the operator cancelled.
 * The system picker needs no permission to choose one photo. [onChosen] runs before the photo is reduced.
 */
export async function pickPhotoFromGallery(onChosen: () => void): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  onChosen();
  return shrinkPhoto(asset.uri, asset.width, asset.height);
}
