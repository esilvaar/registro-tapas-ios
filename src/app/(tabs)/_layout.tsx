import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { SCREEN_ORDER, SCREENS, TopBar } from '../../ui/Navigation';
import { notify } from '../../ui/statusMessage';
import { useColors } from '../../ui/theme';

export { ErrorBoundary } from '../../ui/ErrorScreen';

/**
 * The sections as tabs. A tab keeps its screen mounted after the first visit, so a form filled
 * halfway is still there when the operator comes back. Android's back button returns to Inicio.
 */
export default function TabsLayout() {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <TopBar />
      <Tabs
        backBehavior="firstRoute"
        // Each section starts with a clean status line, as in the Android app.
        screenListeners={{ focus: () => notify('') }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: c.primary,
          tabBarInactiveTintColor: c.muted,
          tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
          sceneStyle: { backgroundColor: c.background },
        }}
      >
        {SCREEN_ORDER.map(name => (
          <Tabs.Screen key={name} name={name} options={{
            title: SCREENS[name].short,
            tabBarAccessibilityLabel: SCREENS[name].title,
            tabBarIcon: ({ focused, size }) => <MaterialCommunityIcons name={SCREENS[name].icon} color={focused ? c.primary : c.muted} size={size} />,
          }} />
        ))}
      </Tabs>
    </View>
  );
}
