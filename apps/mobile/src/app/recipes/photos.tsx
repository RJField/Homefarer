import { MAX_PHOTO_PAGES } from '@homefarer/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { CropSheet } from '@/components/crop-sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { api, ApiError } from '@/lib/api';
import { setDraft } from '@/lib/draft';
import { useMe } from '@/lib/queries';
import {
  choosePages,
  cropPage,
  clearPendingPages,
  discardPhotos,
  pendingPages,
  roomFor,
  rotatePage,
  takePages,
  type CropRect,
  type Page,
} from '@/lib/recipe-photos';
import { RequireSession } from '@/lib/session';

export default function PhotosScreen() {
  return (
    <RequireSession>
      <Photos />
    </RequireSession>
  );
}

/**
 * The pages of a recipe from photos: check them (crop, turn, reorder, remove, add more), then send them to the
 * household's AI to be read. From the document scanner it goes straight to reading.
 */
function Photos() {
  const theme = useTheme();
  const me = useMe();
  const [start] = useState(pendingPages);
  const [pages, setPages] = useState<Page[]>(start?.pages ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [cropping, setCropping] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** Bumped by Cancel, so a reading that comes back afterwards is ignored. */
  const attempt = useRef(0);
  /** Set once the pages go on to the check screen, which deletes them itself. */
  const handedOn = useRef(false);

  useEffect(() => {
    clearPendingPages();
    if (start?.read && start.pages.length > 0) void read(start.pages);
    // Photos are never kept: leaving without a recipe deletes them.
    return () => {
      if (!handedOn.current) discardPhotos();
    };
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const household = me.data?.households[0];
  const source = household?.aiSource?.label ?? 'your AI';
  const room = roomFor(pages);
  const current = pages.find((p) => p.key === selected) ?? null;
  const index = current ? pages.indexOf(current) : -1;

  async function add(how: 'take' | 'choose') {
    setError(null);
    setBusy(true);
    try {
      const more = how === 'take' ? (await takePages(room)).pages : await choosePages(room);
      setPages((p) => [...p, ...more].slice(0, MAX_PHOTO_PAGES));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function change(page: Page, make: (p: Page) => Promise<Page>) {
    setBusy(true);
    try {
      const next = await make(page);
      setPages((ps) => ps.map((p) => (p.key === page.key ? next : p)));
      setSelected(next.key);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  function move(by: -1 | 1) {
    if (index < 0) return;
    const to = index + by;
    if (to < 0 || to >= pages.length) return;
    const next = [...pages];
    [next[index], next[to]] = [next[to]!, next[index]!];
    setPages(next);
  }

  function remove() {
    if (!current) return;
    setPages((ps) => ps.filter((p) => p.key !== current.key));
    setSelected(null);
  }

  async function read(toRead: Page[]) {
    const mine = ++attempt.current;
    setError(null);
    setReading(true);
    try {
      const draft = await api.importRecipePhotos(toRead);
      if (mine !== attempt.current) return;
      track('recipe_import', { from: 'photo', ok: true, pages: toRead.length });
      handedOn.current = true;
      setDraft({ ...draft, photos: draft.photos ? { ...draft.photos, uris: toRead.map((p) => p.uri) } : undefined });
      router.replace('/recipes/edit');
    } catch (e) {
      if (mine !== attempt.current) return;
      track('recipe_import', { from: 'photo', ok: false, pages: toRead.length, ...(e instanceof ApiError && e.code ? { code: e.code } : {}) });
      setError(e);
      setReading(false);
    }
  }

  if (reading) {
    return (
      <Screen>
        <Card style={styles.reading}>
          {pages[0] ? (
            <Image source={{ uri: pages[0].uri }} style={styles.readingPage} contentFit="contain" accessibilityIgnoresInvertColors />
          ) : null}
          <ActivityIndicator color={theme.tint} />
          <ThemedText type="smallBold">Reading your recipe</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Usually 10 to 30 seconds, a little longer for many pages. The AI also sorts the ingredients and amounts, and
            moves the prep up front.
          </ThemedText>
        </Card>
        <Button
          kind="secondary"
          title="Cancel"
          onPress={() => {
            attempt.current++;
            setReading(false);
          }}
        />
      </Screen>
    );
  }

  const code = error instanceof ApiError ? error.code : undefined;
  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">
          {pages.length === 0 ? 'No pages yet' : pages.length === 1 ? '1 page' : `${pages.length} pages`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {pages.length === 0
            ? `Take or choose photos of the recipe's pages, up to ${MAX_PHOTO_PAGES}.`
            : 'Tap a page to crop, turn, move or remove it.'}
        </ThemedText>
        {pages.length > 0 ? (
          <View style={styles.strip}>
            {pages.map((p, n) => (
              <Pressable
                key={p.key}
                accessibilityRole="button"
                accessibilityLabel={`Page ${n + 1}`}
                accessibilityState={{ selected: p.key === selected }}
                onPress={() => setSelected((s) => (s === p.key ? null : p.key))}
                style={[styles.thumb, { borderColor: p.key === selected ? theme.tint : theme.border }]}>
                <Image source={{ uri: p.uri }} style={styles.fill} contentFit="cover" accessibilityIgnoresInvertColors />
                <View style={[styles.badge, { backgroundColor: theme.text }]}>
                  <ThemedText type="smallBold" style={{ color: theme.background }}>
                    {n + 1}
                  </ThemedText>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
        {current ? (
          <View style={styles.selected}>
            <Image
              source={{ uri: current.uri }}
              style={[styles.preview, { aspectRatio: current.width / current.height }]}
              contentFit="contain"
              accessibilityLabel={`Page ${index + 1}`}
            />
            <View style={styles.actions}>
              <Button kind="secondary" title="Crop" onPress={() => setCropping(current)} disabled={busy} />
              <Button kind="secondary" title="Turn" onPress={() => change(current, rotatePage)} disabled={busy} />
              <Button kind="secondary" title="Earlier" onPress={() => move(-1)} disabled={busy || index === 0} />
              <Button kind="secondary" title="Later" onPress={() => move(1)} disabled={busy || index === pages.length - 1} />
              <Button kind="danger" title="Remove" onPress={remove} disabled={busy} />
            </View>
          </View>
        ) : null}
        {room > 0 ? (
          <View style={styles.actions}>
            <Button kind="secondary" title="＋ Take photos" onPress={() => add('take')} busy={busy} />
            <Button kind="secondary" title="＋ Choose photos" onPress={() => add('choose')} disabled={busy} />
          </View>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            That's the most for one recipe ({MAX_PHOTO_PAGES} pages).
          </ThemedText>
        )}
      </Card>

      {error ? (
        <Card>
          <ErrorText error={error} />
          {code === 'ai_off' || code === 'ai_no_images' ? (
            <Button kind="secondary" title="Open Household settings" onPress={() => router.push('/household')} />
          ) : null}
        </Card>
      ) : null}

      <ThemedText type="small" themeColor="textSecondary">
        The photos go to {source} to be read. They aren&apos;t kept: the server forgets them straight away, and this
        device deletes them once the recipe is saved.
      </ThemedText>
      <Button
        title={pages.length > 1 ? `Read recipe (${pages.length} pages)` : 'Read recipe'}
        onPress={() => read(pages)}
        disabled={pages.length === 0 || busy}
      />

      {cropping ? (
        <CropSheet
          page={cropping}
          onCancel={() => setCropping(null)}
          onDone={(rect: CropRect) => {
            const page = cropping;
            setCropping(null);
            void change(page, (p) => cropPage(p, rect));
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  thumb: { width: 72, height: 96, borderRadius: 8, borderWidth: 2, overflow: 'hidden' },
  badge: { position: 'absolute', top: 4, left: 4, borderRadius: 6, paddingHorizontal: 6 },
  selected: { gap: Spacing.two },
  preview: { width: '100%', maxHeight: 420, borderRadius: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  reading: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.four },
  readingPage: { width: 150, height: 200, borderRadius: 8 },
});
