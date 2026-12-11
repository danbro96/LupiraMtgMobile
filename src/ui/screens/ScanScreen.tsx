import React, { useEffect, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ImpactFeedbackStyle } from 'expo-haptics';
import { Camera } from 'react-native-vision-camera';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CompositeNavigationProp, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CardCandidateDto } from '../../data/api/generated/models';
import { MtgTabParamList, RootStackParamList } from '../navigation/types';
import { useCurrentSelection } from '../../state/selection';
import { useCapture } from '../../state/capture-store';
import { useScanSettings } from '../../state/scan-settings-store';
import type { CaptureDiagnostics, FrameSize, Quad } from '../../domain/detection/types';
import { needsReview, newCaptureId, type CaptureId, type CaptureRecord } from '../../domain/captureQueue';
import { useCardDetection } from '../scan/useCardDetection';
import { useScanCamera } from '../scan/useScanCamera';
import { traceCaptureFired, useDetectionTelemetry } from '../scan/useDetectionTelemetry';
import { DetectionOverlay } from '../scan/DetectionOverlay';
import { DebugMetricsPanel } from '../scan/DebugMetricsPanel';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { GuideFrame } from '../scan/GuideFrame';
import { CaptureGallery } from '../scan/CaptureGallery';
import { CaptureReviewModal } from '../scan/CaptureReviewModal';
import { DecisionStatusPill } from '../scan/DecisionStatusPill';
import { ScanBanner } from '../scan/ScanBanner';
import { traceScan } from '../../debug/scanTrace';
import { ICONS } from '../icons';
import { darkColors, spacing, useColors, type Palette } from '../theme';
import { Button } from '@danbro96/lupira-expo-paper/components/Button';
import { useConfirm } from '@danbro96/lupira-expo-paper/components/ConfirmDialog';
import { toastError } from '@danbro96/lupira-expo-feedback/toast';
import { hapticImpact, hapticSuccess } from '@danbro96/lupira-expo-feedback/haptics';
import { detach } from '@danbro96/lupira-expo-diagnostics/log';
import { messageOf } from '../../domain/errorMessage';

type Nav = CompositeNavigationProp<BottomTabNavigationProp<MtgTabParamList, 'Scan'>, NativeStackNavigationProp<RootStackParamList>>;

export function ScanScreen() {
  const navigation = useNavigation<Nav>();
  const c = useColors();
  const themed = makeStyles(c);
  const confirm = useConfirm();
  const { device, cameraActive, hasPermission, requestPermission } = useScanCamera();

  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const settings = useScanSettings();
  useEffect(() => {
    if (!settings.loaded) detach(settings.load(), 'scan-settings:load');
  }, [settings]);

  const selectionQuery = useCurrentSelection();
  const records = useCapture((s) => s.records);
  const notice = useCapture((s) => s.notice);
  const hideNotice = useCapture((s) => s.hideNotice);
  const [flashKey, setFlashKey] = useState(0);

  const onAutoCapture = (captureUri: string, quad: Quad, frameSize: FrameSize, diag: CaptureDiagnostics) => {
    const id: CaptureId = newCaptureId();
    traceCaptureFired(id, captureUri, quad, frameSize, diag);
    if (!captureUri) return;
    setFlashKey((k) => k + 1);
    hapticImpact(ImpactFeedbackStyle.Light);
    detach(useCapture.getState().captured(id, captureUri), 'scan:capture');
  };

  const detection = useCardDetection({
    enabled: hasPermission && settings.loaded,
    autoCaptureEnabled: settings.autoCaptureEnabled,
    threshold: settings.captureThreshold,
    minStableFrames: settings.minStableFrames,
    weightStability: settings.weightStability,
    weightSharpness: settings.weightSharpness,
    weightCoverage: settings.weightCoverage,
    weightBrightness: settings.weightBrightness,
    onAutoCapture,
  });
  useDetectionTelemetry({
    metrics: detection.metrics,
    stableFrames: detection.stableFrames,
    cameraActive,
    captureThreshold: settings.captureThreshold,
    minStableFrames: settings.minStableFrames,
  });

  const [reviewing, setReviewing] = useState<{ id: CaptureId; queue: boolean } | null>(null);
  const [pickPending, setPickPending] = useState(false);
  const reviewingRecord = reviewing ? records.find((r) => r.id === reviewing.id) ?? null : null;
  const pendingReview = records.filter(needsReview);
  const remainingInQueue = reviewing?.queue ? pendingReview.filter((r) => r.id !== reviewing.id).length : 0;

  const startReviewQueue = () => {
    const first = [...pendingReview].sort((a, b) => a.createdAt - b.createdAt)[0];
    if (first) setReviewing({ id: first.id, queue: true });
  };

  const finishReview = (doneId: CaptureId) => {
    setReviewing((current) => {
      if (!current?.queue) return null;
      const next = useCapture
        .getState()
        .records.filter((r) => r.id !== doneId && needsReview(r))
        .sort((a, b) => a.createdAt - b.createdAt)[0];
      return next ? { id: next.id, queue: true } : null;
    });
  };

  const onPick = (record: CaptureRecord, candidate: CardCandidateDto) =>
    pickCandidate(record, candidate, { confirm, finishReview, setPickPending });

  const onDiscard = async (record: CaptureRecord) => {
    try {
      await useCapture.getState().discard(record.id);
    } catch (err: unknown) {
      toastError(messageOf(err));
      return;
    }
    finishReview(record.id);
  };

  const onSearchManually = (record: CaptureRecord) => {
    if (record.state.kind !== 'recognised') return;
    const { response } = record.state;
    const query = response.debug.zones.name.trim() || response.candidates[0]?.printing.name || '';
    setReviewing(null);
    navigation.navigate('PrintingPicker', { query, captureId: record.id });
  };

  const onRetry = (id: CaptureId) => detach(useCapture.getState().retry(id), 'scan:upload');
  const onDismissTile = (id: CaptureId) => useCapture.getState().dismiss(id);

  const selectionCount = selectionQuery.data?.cards.length ?? 0;
  const goToSelection = () => navigation.navigate('Selection');

  const onCameraLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setContainerSize({ width, height });
  };

  const showDebug = settings.showDebugOverlay;

  if (!hasPermission) {
    return (
      <View style={themed.screen}>
        <View style={themed.permissionWrap}>
          <Text variant="headlineSmall">Camera access required</Text>
          <Text variant="bodyMedium" style={themed.permissionBody}>
            Lupira MTG uses the camera to scan Magic: The Gathering cards. Tap below to grant access.
          </Text>
          <Button title="Grant access" onPress={() => detach(requestPermission(), 'scan:permission')} />
        </View>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={themed.screen}>
        <ActivityIndicator style={styles.center} />
      </View>
    );
  }

  return (
    <View style={styles.container} onLayout={onCameraLayout}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={cameraActive}
        outputs={[detection.frameOutput]}
        enableNativeTapToFocusGesture
        onStarted={() => traceScan('camera', 'session started')}
        onStopped={() => traceScan('camera', 'session stopped', { level: 'debug' })}
        onError={(e) => traceScan('camera', 'session error', { level: 'error', data: { error: e.message } })}
        onInterruptionStarted={(reason) => traceScan('camera', 'interrupted', { level: 'warning', data: { reason } })}
        onInterruptionEnded={() => traceScan('camera', 'interruption ended')}
      />

      {containerSize.width > 0 ? (
        <>
          <GuideFrame containerWidth={containerSize.width} containerHeight={containerSize.height} flashKey={flashKey} />
          <DetectionOverlay
            quad={detection.quad}
            metrics={detection.metrics}
            stableFrames={detection.stableFrames}
            containerWidth={containerSize.width}
            containerHeight={containerSize.height}
            threshold={settings.captureThreshold}
            minStableFrames={settings.minStableFrames}
          />
        </>
      ) : null}

      {showDebug ? (
        <ErrorBoundary label="DebugMetricsPanel">
          <DebugMetricsPanel
            metrics={detection.metrics}
            stableFrames={detection.stableFrames}
            threshold={settings.captureThreshold}
            minStableFrames={settings.minStableFrames}
            weightStability={settings.weightStability}
            weightSharpness={settings.weightSharpness}
            weightCoverage={settings.weightCoverage}
            autoCaptureEnabled={settings.autoCaptureEnabled}
          />
        </ErrorBoundary>
      ) : null}

      {showDebug ? (
        <View style={styles.lensBadge} pointerEvents="none">
          <Text style={styles.lensBadgeText}>
            picked: {device.id} ({device.type}{device.isVirtualDevice ? ',virtual' : ''})
            {'\n'}
            AF: {device.supportsFocusMetering ? 'yes' : 'NO'}
          </Text>
        </View>
      ) : null}

      <ScanBanner banner={notice} onHide={hideNotice} />

      <DecisionStatusPill showDebug={showDebug} />

      <View style={styles.actionBar} pointerEvents="box-none">
        {pendingReview.length > 0 ? (
          <Pressable
            onPress={startReviewQueue}
            style={[styles.actionPill, styles.reviewPill]}
            accessibilityLabel={`Review ${pendingReview.length} uncertain scans`}
          >
            <MaterialIcons name={ICONS.help} size={18} color={darkColors.bg} />
            <Text style={styles.reviewPillText}>{pendingReview.length} to review</Text>
          </Pressable>
        ) : null}
        {selectionCount > 0 ? (
          <Pressable
            onPress={goToSelection}
            style={[styles.actionPill, styles.selectionPill]}
            accessibilityLabel={`Open selection, ${selectionCount} cards`}
          >
            <MaterialIcons name={ICONS.layers} size={18} color={darkColors.onPrimary} />
            <Text style={styles.selectionPillText}>Selection · {selectionCount}</Text>
            <MaterialIcons name={ICONS.chevronRight} size={18} color={darkColors.onPrimary} />
          </Pressable>
        ) : null}
      </View>

      <CaptureGallery records={records} onOpen={(id) => setReviewing({ id, queue: false })} onRetry={onRetry} onDismiss={onDismissTile} />

      <CaptureReviewModal
        record={reviewingRecord}
        remaining={remainingInQueue}
        showScores={showDebug}
        pending={pickPending}
        onPick={(candidate) => reviewingRecord && detach(onPick(reviewingRecord, candidate), 'scan:pick')}
        onSearch={() => reviewingRecord && onSearchManually(reviewingRecord)}
        onDiscard={() => reviewingRecord && detach(onDiscard(reviewingRecord), 'scan:discard')}
        onClose={() => setReviewing(null)}
      />
    </View>
  );
}

async function pickCandidate(
  record: CaptureRecord,
  candidate: CardCandidateDto,
  {
    confirm,
    finishReview,
    setPickPending,
  }: {
    confirm: ReturnType<typeof useConfirm>;
    finishReview: (doneId: CaptureId) => void;
    setPickPending: (pending: boolean) => void;
  },
) {
  const { pick } = useCapture.getState();
  setPickPending(true);
  try {
    let outcome = await pick(record.id, candidate, { allowDuplicate: false });
    if (outcome === 'duplicate') {
      const again = await confirm({
        title: 'Already in selection',
        message: `${candidate.printing.name} is already in your selection. Add another copy?`,
        confirmLabel: 'Add another',
      });
      if (!again) return;
      outcome = await pick(record.id, candidate, { allowDuplicate: true });
    }
    if (outcome === 'gone') return;
    hapticSuccess();
    finishReview(record.id);
  } catch (err: unknown) {
    toastError(messageOf(err));
  } finally {
    setPickPending(false);
  }
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    permissionWrap: { flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg },
    permissionBody: { color: c.textMuted },
  });

// Camera HUD: always dark regardless of scheme.
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lensBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  lensBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: 'monospace',
    lineHeight: 14,
  },
  // Just above CaptureGallery (bottom 16 + tile + caption).
  actionBar: {
    position: 'absolute',
    bottom: 128,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  reviewPill: { backgroundColor: darkColors.warning },
  reviewPillText: { color: darkColors.bg, fontSize: 14, fontWeight: '700' },
  selectionPill: { backgroundColor: darkColors.primary },
  selectionPillText: { color: darkColors.onPrimary, fontSize: 14, fontWeight: '700' },
});
