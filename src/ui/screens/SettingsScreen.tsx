import { useEffect } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { List, Switch } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../../state/auth-store';
import { usePrefs } from '../../state/prefs-store';
import type { RootStackParamList } from '../navigation/types';
import { IdentityHeader } from '@danbro96/lupira-expo-paper/components/IdentityHeader';
import { SignOutButton } from '@danbro96/lupira-expo-paper/components/SignOutButton';
import { VersionLine } from '@danbro96/lupira-expo-diagnostics/VersionLine';
import { detach } from '@danbro96/lupira-expo-diagnostics/log';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Settings'>;

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const user = useAuth(s => s.user);
  const apiUrl = useAuth(s => s.apiUrl);
  const isAdmin = useAuth(s => s.isAdmin);
  const prefs = usePrefs();
  const subParts: string[] = [];
  if (user?.name && user.sub) subParts.push(user.sub);
  if (isAdmin) subParts.push('Admin');

  useEffect(() => {
    if (!prefs.loaded) detach(prefs.load(), 'prefs:load');
  }, [prefs]);

  return (
    <ScrollView>
      <IdentityHeader
        name={user?.name ?? user?.sub ?? 'Not signed in'}
        sub={subParts.length > 0 ? subParts.join(' · ') : undefined}
      />

      <List.Subheader>Account</List.Subheader>
      <SignOutButton
        message="You will need to sign in with Authentik again to get back in."
        onSignOut={() => detach(useAuth.getState().clearSession(), 'auth:sign-out')}
      />

      <List.Subheader>Scanning</List.Subheader>
      <List.Item
        title="Scan tuning"
        description="Auto-capture threshold, score weights, JPEG quality, debug overlay."
        descriptionNumberOfLines={3}
        onPress={() => navigation.navigate('ScanSettings')}
      />

      <List.Subheader>Developer</List.Subheader>
      <List.Item
        title="Enable debug"
        description="Developer tools and the scan debug log"
        right={() => (
          <Switch
            value={prefs.debugEnabled}
            onValueChange={v => detach(usePrefs.getState().setDebugEnabled(v), 'prefs:debug')}
            accessibilityLabel="Enable debug"
          />
        )}
      />
      {prefs.debugEnabled && (
        <>
          <List.Item
            title="Scan debug log"
            description="Pipeline trace (camera → crop → upload → match) and auto-capture decisions."
            descriptionNumberOfLines={3}
            onPress={() => navigation.navigate('ScanDebugLog')}
          />
          <List.Item title="API" description={apiUrl} descriptionStyle={styles.mono} />
        </>
      )}

      <List.Subheader>About</List.Subheader>
      <VersionLine />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  mono: { fontFamily: 'monospace' },
});
