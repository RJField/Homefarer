import { TurboModuleRegistry } from 'react-native';

/**
 * Opens the phone's own document scanner (VisionKit on iPhone, ML Kit on Android): it finds each page's edges,
 * straightens it, and lets the person shoot page after page before saving. Returns the pages' file uris, [] when
 * cancelled, or null when there's no scanner in this build (Expo Go), so the caller can use the plain camera.
 */
export async function scanPages(max: number): Promise<string[] | null> {
  if (!TurboModuleRegistry.get('DocumentScanner')) return null;
  // Loaded only now: the module throws on import where the native part is missing.
  const { default: DocumentScanner, ResponseType, ScanDocumentResponseStatus } = await import('react-native-document-scanner-plugin');
  const result = await DocumentScanner.scanDocument({
    croppedImageQuality: 90,
    maxNumDocuments: max,
    responseType: ResponseType.ImageFilePath,
  });
  if (result.status !== ScanDocumentResponseStatus.Success) return [];
  return (result.scannedImages ?? []).slice(0, max);
}
