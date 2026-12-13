import * as Sentry from '@sentry/react-native';
import { createAuthStore } from '@danbro96/lupira-expo-oidc/authStore';
import { detach } from '@danbro96/lupira-expo-diagnostics/log';
import { setSentryUser } from '@danbro96/lupira-expo-diagnostics/sentryUser';
import { DEFAULT_MTG_API_URL } from '../config';
import { oidc } from '../data/auth/oidc';
import { logAuth } from '../data/auth/authDebug';
import { isAdminFromTokens } from '../data/auth/isAdminFromTokens';
import { useSelection } from './selection-store';
import { useCapture } from './capture-store';

interface MtgAuth {
  /** From the session's `groups` claim. */
  isAdmin: boolean;
  setApiUrl(apiUrl: string): Promise<void>;
}

export const useAuth = createAuthStore<MtgAuth>({
  keyPrefix: 'lupira.mtg',
  defaultApiUrl: DEFAULT_MTG_API_URL,
  defaultAuthMode: 'oidc',
  oidc,
  log: logAuth,
  onAccountChange: async () => {
    await Promise.all([useSelection.getState().setCurrent(null), useSelection.getState().setLastCollection(null)]);
  },
  beforeSignOut: reason => {
    if (reason === 'expired') logAuth('logout', 'session expired/revoked');
    useCapture.getState().reset();
  },
  onDefinitiveFailure: e => Sentry.captureMessage(`auth: definitive refresh failure — ${e.message}`, 'warning'),
  deriveFromTokens: tokens => ({ isAdmin: tokens ? isAdminFromTokens(tokens) : false }),
  extend: (_set, get) => ({
    isAdmin: false,
    setApiUrl: apiUrl => get().setBackend({ api: apiUrl }, 'oidc'),
  }),
});

useAuth.subscribe((s, prev) => {
  if (s.user?.sub !== prev.user?.sub) detach(setSentryUser(s.user?.sub ?? null), 'sentry:user');
});
