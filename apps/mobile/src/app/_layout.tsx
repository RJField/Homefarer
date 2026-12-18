import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';

import { AppTabBar } from '@/components/app-tab-bar';
import { TripBar } from '@/components/trip-bar';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { AppearanceProvider, useAppearance } from '@/lib/appearance';
import { authClient } from '@/lib/auth';
import { useLiveUpdates } from '@/lib/live';
import { persister, queryClient } from '@/lib/queries';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <Root />
    </AppearanceProvider>
  );
}

function Root() {
  const scheme = useScheme();
  const theme = useTheme();
  const { ready } = useAppearance();

  // Wait for the saved theme, so the app doesn't open in the default colours and then change.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Headers, the tab bar and screen backgrounds come from the navigation theme.
  const navigationTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.tint,
        background: theme.background,
        card: theme.backgroundElement,
        text: theme.text,
        border: theme.border,
        notification: theme.accent,
      },
    };
  }, [scheme, theme]);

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
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ThemeProvider value={navigationTheme}>
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShadowVisible: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
            <Stack.Screen name="lists/[id]" options={{ title: 'List' }} />
            <Stack.Screen name="recipes/[id]" options={{ title: 'Recipe' }} />
            <Stack.Screen name="recipes/import" options={{ title: 'Add a recipe' }} />
            <Stack.Screen name="recipes/edit" options={{ title: 'Check the recipe' }} />
            <Stack.Screen name="chats/[id]" options={{ title: 'Chat' }} />
            <Stack.Screen name="chats/new" options={{ title: 'New chat' }} />
            <Stack.Screen name="chats/archived" options={{ title: 'Archived chats' }} />
            <Stack.Screen name="pantry/index" options={{ title: 'Pantry' }} />
            <Stack.Screen name="pantry/put-away" options={{ title: 'Put it away' }} />
            <Stack.Screen name="shop/index" options={{ title: "I'm going shopping" }} />
            <Stack.Screen name="shop/[id]" options={{ title: 'Shopping' }} />
            <Stack.Screen name="checkin" options={{ title: "This week's check-in" }} />
            <Stack.Screen name="avatar" options={{ title: 'Your avatar' }} />
            <Stack.Screen name="dietary" options={{ title: 'Your dietary needs' }} />
            <Stack.Screen name="events/edit" options={{ title: 'Family calendar' }} />
            <Stack.Screen name="chores/edit" options={{ title: 'Chore' }} />
            <Stack.Screen name="chores/day" options={{ title: 'Chore' }} />
            <Stack.Screen name="s/[token]" options={{ title: 'Shared' }} />
            <Stack.Screen name="invite/[id]" options={{ title: 'Join household' }} />
            <Stack.Screen name="sign-in" options={{ title: 'Homefarer', headerBackVisible: false }} />
            <Stack.Screen name="reset-password" options={{ title: 'New password' }} />
          </Stack>
        </View>
        {/* While you're shopping, the way back to your list stays on every screen. */}
        <TripBar />
        {/* The main menu stays under every screen, not just the five tabs. */}
        <AppTabBar />
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}

function Live() {
  const session = authClient.useSession();
  useLiveUpdates(Boolean(session.data));
  return null;
}
