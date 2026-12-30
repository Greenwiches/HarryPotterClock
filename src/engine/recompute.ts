import {
  getFamilyById,
  listMembers,
  listMemberStates,
  listPlaces,
  listRecentLogs,
  listSlots,
  listWifiAnchors,
  upsertMemberState,
} from '../db/repository';
import { inferMemberState } from './inference';

/**
 * 围栏、Wi-Fi 锚点、槽位或规则变更后，立即基于成员最近一次有效位置/Wi-Fi 快照重算状态，
 * 让用户在手机端或管理台刚画好宿舍 AOI / 绑好 Wi-Fi 就立刻看到表盘自动切换！
 */
export async function recomputeFamilyStates(
  db: D1Database,
  familyId: string,
  targetMemberIds?: string[]
): Promise<number> {
  const family = await getFamilyById(db, familyId);
  if (!family) return 0;

  const [slots, places, wifiAnchors, members, states] = await Promise.all([
    listSlots(db, familyId),
    listPlaces(db, familyId),
    listWifiAnchors(db, familyId),
    listMembers(db, familyId),
    listMemberStates(db, familyId),
  ]);

  const filterSet = targetMemberIds && targetMemberIds.length > 0 ? new Set(targetMemberIds) : null;
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const nowMs = Date.now();
  let updatedCount = 0;

  for (const prev of states) {
    if (filterSet && !filterSet.has(prev.memberId)) continue;
    const member = memberMap.get(prev.memberId);
    if (!member) continue;
    // 无坐标且无 Wi-Fi 的占位快照跳过
    if (
      (prev.lonWgs84 == null || prev.latWgs84 == null) &&
      !prev.wifiBssid &&
      !prev.wifiSsid
    ) {
      continue;
    }

    const recentLogs = await listRecentLogs(db, member.id, 10);
    const result = inferMemberState(
      {
        lonWgs84: prev.lonWgs84 ?? undefined,
        latWgs84: prev.latWgs84 ?? undefined,
        accuracyM: prev.accuracyM ?? undefined,
        speedMps: prev.speedMps ?? undefined,
        wifiBssid: prev.wifiBssid ?? undefined,
        wifiSsid: prev.wifiSsid ?? undefined,
        signalSource: prev.signalSource ?? 'recompute',
        reportedAt: prev.reportedAt,
      },
      {
        family,
        member,
        slots,
        places,
        wifiAnchors,
        prevState: null, // 重算时避免受旧的 hysteresis_hold_place 防抖锁定影响
        recentLogs,
        existingObservedWifi: null,
        nowMs,
      }
    );

    const changed =
      result.slotCode !== prev.slotCode ||
      result.placeId !== prev.placeId ||
      result.placeName !== prev.placeName ||
      result.statusNote !== prev.statusNote ||
      result.safeStatusNote !== prev.safeStatusNote ||
      result.reason !== prev.reason;

    if (changed) {
      await upsertMemberState(db, {
        memberId: member.id,
        familyId,
        slotCode: result.slotCode,
        lastKnownSlotCode: result.lastKnownSlotCode,
        placeId: result.placeId,
        placeName: result.placeName,
        statusNote: result.statusNote,
        safeStatusNote: result.safeStatusNote,
        lonWgs84: result.lonWgs84 ?? prev.lonWgs84,
        latWgs84: result.latWgs84 ?? prev.latWgs84,
        accuracyM: result.accuracyM ?? prev.accuracyM,
        speedMps: result.speedMps ?? prev.speedMps,
        wifiBssid: result.wifiBssid ?? prev.wifiBssid,
        wifiSsid: result.wifiSsid ?? prev.wifiSsid,
        signalSource: prev.signalSource,
        confidence: result.confidence,
        reason: result.reason,
        batteryLevel: prev.batteryLevel,
        isCharging: prev.isCharging,
        reportedAt: prev.reportedAt,
      });
      updatedCount++;
    }
  }

  return updatedCount;
}
