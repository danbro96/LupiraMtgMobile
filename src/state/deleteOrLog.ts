import * as SecureStore from 'expo-secure-store';
import { breadcrumb, type BreadcrumbCategory } from '../debug/breadcrumb';
import { messageOf } from '../domain/errorMessage';

export function deleteOrLog(key: string, category: BreadcrumbCategory): Promise<void> {
  return SecureStore.deleteItemAsync(key).catch((e: unknown) => {
    breadcrumb(category, 'persist-error', { key, detail: messageOf(e) }, 'warning');
  });
}
