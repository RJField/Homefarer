import { MAX_PHOTO_PAGES, PHOTO_LONG_SIDE } from '@homefarer/shared';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { scanPages } from '@/lib/scan';

/** One page of a recipe, as a JPEG on the device that's small enough to send. */
export type Page = { key: string; uri: string; width: number; height: number };

/** A crop in the page's own pixels. */
export type CropRect = { originX: number; originY: number; width: number; height: number };

let nextKey = 0;

/** Every file this import made or was handed, so they can all be deleted when it's done. */
const made = new Set<string>();

async function save(context: ReturnType<typeof ImageManipulator.manipulate>): Promise<Page> {
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  made.add(saved.uri);
  return { key: `page-${nextKey++}`, uri: saved.uri, width: saved.width, height: saved.height };
}

/** Shrinks a photo to at most PHOTO_LONG_SIDE on its long side, as a JPEG. */
export function preparePage(uri: string): Promise<Page> {
  return save(ImageManipulator.manipulate(uri, { maxWidth: PHOTO_LONG_SIDE, maxHeight: PHOTO_LONG_SIDE }));
}

export function rotatePage(page: Page): Promise<Page> {
  return save(ImageManipulator.manipulate(page.uri).rotate(90));
}

export function cropPage(page: Page, rect: CropRect): Promise<Page> {
  return save(ImageManipulator.manipulate(page.uri).crop(rect));
}

/**
 * New pages from the camera. On phones with the document scanner, the person shoots several pages in a row and
 * saves them together; elsewhere it's one photo at a time.
 */
export async function takePages(room: number, what = 'recipe'): Promise<{ pages: Page[]; scanner: boolean }> {
  if (room <= 0) return { pages: [], scanner: false };
  const scanned = await scanPages(room);
  if (scanned) {
    scanned.forEach((uri) => made.add(uri));
    return { pages: await Promise.all(scanned.map(preparePage)), scanner: true };
  }
  if (Platform.OS !== 'web') {
    const allowed = await ImagePicker.requestCameraPermissionsAsync();
    if (!allowed.granted) throw new Error(`Allow the camera in Settings to take a photo of a ${what}.`);
  }
  const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (shot.canceled) return { pages: [], scanner: false };
  return { pages: await Promise.all(shot.assets.slice(0, room).map((a) => preparePage(a.uri))), scanner: false };
}

/** Pages from photos already taken, in the order they were picked. */
export async function choosePages(room: number): Promise<Page[]> {
  if (room <= 0) return [];
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: room,
    quality: 1,
  });
  if (picked.canceled) return [];
  return Promise.all(picked.assets.slice(0, room).map((a) => preparePage(a.uri)));
}

/** Deletes every photo this import made: they're never kept once the recipe is saved or the import is dropped. */
export function discardPhotos(): void {
  for (const uri of made) {
    try {
      if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
      else if (Platform.OS !== 'web') new File(uri).delete();
    } catch {
      // Already gone, or in a folder the system clears itself.
    }
  }
  made.clear();
}

/** Room left for more pages. */
export const roomFor = (pages: Page[]) => Math.max(0, MAX_PHOTO_PAGES - pages.length);

/** Hands pages from the Add a recipe screen to the photo screen. */
let handoff: { pages: Page[]; read: boolean } | null = null;

export function setPendingPages(pages: Page[], read: boolean): void {
  handoff = { pages, read };
}

/**
 * The pages handed over, left in place: a render can be thrown away before it shows, so the photo screen only
 * clears them (clearPendingPages) once it's on screen.
 */
export function pendingPages(): { pages: Page[]; read: boolean } | null {
  return handoff;
}

export function clearPendingPages(): void {
  handoff = null;
}
