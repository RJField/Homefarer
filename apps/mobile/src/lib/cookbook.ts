import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { api } from './api';
import { sessionCookie } from './auth';
import { serverUrl } from './server';

/** Saves the cookbook zip: a download in the browser, the share sheet on a phone. */
export async function downloadCookbook(ids?: string[]): Promise<void> {
  const name = `homefarer-cookbook-${new Date().toISOString().slice(0, 10)}.zip`;
  if (Platform.OS === 'web') {
    const blob = await api.cookbookBlob(ids);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const target = new File(new Directory(Paths.cache), name);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(`${serverUrl()}${api.cookbookPath(ids)}`, target, {
    headers: { Cookie: sessionCookie() },
  });
  await Sharing.shareAsync(file.uri, { mimeType: 'application/zip', dialogTitle: 'Save your cookbook' });
}
