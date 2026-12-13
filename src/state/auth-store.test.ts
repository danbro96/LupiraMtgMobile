import { beforeEach, describe, expect, it, vi } from 'vitest';

// The session mechanics are covered in @danbro96/lupira-expo-oidc; these pin what MTG adds on top.
const secure = vi.hoisted(() => new Map<string, string>());
const refusedDeletes = vi.hoisted(() => new Set<string>());
const resetCaptures = vi.hoisted(() => vi.fn());
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (k: string) => secure.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => void secure.set(k, v)),
  deleteItemAsync: vi.fn(async (k: string) => {
    if (refusedDeletes.has(k)) throw new Error('keystore refused delete');
    secure.delete(k);
  }),
}));
vi.mock('react-native', () => ({ AppState: {} }));
vi.mock('expo-auth-session', () => ({}));
vi.mock('@sentry/react-native', () => ({ setUser: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock('../data/auth/oidc', () => ({ oidc: { refreshTokens: vi.fn() } }));
vi.mock('../data/auth/authDebug', () => ({ logAuth: vi.fn() }));
vi.mock('./capture-store', () => ({ useCapture: { getState: () => ({ reset: resetCaptures }) } }));
vi.mock('@danbro96/lupira-expo-diagnostics/log', () => ({ detach: (work: Promise<unknown>) => void work.catch(() => undefined) }));
vi.mock('@danbro96/lupira-expo-diagnostics/sentryUser', () => ({ setSentryUser: vi.fn(async () => undefined) }));

import * as Sentry from '@sentry/react-native';
import { setSentryUser } from '@danbro96/lupira-expo-diagnostics/sentryUser';
import { useAuth } from './auth-store';
import { useSelection } from './selection-store';

const jwt = (claims: Record<string, unknown>) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;

const tokensFor = (email: string, groups: string[] = []) => ({
  accessToken: jwt({ email, name: 'Ann' }),
  idToken: jwt({ email, groups }),
  refreshToken: 'ref-1',
  expiresIn: 3600,
});

beforeEach(async () => {
  vi.clearAllMocks();
  secure.clear();
  refusedDeletes.clear();
  await useAuth.getState().clearSession();
  useSelection.setState({ currentSelectionId: null, lastCollectionId: null });
});

describe('sign-in', () => {
  it('stores the session under the lupira.mtg keys and reads admin from the groups claim', async () => {
    await useAuth.getState().setSession(tokensFor('a@x', ['mtg-admins']));

    expect(useAuth.getState()).toMatchObject({ isAdmin: true, user: { sub: 'a@x', name: 'Ann' }, refreshToken: 'ref-1' });
    expect(secure.get('lupira.mtg.refreshToken')).toBe('ref-1');
    expect(secure.get('lupira.mtg.userSub')).toBe('a@x');
    expect(setSentryUser).toHaveBeenLastCalledWith('a@x');
  });

  it('keeps admin across a token refresh and drops it on sign-out', async () => {
    await useAuth.getState().setSession(tokensFor('a@x', ['platform-admins']));
    await useAuth.getState().setSession({ accessToken: jwt({ email: 'a@x' }), refreshToken: 'ref-2', expiresIn: 3600 });
    expect(useAuth.getState().isAdmin).toBe(true);

    await useAuth.getState().clearSession();
    expect(useAuth.getState()).toMatchObject({ isAdmin: false, token: null, user: null });
    expect(setSentryUser).toHaveBeenLastCalledWith(null);
    expect(resetCaptures).toHaveBeenCalled();
  });

  it('reads admin from the stored tokens on a cold start', async () => {
    await useAuth.getState().setSession(tokensFor('a@x', ['mtg-admins']));

    vi.resetModules();
    const cold = (await import('./auth-store')).useAuth;
    await cold.getState().load();

    expect(cold.getState()).toMatchObject({ loaded: true, isAdmin: true, user: { sub: 'a@x' } });
  });

  it('forgets the previous account’s selection when another account signs in', async () => {
    await useAuth.getState().setSession(tokensFor('a@x'));
    await useAuth.getState().clearSession();
    useSelection.setState({ currentSelectionId: 's-1', lastCollectionId: 'c-1' });

    await useAuth.getState().setSession(tokensFor('a@x'));
    expect(useSelection.getState()).toMatchObject({ currentSelectionId: 's-1', lastCollectionId: 'c-1' });

    await useAuth.getState().clearSession();
    await useAuth.getState().setSession(tokensFor('b@x'));
    expect(useSelection.getState()).toMatchObject({ currentSelectionId: null, lastCollectionId: null });
  });

  it('signs in another account when the keystore refuses to delete the selection', async () => {
    await useAuth.getState().setSession(tokensFor('a@x'));
    await useAuth.getState().clearSession();
    useSelection.setState({ currentSelectionId: 's-1', lastCollectionId: 'c-1' });
    refusedDeletes.add('lupira.mtg.currentSelectionId');

    await useAuth.getState().setSession(tokensFor('b@x'));

    expect(useAuth.getState().user).toMatchObject({ sub: 'b@x' });
    expect(useSelection.getState()).toMatchObject({ currentSelectionId: null, lastCollectionId: null });
    expect(Sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'selection', message: 'persist-error', level: 'warning' }),
    );
  });
});

describe('api url', () => {
  it('persists the override and signs out, since a token is minted for one backend', async () => {
    await useAuth.getState().setSession(tokensFor('a@x'));

    await useAuth.getState().setApiUrl('http://192.168.1.2:8080');

    expect(useAuth.getState()).toMatchObject({ apiUrl: 'http://192.168.1.2:8080', authMode: 'oidc', token: null });
    expect(secure.get('lupira.mtg.apiUrl')).toBe('http://192.168.1.2:8080');
  });
});
