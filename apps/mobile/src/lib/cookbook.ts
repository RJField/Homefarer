import type { CookbookRequest } from '@homefarer/shared';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { api } from './api';
import { sessionCookie } from './auth';
import { serverUrl } from './server';

const today = () => new Date().toISOString().slice(0, 10);

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Makes the cookbook PDF and saves it: a download in the browser, the share sheet on a phone. */
export async function downloadCookbookPdf(request: CookbookRequest): Promise<void> {
  const name = `homefarer-cookbook-${today()}.pdf`;
  const bytes = await api.cookbookPdf(request);
  if (Platform.OS === 'web') {
    save(new Blob([bytes], { type: 'application/pdf' }), name);
    return;
  }
  const target = new File(new Directory(Paths.cache), name);
  if (target.exists) target.delete();
  target.create();
  await target.write(new Uint8Array(bytes));
  await Sharing.shareAsync(target.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Save your cookbook' });
}

/** Makes the print-ready files (inside pages and cover, zipped) and saves them like the PDF. */
export async function downloadCookbookPrint(request: CookbookRequest): Promise<void> {
  const name = `homefarer-cookbook-print-${today()}.zip`;
  const bytes = await api.cookbookPrint(request);
  if (Platform.OS === 'web') {
    save(new Blob([bytes], { type: 'application/zip' }), name);
    return;
  }
  const target = new File(new Directory(Paths.cache), name);
  if (target.exists) target.delete();
  target.create();
  await target.write(new Uint8Array(bytes));
  await Sharing.shareAsync(target.uri, { mimeType: 'application/zip', dialogTitle: 'Save the files for the printer' });
}

/** Saves the recipes as a zip with one PDF each. */
export async function downloadCookbook(ids?: string[]): Promise<void> {
  const name = `homefarer-cookbook-${today()}.zip`;
  if (Platform.OS === 'web') {
    save(await api.cookbookBlob(ids), name);
    return;
  }
  const target = new File(new Directory(Paths.cache), name);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(`${serverUrl()}${api.cookbookPath(ids)}`, target, {
    headers: { Cookie: await sessionCookie() },
  });
  await Sharing.shareAsync(file.uri, { mimeType: 'application/zip', dialogTitle: 'Save your cookbook' });
}
