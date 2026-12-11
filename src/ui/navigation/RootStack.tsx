import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../../state/auth-store';
import { LoginScreen } from '../screens/LoginScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ScanSettingsScreen } from '../screens/ScanSettingsScreen';
import { ScanDebugLogScreen } from '../screens/ScanDebugLogScreen';
import { SelectionScreen } from '../screens/SelectionScreen';
import { PickCollectionScreen } from '../screens/PickCollectionScreen';
import { PrintingPickerScreen } from '../screens/PrintingPickerScreen';
import { CardDetailScreen } from '../screens/CardDetailScreen';
import { PrintingDetailScreen } from '../screens/PrintingDetailScreen';
import { CollectionDetailScreen } from '../screens/CollectionDetailScreen';
import { useStackScreenOptions } from '@danbro96/lupira-expo-paper/hooks/useStackScreenOptions';
import { useColors } from '../theme';
import { MtgTabs } from './MtgTabs';
import { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Auth-gated: Login until signed in, then the tabs with every other screen pushed over them.
export function RootStack() {
  const c = useColors();
  const screenOptions = useStackScreenOptions();
  const loaded = useAuth(s => s.loaded);
  const authed = useAuth(s => !!s.token && !!s.user);

  if (!loaded) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={screenOptions}>
      {authed ? (
        <>
          <Stack.Screen name="Tabs" component={MtgTabs} options={{ headerShown: false, contentStyle: { paddingBottom: 0 } }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
          <Stack.Screen name="ScanSettings" component={ScanSettingsScreen} options={{ title: 'Scan tuning' }} />
          <Stack.Screen name="ScanDebugLog" component={ScanDebugLogScreen} options={{ title: 'Scan debug log' }} />
          <Stack.Screen name="CardDetail" component={CardDetailScreen} options={{ title: 'Card' }} />
          <Stack.Screen name="PrintingDetail" component={PrintingDetailScreen} options={{ title: 'Printing' }} />
          <Stack.Screen name="CollectionDetail" component={CollectionDetailScreen} options={{ title: 'Collection' }} />
          <Stack.Screen name="Selection" component={SelectionScreen} options={{ title: 'Selection' }} />
          <Stack.Screen name="PickCollection" component={PickCollectionScreen} options={{ title: 'Commit to…', presentation: 'modal' }} />
          <Stack.Screen name="PrintingPicker" component={PrintingPickerScreen} options={{ title: 'Find card' }} />
        </>
      ) : (
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
      )}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
