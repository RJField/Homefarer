import { Tabs } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

function icon(name: SymbolViewProps['name']) {
  return ({ color }: { color: ColorValue }) => <SymbolView name={name} tintColor={color} size={24} />;
}

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: theme.tint,
        tabBarInactiveTintColor: theme.textSecondary,
        headerShadowVisible: false,
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', headerShown: false, tabBarIcon: icon({ ios: 'sun.max', android: 'today', web: 'today' }) }}
      />
      <Tabs.Screen
        name="lists"
        options={{ title: 'Shopping lists', tabBarLabel: 'Lists', tabBarIcon: icon({ ios: 'checklist', android: 'checklist', web: 'checklist' }) }}
      />
      <Tabs.Screen
        name="plan"
        options={{ title: 'Week plan', tabBarLabel: 'Plan', tabBarIcon: icon({ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }) }}
      />
      <Tabs.Screen
        name="recipes"
        options={{ title: 'Recipes', tabBarIcon: icon({ ios: 'book', android: 'menu_book', web: 'menu_book' }) }}
      />
      <Tabs.Screen
        name="chats"
        options={{ title: 'Chats', tabBarIcon: icon({ ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' }) }}
      />
      <Tabs.Screen
        name="household"
        options={{ title: 'Household', tabBarIcon: icon({ ios: 'house', android: 'home', web: 'home' }) }}
      />
    </Tabs>
  );
}
