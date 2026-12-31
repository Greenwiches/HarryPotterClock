import { Capacitor, registerPlugin } from '@capacitor/core';
import type { NativeEngineStatus, PowerProfile, TrackingMode } from '../types';

interface WeasleyClockNativeInterface {
  configureAndStart(opts: {
    serverUrl: string;
    deviceToken: string;
    trackingMode: TrackingMode;
    heartbeatMinutes: number;
    minDisplacementM: number;
    enabled: boolean;
    knownWifiBssids: string[];
    knownWifiSsids?: string[];
  }): Promise<NativeEngineStatus>;
  stopTracking(): Promise<NativeEngineStatus>;
  setTrackingMode(opts: { mode: TrackingMode }): Promise<NativeEngineStatus>;
  setPowerProfile(opts: { profile: PowerProfile }): Promise<NativeEngineStatus>;
  triggerReportNow(opts?: {
    lonWgs84?: number;
    latWgs84?: number;
    accuracyM?: number;
  }): Promise<NativeEngineStatus>;
  getEngineStatus(): Promise<NativeEngineStatus>;
  refreshCurrentWifi(): Promise<NativeEngineStatus>;
  getAppVersion(): Promise<{ versionName: string; versionCode: number; canRequestPackageInstalls: boolean }>;
  downloadAndInstallUpdate(opts: {
    downloadUrl: string;
    fallbackUrl?: string;
    versionName?: string;
  }): Promise<{ ok: boolean; needsInstallPermission: boolean; message: string }>;
  addListener(
    eventName: 'updateProgress',
    listenerFunc: (data: { percent: number; downloaded: number; total: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  requestForegroundLocationPermission(): Promise<NativeEngineStatus>;
  requestBackgroundLocationPermission(): Promise<NativeEngineStatus>;
  requestNotificationPermission(): Promise<NativeEngineStatus>;
  saveAppState(opts: {
    sessionJson?: string;
    mapSettingsJson?: string;
    savedLoginJson?: string;
  }): Promise<{ saved: boolean }>;
  loadAppState(): Promise<{
    sessionJson: string;
    mapSettingsJson: string;
    savedLoginJson: string;
  }>;
  openBatteryOptimizationSettings(): Promise<{ opened: boolean }>;
  openAppSettings(): Promise<{ opened: boolean }>;
}

const NativePlugin = registerPlugin<WeasleyClockNativeInterface>('WeasleyClock');

const WEB_STATUS: NativeEngineStatus = {
  enabled: false,
  trackingMode: 'mode_a',
  activeRuntimeMode: 'web_preview',
  powerProfile: 'balanced',
  effectiveHeartbeatMinutes: 25,
  savedWakeupsCount: 0,
  isPowerSaveMode: false,
  heartbeatMinutes: 25,
  minDisplacementM: 150,
  lastSentAt: 0,
  lastSignalSource: '',
  lastError: '',
  pendingCount: 0,
  knownWifiCount: 0,
  currentWifiConnected: false,
  currentWifiSsid: '',
  currentWifiBssid: '',
  fineLocationGranted: true,
  backgroundLocationGranted: false,
  notificationGranted: true,
  ignoringBatteryOptimizations: false,
};

export async function nativeConfigureAndStart(opts: {
  serverUrl: string;
  deviceToken: string;
  trackingMode: TrackingMode;
  heartbeatMinutes: number;
  minDisplacementM: number;
  enabled: boolean;
  knownWifiBssids: string[];
  knownWifiSsids?: string[];
}): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) {
    return { ...WEB_STATUS, enabled: opts.enabled, trackingMode: opts.trackingMode };
  }
  return NativePlugin.configureAndStart(opts);
}

export async function nativeStopTracking(): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return { ...WEB_STATUS, enabled: false };
  return NativePlugin.stopTracking();
}

export async function nativeSetTrackingMode(mode: TrackingMode): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return { ...WEB_STATUS, trackingMode: mode };
  return NativePlugin.setTrackingMode({ mode });
}

export async function nativeSetPowerProfile(profile: PowerProfile): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) {
    const hb = profile === 'ultra' ? 45 : profile === 'balanced' ? 25 : 18;
    return { ...WEB_STATUS, powerProfile: profile, effectiveHeartbeatMinutes: hb };
  }
  return NativePlugin.setPowerProfile({ profile });
}

export async function nativeTriggerReportNow(loc?: {
  lonWgs84?: number;
  latWgs84?: number;
  accuracyM?: number;
}): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) {
    return { ...WEB_STATUS, message: '浏览器环境已改用当前定位上报' };
  }
  return NativePlugin.triggerReportNow(loc ?? {});
}

export async function nativeGetEngineStatus(): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return WEB_STATUS;
  return NativePlugin.getEngineStatus();
}

export async function nativeRefreshCurrentWifi(): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return WEB_STATUS;
  try {
    return await NativePlugin.refreshCurrentWifi();
  } catch {
    return NativePlugin.getEngineStatus();
  }
}

export async function nativeGetAppVersion(): Promise<{
  versionName: string;
  versionCode: number;
  canRequestPackageInstalls: boolean;
}> {
  if (!Capacitor.isNativePlatform()) {
    return { versionName: '1.7.0', versionCode: 7, canRequestPackageInstalls: true };
  }
  try {
    return await NativePlugin.getAppVersion();
  } catch {
    return { versionName: '1.7.0', versionCode: 7, canRequestPackageInstalls: false };
  }
}

export async function nativeDownloadAndInstallUpdate(opts: {
  downloadUrl: string;
  fallbackUrl?: string;
  versionName?: string;
  onProgress?: (percent: number) => void;
}): Promise<{ ok: boolean; needsInstallPermission: boolean; message: string }> {
  if (!Capacitor.isNativePlatform()) {
    return { ok: false, needsInstallPermission: false, message: '浏览器预览模式请直接下载 Release APK' };
  }
  let sub: { remove: () => Promise<void> } | null = null;
  try {
    if (opts.onProgress) {
      sub = await NativePlugin.addListener('updateProgress', (ev) => {
        opts.onProgress?.(ev.percent);
      });
    }
    return await NativePlugin.downloadAndInstallUpdate({
      downloadUrl: opts.downloadUrl,
      fallbackUrl: opts.fallbackUrl,
      versionName: opts.versionName,
    });
  } finally {
    if (sub) {
      await sub.remove().catch(() => undefined);
    }
  }
}

export async function nativeRequestFgLocation(): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return WEB_STATUS;
  return NativePlugin.requestForegroundLocationPermission();
}

export async function nativeRequestBgLocation(): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return WEB_STATUS;
  return NativePlugin.requestBackgroundLocationPermission();
}

export async function nativeSaveAppState(opts: {
  sessionJson?: string;
  mapSettingsJson?: string;
  savedLoginJson?: string;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativePlugin.saveAppState(opts);
  } catch {
    // 忽略旧版原生宿主
  }
}

export async function nativeLoadAppState(): Promise<{
  sessionJson: string;
  mapSettingsJson: string;
  savedLoginJson: string;
} | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    return await NativePlugin.loadAppState();
  } catch {
    return null;
  }
}

export async function nativeRequestNotificationPerm(): Promise<NativeEngineStatus> {
  if (!Capacitor.isNativePlatform()) return WEB_STATUS;
  return NativePlugin.requestNotificationPermission();
}

export async function nativeOpenBatterySettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await NativePlugin.openBatteryOptimizationSettings();
}

export async function nativeOpenAppSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await NativePlugin.openAppSettings();
}
