import { Tabs } from 'expo-router';

export default function TabsLayout() {
  return (
    // The menu is drawn by the root layout instead, under every screen, so it stays when a list or recipe is open.
    // No headers here: Home has its greeting, and each room's screens draw the room's name, scene and tabs.
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="lists" options={{ title: 'Shopping lists' }} />
      <Tabs.Screen name="plan" options={{ title: 'Week plan' }} />
      <Tabs.Screen name="recipes" options={{ title: 'Recipes' }} />
      <Tabs.Screen name="chores" options={{ title: 'Chores' }} />
      <Tabs.Screen name="chats" options={{ title: 'Chats' }} />
      <Tabs.Screen name="household" options={{ title: 'Household' }} />
    </Tabs>
  );
}
