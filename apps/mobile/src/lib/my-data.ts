import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { api } from './api';
import { sessionCookie } from './auth';
import { serverUrl } from './server';

/** Saves everything the server holds about you as a JSON file: a download in the browser, the share sheet on a phone. */
export async function downloadMyData(): Promise<void> {
  const name = `homefarer-my-data-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(await api.myDataBlob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const target = new File(new Directory(Paths.cache), name);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(`${serverUrl()}${api.myDataPath}`, target, {
    headers: { Cookie: await sessionCookie() },
  });
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save your data' });
}
