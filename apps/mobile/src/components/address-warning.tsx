/**
 * On the web: says so when the app is open at an address other than the one
 * the server is set up for (PUBLIC_URL), or without https. Passkeys, sign-in
 * cookies, offline use and notifications are tied to that address, so they
 * quietly fail otherwise. Shows nothing in the phone apps, or when all is well.
 */
import { Linking, Platform, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { addressProblem } from '@/lib/address';

export function AddressWarning({ publicUrl }: { publicUrl: string | undefined }) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const problem = addressProblem(window.location.href, publicUrl);
  if (!problem) return null;
  return (
    <Card>
      <ThemedText type="smallBold">
        {problem.kind === 'elsewhere' ? 'Open Homefarer at its own address' : 'This connection isn’t secure'}
      </ThemedText>
      {problem.kind === 'elsewhere' ? (
        <ThemedText type="small" themeColor="textSecondary">
          This Homefarer is set up for{' '}
          <ThemedText type="small" style={styles.link} onPress={() => Linking.openURL(problem.origin)}>
            {problem.origin}
          </ThemedText>
          . Passkeys, staying signed in, offline use and notifications only work there. If that address is wrong,
          whoever runs this server should change PUBLIC_URL.
        </ThemedText>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Homefarer is open without https here, so passkeys, offline use and notifications won’t work, and what you
          type travels unprotected. Whoever runs this server can add https with one of the options in the
          self-hosting guide.
        </ThemedText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({ link: { textDecorationLine: 'underline' } });
