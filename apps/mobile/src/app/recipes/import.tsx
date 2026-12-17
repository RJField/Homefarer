import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Screen, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { setDraft } from '@/lib/draft';
import { RequireSession } from '@/lib/session';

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

  async function fromLink() {
    setBusy(true);
    setError(null);
    try {
      setDraft(await api.importRecipeUrl(url.trim()));
      router.push('/recipes/edit');
    } catch (e) {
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
