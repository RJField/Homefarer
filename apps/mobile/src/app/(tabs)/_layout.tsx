import { Tabs } from 'expo-router';

import { RoomProvider } from '@/hooks/use-theme';

export default function TabsLayout() {
  return (
    // The menu is drawn by the root layout instead, under every screen, so it stays when a list or recipe is open.
    // No headers here: Home has its greeting, and each room's screens draw the room's name, scene and tabs.
    <Tabs
      tabBar={() => null}
      screenOptions={{ headerShown: false }}
      // Each tab knows its room from its own route, so a tab kept open in the background keeps its colours.
      screenLayout={({ route, children }) => <RoomProvider route={route.name}>{children}</RoomProvider>}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="lists" options={{ title: 'Shopping lists' }} />
      <Tabs.Screen name="plan" options={{ title: 'Weekly menu' }} />
      <Tabs.Screen name="meal-settings" options={{ title: 'Meal settings' }} />
      <Tabs.Screen name="recipes" options={{ title: 'Recipes' }} />
      <Tabs.Screen name="staples" options={{ title: 'Staples' }} />
      <Tabs.Screen name="chores" options={{ title: 'Chores' }} />
      <Tabs.Screen name="chats" options={{ title: 'Chats' }} />
      <Tabs.Screen name="events" options={{ title: 'Events' }} />
      <Tabs.Screen name="household" options={{ title: 'Household' }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights' }} />
    </Tabs>
  );
}
