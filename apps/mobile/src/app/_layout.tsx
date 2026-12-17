import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { authClient } from '@/lib/auth';
import { useLiveUpdates } from '@/lib/live';
import { persister, queryClient } from '@/lib/queries';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 7 * 24 * 60 * 60 * 1000 }}
      // Edits queued before the app was closed are sent once the cache is back.
      onSuccess={() => queryClient.resumePausedMutations()}>
      <Live />
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack screenOptions={{ headerShadowVisible: false }}>
          <Stack.Screen name="index" options={{ title: 'Shopping lists' }} />
          <Stack.Screen name="lists/[id]" options={{ title: 'List' }} />
          <Stack.Screen name="household" options={{ title: 'Household' }} />
          <Stack.Screen name="invite/[id]" options={{ title: 'Join household' }} />
          <Stack.Screen name="sign-in" options={{ title: 'Homefarer', headerBackVisible: false }} />
        </Stack>
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}

function Live() {
  const session = authClient.useSession();
  useLiveUpdates(Boolean(session.data));
  return null;
}
