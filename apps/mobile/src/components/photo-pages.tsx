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
import { ApiError } from '@/lib/api';
import { useMe } from '@/lib/queries';
import {
  choosePages,
  cropPage,
  discardPhotos,
  roomFor,
  rotatePage,
  takePages,
  type CropRect,
  type Page,
} from '@/lib/recipe-photos';

/** The words a photo screen uses for what it reads. */
type PhotoWords = {
  /** "recipe", "letter". */
  thing: string;
  /** Under "Reading your letter", while the AI works. */
  reading: string;
  /** When this device deletes the photos: "once the recipe is saved". */
  deleted: string;
};

/**
 * The pages of something on paper, from photos: check them (crop, turn, reorder, remove, add more), then send them
 * to the household's AI to be read. From the document scanner it goes straight to reading.
 */
export function PhotoPages<T>({
  words,
  start = null,
  read: readPages,
  onRead,
  onFailed,
}: {
  words: PhotoWords;
  /** Pages already taken, and whether to read them straight away. */
  start?: { pages: Page[]; read: boolean } | null;
  read: (pages: Page[]) => Promise<T>;
  /** The reading is in. The next screen shows it, and deletes the photos when it's done with them. */
  onRead: (result: T, pages: Page[]) => void;
  onFailed: (error: unknown, pages: Page[]) => void;
}) {
  const theme = useTheme();
  const me = useMe();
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
    if (start?.read && start.pages.length > 0) void read(start.pages);
    // Photos are never kept: leaving without a result deletes them.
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
      const got = how === 'take' ? await takePages(room, words.thing) : { pages: await choosePages(room), scanner: false };
      const next = [...pages, ...got.pages].slice(0, MAX_PHOTO_PAGES);
      setPages(next);
      // The document scanner already let the person check every page.
      if (got.scanner && pages.length === 0 && next.length > 0) void read(next);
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
      const result = await readPages(toRead);
      if (mine !== attempt.current) return;
      handedOn.current = true;
      onRead(result, toRead);
    } catch (e) {
      if (mine !== attempt.current) return;
      onFailed(e, toRead);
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
          <ThemedText type="smallBold">Reading your {words.thing}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Usually 10 to 30 seconds, a little longer for many pages. {words.reading}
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
            ? `Take or choose photos of the ${words.thing}'s pages, up to ${MAX_PHOTO_PAGES}.`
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
            <Button kind={pages.length ? 'secondary' : 'primary'} title="＋ Take photos" onPress={() => add('take')} busy={busy} />
            <Button kind="secondary" title="＋ Choose photos" onPress={() => add('choose')} disabled={busy} />
          </View>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            That's the most for one {words.thing} ({MAX_PHOTO_PAGES} pages).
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
        device deletes them {words.deleted}.
      </ThemedText>
      {pages.length > 0 ? (
        <Button
          title={pages.length > 1 ? `Read ${words.thing} (${pages.length} pages)` : `Read ${words.thing}`}
          onPress={() => read(pages)}
          disabled={busy}
        />
      ) : null}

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
