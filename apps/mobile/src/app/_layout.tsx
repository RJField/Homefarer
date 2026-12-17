import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { queryClient } from '@/lib/queries';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack screenOptions={{ headerShadowVisible: false }}>
          <Stack.Screen name="index" options={{ title: 'Shopping lists' }} />
          <Stack.Screen name="lists/[id]" options={{ title: 'List' }} />
          <Stack.Screen name="household" options={{ title: 'Household' }} />
          <Stack.Screen name="invite/[id]" options={{ title: 'Join household' }} />
          <Stack.Screen name="sign-in" options={{ title: 'Homefarer', headerBackVisible: false }} />
        </Stack>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
