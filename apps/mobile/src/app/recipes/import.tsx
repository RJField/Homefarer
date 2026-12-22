import { MAX_PHOTO_PAGES } from '@homefarer/shared';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BuildRecipeCard } from '@/components/build-recipe-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { Button, Card, ErrorText, Screen, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { setDraft } from '@/lib/draft';
import { useMe } from '@/lib/queries';
import { choosePages, setPendingPages, takePages } from '@/lib/recipe-photos';
import { RequireSession } from '@/lib/session';
import { track } from '@/lib/analytics';

export default function ImportScreen() {
  return (
    <RequireSession>
      <Import />
    </RequireSession>
  );
}

function Import() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<unknown>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<unknown>(null);
  const me = useMe();
  const household = me.data?.households[0];

  /**
   * Pages from the camera or the photo library, on to the photo screen. Straight to reading from the document
   * scanner, which already let the person check each page; otherwise to the pages, to add more or crop.
   */
  async function fromPhotos(how: 'take' | 'choose') {
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const got = how === 'take' ? await takePages(MAX_PHOTO_PAGES) : { pages: await choosePages(MAX_PHOTO_PAGES), scanner: false };
      if (got.pages.length === 0) return;
      setPendingPages(got.pages, got.scanner);
      router.push('/recipes/photos');
    } catch (e) {
      setPhotoError(e);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function fromPdf() {
    setPdfError(null);
    const picked = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    setPdfBusy(true);
    try {
      setDraft(await api.importRecipePdf({ uri: asset.uri, name: asset.name, file: asset.file }));
      track('recipe_import', { from: 'pdf', ok: true });
      router.push('/recipes/edit');
    } catch (e) {
      track('recipe_import', { from: 'pdf', ok: false });
      setPdfError(e);
    } finally {
      setPdfBusy(false);
    }
  }

  async function fromLink() {
    setBusy(true);
    setError(null);
    try {
      setDraft(await api.importRecipeUrl(url.trim()));
      track('recipe_import', { from: 'link', ok: true });
      router.push('/recipes/edit');
    } catch (e) {
      track('recipe_import', { from: 'link', ok: false });
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {me.data?.ai ? <BuildRecipeCard /> : null}
      <Card>
        <ThemedText type="smallBold">From a photo</ThemedText>
        {me.data && !me.data.ai ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              Reading a photo needs AI, and it&apos;s turned off
              {me.data.aiAvailable ? ' for your household' : ' on this server'}.
              {me.data.aiAvailable && household && household.role !== 'owner'
                ? ' Only the household owner can turn it on, in Household.'
                : ''}
            </ThemedText>
            {me.data.aiAvailable && household?.role === 'owner' ? (
              <Button kind="secondary" title="Turn on AI in Household" onPress={() => router.push('/household')} />
            ) : null}
          </>
        ) : (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              A printed recipe from a cookbook, magazine or printout. Up to {MAX_PHOTO_PAGES} pages.
            </ThemedText>
            <ErrorText error={photoError} />
            <View style={styles.row}>
              <Button title="Scan pages" onPress={() => fromPhotos('take')} busy={photoBusy} style={styles.flex} />
              <Button kind="secondary" title="Choose photos" onPress={() => fromPhotos('choose')} disabled={photoBusy} style={styles.flex} />
            </View>
          </>
        )}
      </Card>
      <Card>
        <ThemedText type="smallBold">From a web link</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Paste the address of a recipe page. You can check and change everything before it is saved.
        </ThemedText>
        <TextField
          placeholder="https://…"
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          keyboardType="url"
          onSubmitEditing={fromLink}
        />
        <ErrorText error={error} />
        <Button title="Import recipe" onPress={fromLink} busy={busy} disabled={!/^https?:\/\/\S+\.\S+/.test(url.trim())} />
      </Card>
      <Card>
        <ThemedText type="smallBold">From a PDF</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          A recipe saved as a PDF, up to 10 MB. For a scan of a paper recipe, use From a photo.
        </ThemedText>
        <ErrorText error={pdfError} />
        <Button kind="secondary" title="Choose a PDF" onPress={fromPdf} busy={pdfBusy} />
      </Card>
      <Card>
        <ThemedText type="smallBold">Type it in</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Start with an empty recipe, for family recipes and anything not online.
        </ThemedText>
        <Button
          kind="secondary"
          title="Start from scratch"
          onPress={() => {
            setDraft(null);
            router.push('/recipes/edit');
          }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  flex: { flexGrow: 1 },
});
