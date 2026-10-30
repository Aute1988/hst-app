import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { BottomTabBar } from './BottomTabBar';
import { MarketScreen } from '../screens/MarketScreen';
import { WatchScreen } from '../screens/WatchScreen';
import { OpenScreen } from '../screens/OpenScreen';
import { NewsScreen } from '../screens/NewsScreen';
import { MeScreen } from '../screens/MeScreen';
import { DetailScreen } from '../screens/DetailScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { FeatureScreen } from '../screens/FeatureScreen';
import { TradeScreen } from '../screens/TradeScreen';
import { IpoScreen } from '../screens/IpoScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AccountCenterScreen } from '../screens/AccountCenterScreen';
import { MessagesScreen } from '../screens/MessagesScreen';
import { useAppStore } from '../store/useAppStore';
import type { RootStackParamList, MainTabKey } from './routes';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** 5 个主 Tab 的内容区（自行渲染以控制底部栏） */
function TabsScreen() {
  const [tab, setTab] = useState<MainTabKey>('market');
  const opened = useAppStore((s) => s.account.opened);
  const setStoreTab = useAppStore((s) => s.setTab);

  const handleChange = (key: MainTabKey) => {
    setTab(key);
    setStoreTab(key);
  };

  return (
    <View style={st.root}>
      <View style={st.content}>
        {tab === 'market' && <MarketScreen />}
        {tab === 'watch' && <WatchScreen />}
        {tab === 'open' && <OpenScreen />}
        {tab === 'news' && <NewsScreen />}
        {tab === 'me' && <MeScreen />}
      </View>
      <BottomTabBar active={tab} onChange={handleChange} opened={opened} />
    </View>
  );
}

export function RootNavigator() {
  const { colors, isDark } = useTheme();

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme : DefaultTheme).colors,
      primary: colors.ac,
      background: colors.bg,
      card: colors.card,
      text: colors.t1,
      border: colors.line,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Tabs" component={TabsScreen} />
        <Stack.Screen name="Detail" component={DetailScreen} />
        <Stack.Screen name="Search" component={SearchScreen} />
        <Stack.Screen name="Feature" component={FeatureScreen} />
        <Stack.Screen name="Trade" component={TradeScreen} />
        <Stack.Screen name="Ipo" component={IpoScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="AccountCenter" component={AccountCenterScreen} />
        <Stack.Screen name="Messages" component={MessagesScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
});
