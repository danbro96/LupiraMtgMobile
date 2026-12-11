# LupiraMtgMobile — agent notes

- Shared frontend conventions: ~/Nextcloud/Familj/DevOps/Guides/frontend-estate.md (repo-specific deviations below).
- **Online-only.** No sync engine, no SQLite: a plain `QueryClient` (`sync/queryClient.ts`), cache not persisted.
  Orval generates the react-query client (`client: 'react-query'`), not the fetch flavour the offline-first
  siblings use for their engine.
- **Layering**: `mobile()` preset of `@danbro96/lupira-config-eslint` with `domainImportsGenerated` (domain types
  are the generated DTOs) and a `debug/` layer (imports domain; imported by data up).
- **Frame processor** (`ui/scan/useCardDetection.ts`): every `'worklet'` helper is self-contained (no helper →
  helper calls); every OpenCV object a frame creates goes through `own()` and is released after `frame.dispose()`.
- react-native-fast-opencv 1.0.1: `Point2f.create` truncates to int and `Point2fVector.create(points)` drops its
  argument, so the warp homography comes from `domain/detection/perspectiveTransform.ts`.
- `react-native-worklets/plugin` must stay last in `babel.config.js`.
