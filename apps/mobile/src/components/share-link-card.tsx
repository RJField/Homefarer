import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, CollapsibleSection, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';

const EXPIRY = [
  { days: 1, label: '1 day' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: null, label: 'Until I turn it off' },
] as const;

/**
 * Read-only links for people outside the household, such as a recipe for a
 * friend. Anyone with the link can see it, so links expire unless the
 * person says otherwise, and each can be turned off.
 */
/**
 * A list's or recipe's settings (who sees it, links, delete), folded away
 * by default. Closed, it still says when links are on, so none is forgotten.
 */
export function SettingsSection({
  title,
  type,
  id,
  children,
}: {
  title: string;
  type: 'recipe' | 'list';
  id: string;
  children: ReactNode;
}) {
  const links = useQuery({ queryKey: ['shares', type, id], queryFn: () => api.shareLinks(type, id) });
  const n = links.data?.length ?? 0;
  return (
    <CollapsibleSection title={title} summary={n ? `${n} ${n === 1 ? 'link' : 'links'} on` : undefined}>
      {children}
    </CollapsibleSection>
  );
}

export function ShareLinkCard({ type, id }: { type: 'recipe' | 'list'; id: string }) {
  const qc = useQueryClient();
  const key = ['shares', type, id];
  const links = useQuery({ queryKey: key, queryFn: () => api.shareLinks(type, id) });
  const [days, setDays] = useState<1 | 7 | 30 | null>(7);
  const [made, setMade] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const create = useMutation({
    mutationFn: () => api.createShareLink({ type, id, expiresInDays: days }),
    onSuccess: (link) => {
      setMade(link.url);
      setCopied(false);
      qc.invalidateQueries({ queryKey: key });
    },
  });
  const revoke = useMutation({
    mutationFn: api.revokeShareLink,
    onSuccess: () => {
      setMade(null);
      qc.invalidateQueries({ queryKey: key });
    },
  });

  /**
   * Hands the link on. On iOS it goes as a URL, not as text, so the share
   * sheet and Messages fetch the page and show its preview card: the title,
   * the Homefarer icon and the address (see the server's routes/share-page.ts).
   * Web uses the system share sheet where there is one (Safari on iPhone),
   * otherwise copies.
   */
  async function pass(url: string) {
    if (Platform.OS === 'web') {
      if (typeof navigator.share === 'function' && navigator.canShare?.({ url }) !== false) {
        try {
          await navigator.share({ url });
          return;
        } catch (e) {
          // Closing the sheet isn't an error; anything else falls back to copying.
          if (e instanceof DOMException && e.name === 'AbortError') return;
        }
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } else if (Platform.OS === 'ios') {
      await Share.share({ url });
    } else {
      await Share.share({ message: url });
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">Share a link</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Anyone with the link can see this {type === 'recipe' ? 'recipe' : 'list'}, without an account. They can&apos;t change it, and
        they won&apos;t see who you are.
      </ThemedText>
      <View style={styles.chips}>
        {EXPIRY.map((e) => (
          <Chip key={e.label} label={e.label} selected={days === e.days} onPress={() => setDays(e.days)} />
        ))}
      </View>
      <Button kind="secondary" title="Create link" onPress={() => create.mutate()} busy={create.isPending} />
      {made ? (
        <View style={styles.made}>
          <ThemedText type="small" selectable>
            {made}
          </ThemedText>
          <Button title={copied ? 'Copied' : Platform.OS === 'web' && typeof navigator.share !== 'function' ? 'Copy link' : 'Send link'} onPress={() => pass(made)} />
          <ThemedText type="small" themeColor="textSecondary">
            This is the only time the link is shown. Make a new one if you lose it.
          </ThemedText>
        </View>
      ) : null}
      {links.data?.length ? (
        <View style={styles.list}>
          {links.data.map((l) => (
            <View key={l.id} style={styles.row}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                Link from {new Date(l.createdAt).toLocaleDateString()},{' '}
                {l.expiresAt ? `works until ${new Date(l.expiresAt).toLocaleDateString()}` : 'works until turned off'}
              </ThemedText>
              <Button kind="danger" title="Turn off" onPress={() => revoke.mutate(l.id)} />
            </View>
          ))}
        </View>
      ) : null}
      <ErrorText error={create.error ?? revoke.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  made: { gap: Spacing.two },
  list: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
});
