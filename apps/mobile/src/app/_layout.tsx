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
      persistOptions={{
        persister,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        // Shared links are opened by people outside the household, often on someone else's device: keep nothing.
        dehydrateOptions: {
          // Nor the person's own Google calendar: it's read live and stays off the device's storage.
          shouldDehydrateQuery: (q) =>
            q.queryKey[0] !== 'public-share' && !(q.queryKey[0] === 'events' && q.queryKey[1] === 'own') && q.state.status === 'success',
        },
      }}
      // Edits queued before the app was closed are sent once the cache is back.
      onSuccess={() => queryClient.resumePausedMutations()}>
      <Live />
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack screenOptions={{ headerShadowVisible: false }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
          <Stack.Screen name="lists/[id]" options={{ title: 'List' }} />
          <Stack.Screen name="recipes/[id]" options={{ title: 'Recipe' }} />
          <Stack.Screen name="recipes/import" options={{ title: 'Add a recipe' }} />
          <Stack.Screen name="recipes/edit" options={{ title: 'Check the recipe' }} />
          <Stack.Screen name="chats/[id]" options={{ title: 'Chat' }} />
          <Stack.Screen name="chats/new" options={{ title: 'New chat' }} />
          <Stack.Screen name="shop/index" options={{ title: "I'm going shopping" }} />
          <Stack.Screen name="shop/[id]" options={{ title: 'Shopping' }} />
          <Stack.Screen name="checkin" options={{ title: "This week's check-in" }} />
          <Stack.Screen name="avatar" options={{ title: 'Your avatar' }} />
          <Stack.Screen name="events/edit" options={{ title: 'Family calendar' }} />
          <Stack.Screen name="s/[token]" options={{ title: 'Shared' }} />
          <Stack.Screen name="invite/[id]" options={{ title: 'Join household' }} />
          <Stack.Screen name="sign-in" options={{ title: 'Homefarer', headerBackVisible: false }} />
          <Stack.Screen name="reset-password" options={{ title: 'New password' }} />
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
