import React, { memo, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Badge, Chip, Searchbar, Text } from 'react-native-paper';
import { Image } from 'expo-image';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { listCards } from '../../data/api/generated/cards/cards';
import type { CardDto } from '../../data/api/generated/models';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CompositeNavigationProp, useNavigation } from '@react-navigation/native';
import { MtgTabParamList, RootStackParamList } from '../navigation/types';
import { useSearchPrefs } from '../../state/search-prefs-store';
import { ActionMenu } from '@danbro96/lupira-expo-paper/components/ActionMenu';
import { Button } from '@danbro96/lupira-expo-paper/components/Button';
import { IconButton } from '@danbro96/lupira-expo-paper/components/IconButton';
import { ScreenToolbar } from '@danbro96/lupira-expo-paper/components/ScreenToolbar';
import { Screen } from '@danbro96/lupira-expo-paper/components/Screen';
import { StatusBanner } from '@danbro96/lupira-expo-paper/components/StatusBanner';
import { offlineBannerState } from '@danbro96/lupira-expo-paper/status';
import { cardSurface, radii, spacing, useColors, type Palette } from '../theme';
import { ICONS } from '../icons';
import { CARD_IMAGE_ASPECT } from '../../domain/cardImage';
import { useDebounced } from '../hooks/useDebounced';
import { useOnline } from '@danbro96/lupira-expo-query/online';
import { extraIdentity, ManaCost } from '../symbols';
import { ColorPips } from '../search/ColorPips';
import { SearchFiltersSheet } from '../search/SearchFiltersSheet';
import {
  EMPTY_FILTERS,
  SORT_OPTIONS,
  activeFilters,
  effectiveSort,
  toCardParams,
  type SearchFilters,
  type SortOption,
} from '../../domain/searchFilters';
import { detach } from '@danbro96/lupira-expo-diagnostics/log';
import { messageOf } from '../../domain/errorMessage';

type Nav = CompositeNavigationProp<BottomTabNavigationProp<MtgTabParamList, 'Search'>, NativeStackNavigationProp<RootStackParamList>>;
type Styles = ReturnType<typeof makeStyles>;

const PAGE_SIZE = 50;
/** Scryfall `normal` images are 488×680. */

/**
 * Catalogue search keyed on functionally distinct cards (oracle level), not
 * printings. Lightning Bolt now appears once with a `printingCount` badge
 * instead of 50+ times. Drill into a row → CardDetailScreen for the abstract
 * card, then optionally pick a specific printing.
 */
export function SearchScreen() {
  const navigation = useNavigation<Nav>();
  const c = useColors();
  const online = useOnline();
  const styles = makeStyles(c);
  const prefs = useSearchPrefs();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 300);
  const [filters, setFilters] = useState<SearchFilters>(EMPTY_FILTERS);
  const [sortOption, setSortOption] = useState<SortOption>(SORT_OPTIONS[0]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  useEffect(() => {
    if (!prefs.loaded) detach(prefs.load(), 'search-prefs:load');
  }, [prefs]);

  const params = toCardParams(debounced, filters, sortOption);
  const cards = useInfiniteQuery({
    queryKey: ['cards', 'search', params],
    queryFn: ({ pageParam, signal }) => listCards({ ...params, take: PAGE_SIZE, skip: pageParam }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.results.length, 0);
      return last.results.length && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });

  // Offset paging over a live catalogue can repeat a row across page boundaries; FlashList needs unique keys.
  const seen = new Map<string, CardDto>();
  for (const page of cards.data?.pages ?? []) for (const card of page.results) seen.set(card.oracleId, card);
  const results = [...seen.values()];
  const total = cards.data?.pages[0]?.total;

  const chips = activeFilters(filters);
  const grid = prefs.viewMode === 'grid';
  const hasQuery = !!debounced.trim();
  const currentSort = effectiveSort(sortOption, hasQuery);

  const openCard = (card: CardDto) => {
    if (query.trim()) detach(useSearchPrefs.getState().addRecent(query), 'search-prefs:recent');
    navigation.navigate('CardDetail', { oracleId: card.oracleId });
  };

  const renderItem: ListRenderItem<CardDto> = ({ item }) =>
    grid ? <CardTile card={item} styles={styles} onPress={openCard} /> : <CardRow card={item} styles={styles} onPress={openCard} />;

  const onEndReached = () => {
    if (cards.hasNextPage && !cards.isFetchingNextPage) detach(cards.fetchNextPage(), 'search:next-page');
  };

  const countText = cards.isFetching && !cards.isFetchingNextPage
    ? 'Searching…'
    : total === undefined
      ? ''
      : `${total.toLocaleString()} card${total === 1 ? '' : 's'} · ${currentSort.label}`;

  return (
    <Screen banner={<StatusBanner state={offlineBannerState(online)} />}>
      <ScreenToolbar>
        <Searchbar
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => detach(prefs.addRecent(query), 'search-prefs:recent')}
          placeholder="Search cards"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.search}
          inputStyle={styles.searchInput}
        />
        <View>
          <IconButton name={ICONS.filter} accessibilityLabel="Filters" onPress={() => setFiltersOpen(true)} />
          {chips.length ? <Badge size={16} style={styles.badge}>{chips.length}</Badge> : null}
        </View>
        <IconButton name={ICONS.sort} accessibilityLabel="Sort" onPress={() => setSortOpen(true)} />
        <IconButton
          name={grid ? ICONS.listView : ICONS.gridView}
          accessibilityLabel={grid ? 'Show as list' : 'Show as grid'}
          onPress={() => detach(prefs.setViewMode(grid ? 'list' : 'grid'), 'search-prefs:view-mode')}
        />
      </ScreenToolbar>

      {chips.length ? (
        <ChipRow>
          {chips.map(chip => (
            <Chip key={chip.key} compact onClose={() => setFilters(chip.clear(filters))}>{chip.label}</Chip>
          ))}
        </ChipRow>
      ) : !query && prefs.recent.length ? (
        <ChipRow>
          {prefs.recent.map(recent => (
            <Chip key={recent} compact icon={ICONS.history} onPress={() => setQuery(recent)}
              onClose={() => detach(prefs.removeRecent(recent), 'search-prefs:recent')}>{recent}</Chip>
          ))}
        </ChipRow>
      ) : null}

      <Text variant="bodySmall" style={styles.countText}>{countText}</Text>

      {cards.isError ? (
        <View style={styles.errorBox}>
          <Text variant="bodyMedium" style={styles.errorText}>{messageOf(cards.error)}</Text>
          <Button title="Retry" variant="destructive" onPress={() => detach(cards.refetch(), 'search:retry')} style={styles.retryButton} />
        </View>
      ) : null}

      <FlashList
        key={prefs.viewMode}
        data={results}
        numColumns={grid ? 2 : 1}
        keyExtractor={card => card.oracleId}
        renderItem={renderItem}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={grid ? styles.gridContent : styles.listContent}
        ListFooterComponent={cards.isFetchingNextPage ? <ActivityIndicator style={styles.footer} /> : null}
        ListEmptyComponent={
          cards.isFetching ? null : (
            <View style={styles.empty}>
              <Text variant="bodyMedium" style={styles.emptyText}>
                {query || chips.length ? 'No cards match.' : 'Start typing to search the catalog.'}
              </Text>
            </View>
          )
        }
      />

      {filtersOpen ? (
        <SearchFiltersSheet filters={filters} onChange={setFilters} onDismiss={() => setFiltersOpen(false)} />
      ) : null}

      <ActionMenu
        visible={sortOpen}
        title="Sort by"
        onClose={() => setSortOpen(false)}
        actions={SORT_OPTIONS.filter(o => hasQuery || o.sort !== 'relevance').map(o => ({
          label: o.label,
          selected: o === currentSort,
          onPress: () => setSortOption(o),
        }))}
      />
    </Screen>
  );
}

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={chipRowStyles.row}
      style={chipRowStyles.scroll}
    >
      {children}
    </ScrollView>
  );
}

const CardRow = memo(function CardRow({ card, styles, onPress }: { card: CardDto; styles: Styles; onPress: (card: CardDto) => void }) {
  const thumb = card.thumbnail?.artCrop ?? card.thumbnail?.normal ?? null;
  return (
    <Pressable onPress={() => onPress(card)} style={styles.row}>
      {thumb ? (
        <Image source={thumb} recyclingKey={card.oracleId} style={styles.thumb} contentFit="cover" transition={120} />
      ) : (
        <View style={[styles.thumb, styles.thumbPlaceholder]}>
          <Text variant="titleMedium" style={styles.thumbPlaceholderText}>{card.name.slice(0, 2).toUpperCase()}</Text>
        </View>
      )}
      <View style={styles.rowText}>
        <View style={styles.nameRow}>
          <Text variant="titleMedium" style={styles.cardName} numberOfLines={1}>
            {card.name}
          </Text>
          <ManaCost cost={card.manaCost} />
        </View>
        <Text variant="bodySmall" style={styles.typeLine} numberOfLines={1}>
          {card.typeLine}
        </Text>
        <View style={styles.metaRow}>
          <Text variant="bodySmall" style={styles.cardMeta}>
            {card.printingCount} printing{card.printingCount === 1 ? '' : 's'}
          </Text>
          <ColorPips colors={extraIdentity(card.colorIdentity, card.manaCost)} size={13} />
        </View>
      </View>
    </Pressable>
  );
});

const CardTile = memo(function CardTile({ card, styles, onPress }: { card: CardDto; styles: Styles; onPress: (card: CardDto) => void }) {
  const image = card.thumbnail?.normal ?? null;
  return (
    <Pressable onPress={() => onPress(card)} style={styles.tile} accessibilityLabel={card.name}>
      {image ? (
        <Image source={image} recyclingKey={card.oracleId} style={styles.tileImage} contentFit="cover" transition={120} />
      ) : (
        <View style={[styles.tileImage, styles.tilePlaceholder]}>
          <Text variant="titleSmall" style={styles.tilePlaceholderText}>{card.name}</Text>
        </View>
      )}
    </Pressable>
  );
});

const chipRowStyles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    search: { flex: 1, height: 44 },
    searchInput: { minHeight: 0 },
    badge: { position: 'absolute', top: 0, right: 0 },
    countText: { color: c.textSubtle, paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
    listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
    gridContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
    row: {
      ...cardSurface(c),
      flexDirection: 'row',
      overflow: 'hidden',
      alignItems: 'center',
      padding: spacing.sm,
      gap: spacing.md,
      marginBottom: spacing.md,
    },
    thumb: { width: 64, height: 64, borderRadius: radii.sm, backgroundColor: c.border },
    thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
    thumbPlaceholderText: { color: c.textMuted, fontWeight: '700' },
    rowText: { flex: 1, gap: 2 },
    nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    cardName: { flexShrink: 1 },
    metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    typeLine: { color: c.text },
    cardMeta: { color: c.textSubtle },
    tile: { padding: spacing.xs },
    // Card corners are ~4.7% of the width; radii.md is close at two-column size.
    tileImage: { width: '100%', aspectRatio: CARD_IMAGE_ASPECT, borderRadius: radii.md, backgroundColor: c.surface },
    tilePlaceholder: { alignItems: 'center', justifyContent: 'center', padding: spacing.sm },
    tilePlaceholderText: { color: c.textMuted, textAlign: 'center' },
    footer: { padding: spacing.lg },
    empty: { padding: spacing.xl, alignItems: 'center' },
    emptyText: { color: c.textSubtle, textAlign: 'center' },
    errorBox: {
      padding: spacing.lg,
      gap: spacing.sm,
      backgroundColor: c.dangerBg,
      margin: spacing.lg,
      borderRadius: radii.md,
    },
    errorText: { color: c.danger },
    retryButton: { alignSelf: 'flex-start' },
  });
