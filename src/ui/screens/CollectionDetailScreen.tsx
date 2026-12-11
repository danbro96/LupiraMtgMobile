import { memo, useLayoutEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { ActivityIndicator, Dialog, Portal, Text } from 'react-native-paper';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  deleteCollection,
  deleteCollectionCard,
  getCollection,
  updateCollection,
} from '../../data/api/generated/collections/collections';
import type {
  CardInstanceDto,
} from '../../data/api/generated/models';
import { RootStackParamList } from '../navigation/types';
import { Button } from '@danbro96/lupira-expo-paper/components/Button';
import { HeaderActions } from '@danbro96/lupira-expo-paper/components/HeaderActions';
import { TextField } from '@danbro96/lupira-expo-paper/components/TextField';
import { useConfirm } from '@danbro96/lupira-expo-paper/components/ConfirmDialog';
import { Screen } from '@danbro96/lupira-expo-paper/components/Screen';
import { StatusBanner } from '@danbro96/lupira-expo-paper/components/StatusBanner';
import { offlineBannerState } from '@danbro96/lupira-expo-paper/status';
import { HIT_SLOP, cardSurface, radii, spacing, useColors, type Palette } from '../theme';
import { ICONS } from '../icons';
import { useOnline } from '@danbro96/lupira-expo-query/online';
import { toastError } from '@danbro96/lupira-expo-feedback/toast';
import { detach } from '@danbro96/lupira-expo-diagnostics/log';
import { messageOf } from '../../domain/errorMessage';

type Nav = NativeStackNavigationProp<RootStackParamList, 'CollectionDetail'>;
type Route = RouteProp<RootStackParamList, 'CollectionDetail'>;

export function CollectionDetailScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<Route>();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [renameOpen, setRenameOpen] = useState(false);
  const c = useColors();
  const online = useOnline();
  const styles = makeStyles(c);

  const detail = useQuery({
    queryKey: ['collection', params.collectionId],
    queryFn: () => getCollection(params.collectionId),
  });

  const removeCard = useMutation({
    mutationFn: (instanceId: string) =>
      deleteCollectionCard(params.collectionId, instanceId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['collection', params.collectionId] });
      await queryClient.invalidateQueries({ queryKey: ['collections'] });
      await queryClient.invalidateQueries({ queryKey: ['my-cards'] });
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteCollection(params.collectionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['collections'] });
      await queryClient.invalidateQueries({ queryKey: ['my-cards'] });
      navigation.goBack();
    },
  });

  useLayoutEffect(() => {
    const confirmDelete = async () => {
      const ok = await confirm({
        title: 'Delete collection?',
        message: 'Cards in this collection will be unreachable. Continue?',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (ok) remove.mutate();
    };
    navigation.setOptions({
      title: detail.data?.name ?? 'Collection',
      headerRight: () => (
        <HeaderActions
          actions={[]}
          overflow={[
            { label: 'Rename', onPress: () => setRenameOpen(true) },
            {
              label: 'Delete',
              destructive: true,
              onPress: () => detach(confirmDelete(), 'collections:delete'),
            },
          ]}
        />
      ),
    });
  }, [navigation, detail.data?.name, remove, confirm]);

  const onRemove = async (card: CardInstanceDto) => {
    const ok = await confirm({
      title: 'Remove card?',
      message: `Drop ${card.printing.name} from this collection?`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (ok) removeCard.mutate(card.instanceId);
  };

  const renderItem: ListRenderItem<CardInstanceDto> = ({ item }) => (
    <CardRow card={item} styles={styles} palette={c} onRemove={card => detach(onRemove(card), 'collections:remove-card')} />
  );

  return (
    <Screen banner={<StatusBanner state={offlineBannerState(online)} />}>
      {/* Collections are unbounded (one GET returns every card), so rows are recycled. */}
      <FlashList
        data={detail.data?.cards ?? []}
        keyExtractor={card => card.instanceId}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          detail.isLoading ? (
            <ActivityIndicator style={styles.center} />
          ) : (
            <Text variant="bodyMedium" style={styles.emptyText}>No cards in this collection yet.</Text>
          )
        }
        contentContainerStyle={styles.list}
        refreshing={detail.isFetching && !detail.isLoading}
        onRefresh={() => detach(detail.refetch(), 'collections:refetch')}
      />

      <RenameDialog
        open={renameOpen}
        currentName={detail.data?.name ?? ''}
        onClose={() => setRenameOpen(false)}
        onSubmit={async name => {
          await updateCollection(params.collectionId, { name });
          await queryClient.invalidateQueries({ queryKey: ['collection', params.collectionId] });
          await queryClient.invalidateQueries({ queryKey: ['collections'] });
          setRenameOpen(false);
        }}
      />
    </Screen>
  );
}

const Separator = () => <View style={{ height: spacing.sm }} />;

const CardRow = memo(function CardRow({
  card,
  styles,
  palette,
  onRemove,
}: {
  card: CardInstanceDto;
  styles: ReturnType<typeof makeStyles>;
  palette: Palette;
  onRemove: (card: CardInstanceDto) => void;
}) {
  const thumb = card.printing.images?.artCrop ?? card.printing.images?.normal ?? null;
  return (
    <View style={styles.row}>
      {thumb ? (
        <Image source={thumb} recyclingKey={card.instanceId} style={styles.thumb} contentFit="cover" transition={120} />
      ) : (
        <View style={styles.thumb} />
      )}
      <View style={styles.rowText}>
        <Text variant="titleSmall" style={styles.rowName}>{card.printing.name}</Text>
        <Text variant="bodySmall" style={styles.rowMeta}>
          {card.printing.setCode.toUpperCase()} · #{card.printing.collectorNumber} · {card.condition}
          {card.isFoil ? ' · Foil' : ''}
        </Text>
      </View>
      <Pressable onPress={() => onRemove(card)} style={styles.removeButton} hitSlop={HIT_SLOP}>
        <MaterialIcons name={ICONS.cancel} size={22} color={palette.danger} />
      </Pressable>
    </View>
  );
});

function RenameDialog({
  open,
  currentName,
  onClose,
  onSubmit,
}: {
  open: boolean;
  currentName: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(currentName);
  const [busy, setBusy] = useState(false);
  const [syncedFor, setSyncedFor] = useState({ open, currentName });
  if (open !== syncedFor.open || currentName !== syncedFor.currentName) {
    setSyncedFor({ open, currentName });
    if (open) setDraft(currentName);
  }

  const submit = async () => {
    const name = draft.trim();
    if (!name || name === currentName) return;
    await submitRename(name, onSubmit, setBusy);
  };

  return (
    <Portal>
      <Dialog visible={open} onDismiss={onClose}>
        <Dialog.Title>Rename collection</Dialog.Title>
        <Dialog.Content>
          <TextField
            value={draft}
            onChangeText={setDraft}
            maxLength={64}
            placeholder="Collection name"
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Button variant="text" title="Cancel" onPress={onClose} />
          <Button
            variant="text"
            title="Save"
            onPress={() => detach(submit(), 'collections:rename')}
            loading={busy}
            disabled={!draft.trim() || draft.trim() === currentName}
          />
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

async function submitRename(
  name: string,
  onSubmit: (name: string) => Promise<void>,
  setBusy: (busy: boolean) => void,
) {
  setBusy(true);
  try {
    await onSubmit(name);
  } catch (e: unknown) {
    toastError(`Rename failed: ${messageOf(e)}`);
  } finally {
    setBusy(false);
  }
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    list: { padding: spacing.lg },
    row: {
      ...cardSurface(c),
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.sm,
      gap: spacing.md,
    },
    thumb: { width: 56, height: 56, borderRadius: radii.sm, backgroundColor: c.border },
    rowText: { flex: 1, gap: 2 },
    rowName: { color: c.text },
    rowMeta: { color: c.textMuted },
    removeButton: {
      width: 32,
      height: 32,
      borderRadius: radii.round,
      backgroundColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: { color: c.textSubtle, textAlign: 'center', padding: spacing.xl },
    center: { padding: spacing.xl, alignItems: 'center' },
  });
