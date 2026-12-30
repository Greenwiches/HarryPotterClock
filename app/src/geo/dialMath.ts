import type { ClockMemberView, ClockSlot, CoordinateWgs84 } from '../types';

export interface DialHandPlacement {
  member: ClockMemberView;
  angleDeg: number;
  lengthRatio: number;
}

/** 计算扇区圆弧 SVG path（下半圆自动反转绘制方向，确保 <textPath> 中文永远正向不倒立） */
export function isArcInBottomHalf(midAngleDeg: number): boolean {
  const norm = ((midAngleDeg % 360) + 360) % 360;
  return norm > 90 && norm < 270;
}

export function buildSlotArcPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const midDeg = (startDeg + endDeg) / 2;
  const flip = isArcInBottomHalf(midDeg);
  const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;

  const a1 = toRad(flip ? endDeg : startDeg);
  const a2 = toRad(flip ? startDeg : endDeg);
  const x1 = cx + Math.cos(a1) * radius;
  const y1 = cy + Math.sin(a1) * radius;
  const x2 = cx + Math.cos(a2) * radius;
  const y2 = cy + Math.sin(a2) * radius;
  const sweep = flip ? 0 : 1;

  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 0 ${sweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** 同槽位多指针自动呈扇形错开并交替微调长度 */
export function computeWeasleyHandAngles(
  slots: ClockSlot[],
  members: ClockMemberView[]
): DialHandPlacement[] {
  if (slots.length === 0 || members.length === 0) return [];
  const slotIndexMap = new Map(slots.map((s, idx) => [s.code, idx]));
  const fallbackCode = slots[slots.length - 1].code;
  const step = 360 / slots.length;

  const grouped = new Map<string, ClockMemberView[]>();
  for (const m of members) {
    const key = slotIndexMap.has(m.slotCode) ? m.slotCode : fallbackCode;
    const arr = grouped.get(key) ?? [];
    arr.push(m);
    grouped.set(key, arr);
  }

  const out: DialHandPlacement[] = [];
  for (const [slotCode, list] of grouped.entries()) {
    const idx = slotIndexMap.get(slotCode) ?? slots.length - 1;
    const centerDeg = idx * step;
    const spreadDeg = Math.min(24, Math.max(10, step * 0.5));
    list.forEach((member, i) => {
      const offset = list.length === 1 ? 0 : (i / (list.length - 1) - 0.5) * spreadDeg;
      const lengthRatio = 0.68 - (i % 3) * 0.085;
      out.push({
        member,
        angleDeg: (centerDeg + offset + 360) % 360,
        lengthRatio,
      });
    });
  }
  return out;
}

/** 计算指针顺/逆时针最短平滑旋转目标角，防止跨 0° 时倒转一圈 */
export function shortestAngleTransition(prevAngle: number, targetAngle: number): number {
  const delta = (((targetAngle - prevAngle) % 360) + 540) % 360 - 180;
  return prevAngle + delta;
}

export function filterMappableFamilyMembers(members: ClockMemberView[]): ClockMemberView[] {
  return members.filter(
    (m) =>
      m.canSeeMap &&
      typeof m.lonWgs84 === 'number' &&
      Number.isFinite(m.lonWgs84) &&
      typeof m.latWgs84 === 'number' &&
      Number.isFinite(m.latWgs84)
  );
}

/** 从 POI 或 GeoJSON 生成围栏提交载荷 */
export function buildPlacePayload(input: {
  name: string;
  slotCode: string;
  coord: CoordinateWgs84;
  polygonWgs84?: [number, number][][][] | null;
  radiusM?: number;
  scope?: 'self' | 'family';
}) {
  const hasPoly = Boolean(input.polygonWgs84 && input.polygonWgs84.length > 0);
  return {
    name: input.name.trim(),
    slotCode: input.slotCode,
    geometryType: hasPoly ? ('polygon' as const) : ('circle' as const),
    centerLonWgs84: input.coord.lon,
    centerLatWgs84: input.coord.lat,
    radiusM: Math.max(30, Math.min(5000, Math.round(input.radiusM ?? 160))),
    polygonWgs84: hasPoly ? input.polygonWgs84! : undefined,
    scope: input.scope ?? 'self',
  };
}
