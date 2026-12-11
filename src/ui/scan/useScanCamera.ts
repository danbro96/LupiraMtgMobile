import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useCameraDevices, useCameraPermission } from 'react-native-vision-camera';
import { breadcrumb } from '../../debug/breadcrumb';
import { traceScan } from '../../debug/scanTrace';

export function useScanCamera() {
  const isFocused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      breadcrumb('appstate', 'transition', { from: AppState.currentState, to: next });
      setAppState(next);
    });
    return () => sub.remove();
  }, []);
  const { hasPermission, requestPermission } = useCameraPermission();

  // Explicitly pick a single-physical wide-angle with focus metering: the simpler
  // `useCameraDevice('back', { physicalDevices: ['wide-angle'] })` returned a logical
  // multicam on Galaxy S23 that reported supportsFocusMetering:false.
  const allDevices = useCameraDevices();
  const deviceCandidates = allDevices
    .filter((d) => d.position === 'back')
    .map((d) => ({
      device: d,
      isPhysicalWide: d.type === 'wide-angle' && !d.isVirtualDevice,
      hasAF: d.supportsFocusMetering,
    }));
  const device =
    deviceCandidates.find((d) => d.isPhysicalWide && d.hasAF)?.device ??
    deviceCandidates.find((d) => d.hasAF)?.device ??
    deviceCandidates[0]?.device;
  useEffect(() => {
    if (!device) return;
    traceScan('camera', 'device selected', {
      data: {
        id: device.id,
        type: device.type,
        virtual: device.isVirtualDevice,
        focusMetering: device.supportsFocusMetering,
        backCandidates: deviceCandidates.map((d) => `${d.device.id}:${d.device.type}${d.hasAF ? '+AF' : ''}`),
      },
    });
  }, [device, deviceCandidates]);

  const cameraActive = isFocused && appState === 'active';
  useEffect(() => {
    traceScan('camera', cameraActive ? 'camera active' : 'camera inactive', {
      level: 'debug',
      data: { focused: isFocused, appState },
    });
  }, [cameraActive, isFocused, appState]);

  return { device, cameraActive, hasPermission, requestPermission };
}
