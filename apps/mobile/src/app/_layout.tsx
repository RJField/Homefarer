import { useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppTabBar } from '@/components/app-tab-bar';
import { DockLayout } from '@/components/dock-space';
import { TripBar } from '@/components/trip-bar';
import { RoomTitle } from '@/components/room-header';
import { roomPalette } from '@/constants/theme';
import { RoomProvider, useScheme, useTheme } from '@/hooks/use-theme';
import { AppearanceProvider, useAppearance } from '@/lib/appearance';
import { useTelemetry } from '@/lib/analytics';
import { useSendPastMeals } from '@/lib/health-log';
import { useLiveUpdates } from '@/lib/live';
import { api } from '@/lib/api';
import { CACHE_VERSION, keys, persister, queryClient } from '@/lib/queries';
import { roomFor } from '@/lib/rooms';
import { useServer } from '@/lib/server';
import { useSignedIn } from '@/lib/session';
import { registerServiceWorker } from '@/lib/web-app';

SplashScreen.preventAutoHideAsync();

// On the web, keep the app on the device so it opens without a connection.
registerServiceWorker()?.catch(() => undefined);

/**
 * If anything still breaks while the app opens, say so instead of leaving a blank screen. Trying again first forgets
 * what's kept on the device, since an old cache is the likeliest cause; everything is fetched again from the server.
 * Plain components and colours on purpose: the themed ones may be what broke.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  const tryAgain = async () => {
    setBusy(true);
    try {
      queryClient.clear();
      await persister.removeClient();
    } catch {
      // Nothing kept, or storage unavailable: try again anyway.
    }
    await retry();
    setBusy(false);
  };
  return (
    <View style={boundary.screen}>
      <Text style={boundary.title}>Something went wrong opening Homefarer</Text>
      <Text style={boundary.body}>Trying again clears what's saved on this device and loads it fresh from your server.</Text>
      <Pressable accessibilityRole="button" onPress={tryAgain} disabled={busy} style={boundary.button}>
        <Text style={boundary.buttonText}>{busy ? 'Trying again…' : 'Try again'}</Text>
      </Pressable>
      <Text style={boundary.detail} selectable>
        {error.message}
      </Text>
    </View>
  );
}

const boundary = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#faf7f2' },
  title: { fontSize: 20, fontWeight: '600', color: '#2b2622', textAlign: 'center' },
  body: { fontSize: 15, color: '#5b534c', textAlign: 'center', maxWidth: 360 },
  button: { backgroundColor: '#2b2622', borderRadius: 999, paddingHorizontal: 22, paddingVertical: 12 },
  buttonText: { color: '#faf7f2', fontSize: 16, fontWeight: '600' },
  detail: { fontSize: 12, color: '#8a8179', textAlign: 'center', maxWidth: 360 },
});

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <ServerRoot />
    </AppearanceProvider>
  );
}

/** The phone apps can move to another server: everything below starts again when they do. */
function ServerRoot() {
  const { url } = useServer();
  return <Root key={url} />;
}

function Root() {
  const scheme = useScheme();
  const theme = useTheme();
  const { ready, theme: themeName } = useAppearance();

  // Wait for the saved theme, so the app doesn't open in the default colours and then change.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Behind the screens on Android, so the window doesn't flash white as the keyboard opens or a screen slides in.
  useEffect(() => {
    if (Platform.OS === 'android') SystemUI.setBackgroundColorAsync(theme.background).catch(() => undefined);
  }, [theme.background]);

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
        buster: CACHE_VERSION,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        // Shared links are opened by people outside the household, often on someone else's device: keep nothing.
        dehydrateOptions: {
          // Nor the person's own Google calendar: it's read live and stays off the device's storage.
          // A refetch that failed with no connection keeps the last good data, so keep that too: otherwise reopening the
          // app offline would find the screen empty.
          shouldDehydrateQuery: (q) =>
            // Nor phone numbers.
            q.queryKey[0] !== 'public-share' && q.queryKey[0] !== 'textContacts' && q.queryKey[0] !== 'myTextPhone' && !(q.queryKey[0] === 'events' && q.queryKey[1] === 'own') && q.state.data !== undefined,
        },
      }}
      // Edits queued before the app was closed are sent once the cache is back.
      onSuccess={() => queryClient.resumePausedMutations()}>
      <Live />
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ThemeProvider value={navigationTheme}>
        {/* The main menu floats over the bottom of every screen, not just the five tabs, and while you're shopping the
            way back to your list floats just above it. Screens scroll on under both. */}
        <DockLayout
          dock={
            <>
              <RoomProvider route="shop">
                <TripBar />
              </RoomProvider>
              <AppTabBar />
            </>
          }>
          <Stack
            // Each screen knows its room from its own route, so the screens underneath keep theirs.
            screenLayout={({ route, children }) => <RoomProvider route={route.name}>{children}</RoomProvider>}
            screenOptions={({ route }) => {
              // A screen further into a room keeps the room's light: its colour on the back button and a soft wash
              // behind the header, with the room's name over the title.
              const room = roomFor(route.name);
              if (room === 'house') return { headerShadowVisible: false };
              const lit = roomPalette(themeName, scheme, room);
              return {
                headerShadowVisible: false,
                headerTintColor: lit.tint,
                headerStyle: { backgroundColor: lit.backgroundSelected },
                headerTitle: ({ children }) => <RoomTitle room={room}>{children}</RoomTitle>,
              };
            }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
            <Stack.Screen name="lists/[id]" options={{ title: 'List' }} />
            <Stack.Screen name="lists/archived" options={{ title: 'Archived lists' }} />
            <Stack.Screen name="recipes/[id]" options={{ title: 'Recipe' }} />
            <Stack.Screen name="recipes/import" options={{ title: 'Add a recipe' }} />
            <Stack.Screen name="recipes/build" options={{ title: "Let's build a recipe" }} />
            <Stack.Screen name="recipes/photos" options={{ title: 'From a photo' }} />
            <Stack.Screen name="recipes/cookbook" options={{ title: 'Make a cookbook' }} />
            <Stack.Screen name="recipes/edit" options={{ title: 'Check the recipe' }} />
            <Stack.Screen name="cook/[id]" options={{ title: 'Cook mode', headerShown: false }} />
            <Stack.Screen name="chats/[id]" options={{ title: 'Chat' }} />
            <Stack.Screen name="chats/new" options={{ title: 'New chat' }} />
            <Stack.Screen name="chats/archived" options={{ title: 'Archived chats' }} />
            <Stack.Screen name="shop/index" options={{ title: "I'm going shopping" }} />
            <Stack.Screen name="shop/[id]" options={{ title: 'Shopping' }} />
            <Stack.Screen name="checkin" options={{ title: "This week's check-in" }} />
            <Stack.Screen name="plan/health-log" options={{ title: 'Tracked meals' }} />
            <Stack.Screen name="avatar" options={{ title: 'Your avatar' }} />
            <Stack.Screen name="dietary" options={{ title: 'Your dietary needs' }} />
            <Stack.Screen name="visitors/index" options={{ title: 'Usage analytics' }} />
            <Stack.Screen name="visitors/person" options={{ title: 'Activity' }} />
            <Stack.Screen name="visitors/ip" options={{ title: 'Activity from an address' }} />
            <Stack.Screen name="events/edit" options={{ title: 'Family calendar' }} />
            <Stack.Screen name="chores/edit" options={{ title: 'Chore' }} />
            <Stack.Screen name="chores/letter" options={{ title: 'From a letter' }} />
            <Stack.Screen name="chores/letter-check" options={{ title: 'Check what it found' }} />
            <Stack.Screen name="chores/day" options={{ title: 'Chore' }} />
            <Stack.Screen name="s/[token]" options={{ title: 'Shared' }} />
            <Stack.Screen name="invite/[id]" options={{ title: 'Join household' }} />
            <Stack.Screen name="welcome" options={{ title: 'Welcome to Homefarer', headerBackVisible: false }} />
            <Stack.Screen name="sign-in" options={{ title: 'Sign in', headerShown: false }} />
            <Stack.Screen name="connect" options={{ title: 'Your Homefarer server' }} />
            <Stack.Screen name="reset-password" options={{ title: 'New password' }} />
          </Stack>
        </DockLayout>
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}

function Live() {
  const { signedIn } = useSignedIn();
  useLiveUpdates(signedIn);
  // Whether this person turned detailed analytics off, once they're signed in.
  const me = useQuery({ queryKey: keys.me, queryFn: api.me, enabled: signedIn });
  useTelemetry(Boolean(signedIn && me.data?.analyticsOptOut));
  useSendPastMeals(signedIn);
  return null;
}
