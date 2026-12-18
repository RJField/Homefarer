import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Screen, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { setDraft } from '@/lib/draft';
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
          A recipe saved as a PDF, up to 10 MB. Scans of paper recipes can't be read yet.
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
