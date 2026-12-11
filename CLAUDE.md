# LupiraMtgMobile — agent notes

- Shared frontend conventions: ~/Nextcloud/Familj/DevOps/Guides/frontend-estate.md (repo-specific deviations below).
- **Online-only.** No sync engine, no SQLite: a plain `QueryClient` (`sync/queryClient.ts`, `onlineQuery`
  semantics as its defaults), cache not persisted. Orval generates the react-query client, not the fetch flavour
  the offline-first siblings use for their engine. Screens use the generated hooks and keys directly; cache
  invalidation lives only in `orval.config.ts` (`resourceInvalidation()` per resource plus cross-resource rules), never hand-written. Non-React writes
  (`state/selection.ts`) run the generated `get<Op>MutationOptions` through `runMutation`, so they invalidate
  the same way.
- **Layering**: `mobile()` preset of `@danbro96/lupira-config-eslint` with `domainImportsGenerated` (domain types
  are the generated DTOs) and a `debug/` layer (imports domain; imported by data up).
- **Frame processor** (`ui/scan/useCardDetection.ts`): its `'worklet'` helpers live in `domain/detection/` and are
  self-contained (no helper → helper calls); the capture gate and its decision reason come from `decide()`. Every
  OpenCV object a frame creates goes through `own()` and is released after `frame.dispose()`.
- react-native-fast-opencv 1.0.1: `Point2f.create` truncates to int and `Point2fVector.create(points)` drops its
  argument, so the warp homography comes from `domain/detection/perspectiveTransform.ts`.
- React Compiler runs with `panicThreshold: 'all_errors'` and cannot lower `try…finally` inside a component: keep
  such handlers in module-level functions. Only `npx expo export` catches this, not typecheck or lint.
- `react-native-worklets/plugin` must stay last in `babel.config.js`.
