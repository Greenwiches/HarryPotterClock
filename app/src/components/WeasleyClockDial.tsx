import { useMemo, useRef, useState } from 'react';
import clockBezelPng from '../assets/art/clock-bezel.png';
import clockBezelWebp from '../assets/art/clock-bezel.webp';
import {
  buildSlotArcPath,
  computeWeasleyHandAngles,
  shortestAngleTransition,
} from '../geo/dialMath';
import type { ClockMemberView, ClockSlot } from '../types';

interface WeasleyClockDialProps {
  slots: ClockSlot[];
  members: ClockMemberView[];
  selectedMemberId: string | null;
  onSelectMember: (id: string) => void;
  size?: number;
}

function SlotGlyph({ code, color }: { code: string; color: string }) {
  switch (code) {
    case 'home':
      return (
        <g fill="none" stroke={color} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-4.6 1 L0 -4.2 L4.6 1" />
          <path d="M-3.3 0 V4.2 H3.3 V0" />
        </g>
      );
    case 'dorm':
      return (
        <g fill="none" stroke={color} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-4.6 4 V-2.2 M-4.6 1.2 H4.6 V4 M-4.6 -0.2 H-1.5 V1.2 M-1.5 1.2 H3.8 A0.8 0.8 0 0 1 4.6 2 V1.2" />
          <circle cx="-2.8" cy="-1.2" r="0.9" fill={color} stroke="none" />
        </g>
      );
    case 'school':
      return (
        <g fill="none" stroke={color} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-4.5 4.2 V0 L-2.6 -3.5 L-0.8 0 V4.2 M-0.8 4.2 V-1.6 L0 -5 L0.8 -1.6 V4.2 M0.8 4.2 V0 L2.6 -3.5 L4.5 0 V4.2" />
        </g>
      );
    case 'work':
      return (
        <g fill="none" stroke={color} strokeWidth="1.35" strokeLinecap="round">
          <path d="M-4 4 C-2.5 0.5 0 -3.5 4.2 -4.2 C2.5 -0.8 0.8 1.8 -4 4 Z" />
        </g>
      );
    case 'transit':
      return (
        <g fill="none" stroke={color} strokeWidth="1.35" strokeLinecap="round">
          <path d="M-4.5 2.4 Q0 -4.2 4.5 -0.8" />
          <circle cx="0" cy="-3.5" r="1.2" fill={color} stroke="none" />
        </g>
      );
    case 'outing':
      return (
        <g fill="none" stroke={color} strokeWidth="1.25">
          <circle cx="0" cy="0" r="4.1" />
          <path d="M0 -2.8 L1 0 L0 2.8 L-1 0 Z" fill={color} fillOpacity="0.55" />
        </g>
      );
    case 'travel':
      return (
        <g fill="none" stroke={color} strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-4.8 0 Q-1.6 -4.2 0.8 -0.8 Q2.6 -4.2 4.8 0 Q1.6 0.8 0 3 Q-1.6 0.8 -4.8 0 Z" />
        </g>
      );
    case 'offline':
      return (
        <g fill={color} fillOpacity="0.9">
          <path d="M2 -4 A4.2 4.2 0 1 0 3.8 3 A3.3 3.3 0 1 1 2 -4 Z" />
        </g>
      );
    default:
      return <circle cx="0" cy="0" r="2.6" fill={color} opacity="0.88" />;
  }
}

/** 极端设备图片解码失败时的纯矢量古铜羊皮纸兜底表盘（100% 永不裂图） */
function VectorDialFallback({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="172" fill="url(#hpFallbackRim)" stroke="#3a2508" strokeWidth="2.5" />
      <circle cx={cx} cy={cy} r="154" fill="#3a2614" stroke="#c9973e" strokeWidth="1.5" />
      <circle cx={cx} cy={cy} r="133" fill="url(#hpFallbackParchment)" stroke="#8c6222" strokeWidth="1.8" />
      <circle cx={cx} cy={cy} r="127" fill="none" stroke="#b88c42" strokeWidth="0.7" strokeOpacity="0.55" />
      <circle cx={cx} cy={cy} r="74" fill="url(#hpFallbackCore)" stroke="#4a3109" strokeWidth="2" />
      <circle cx={cx} cy={cy} r="64" fill="none" stroke="#efd492" strokeWidth="0.8" strokeDasharray="3 5" strokeOpacity="0.5" />
      <circle cx={cx} cy={cy} r="44" fill="none" stroke="#c9973e" strokeWidth="1" strokeOpacity="0.5" />
      {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const len = deg % 90 === 0 ? 60 : 48;
        return (
          <line
            key={deg}
            x1={cx + Math.cos(rad) * 18}
            y1={cy + Math.sin(rad) * 18}
            x2={cx + Math.cos(rad) * len}
            y2={cy + Math.sin(rad) * len}
            stroke="#c9973e"
            strokeOpacity={deg % 90 === 0 ? 0.65 : 0.35}
            strokeWidth={deg % 90 === 0 ? 1.8 : 1}
          />
        );
      })}
    </g>
  );
}

export function WeasleyClockDial({
  slots,
  members,
  selectedMemberId,
  onSelectMember,
  size = 330,
}: WeasleyClockDialProps) {
  const [bezelError, setBezelError] = useState(false);

  const cx = 180;
  const cy = 180;
  // 基于新 Nano Banana 空表盘实测几何（360 viewBox: 内圈星盘外径≈73，羊皮纸空白环带≈74..132）
  const bandInnerR = 75;
  const bandOuterR = 132;
  const textArcR = 123;
  const glyphR = 104;
  const step = slots.length > 0 ? 360 / slots.length : 51.428;

  const prevAnglesRef = useRef<Map<string, number>>(new Map());

  const hands = useMemo(() => {
    const raw = computeWeasleyHandAngles(slots, members);
    return raw.map((item) => {
      const prev = prevAnglesRef.current.get(item.member.id);
      const smoothAngle =
        prev === undefined ? item.angleDeg : shortestAngleTransition(prev, item.angleDeg);
      prevAnglesRef.current.set(item.member.id, smoothAngle);
      return { ...item, smoothAngle };
    });
  }, [slots, members]);

  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;

  const arcDefs = useMemo(
    () =>
      slots.map((slot, idx) => {
        const startDeg = idx * step - step / 2 + 2.8;
        const endDeg = idx * step + step / 2 - 2.8;
        return {
          slot,
          idx,
          centerDeg: idx * step,
          d: buildSlotArcPath(cx, cy, textArcR, startDeg, endDeg),
        };
      }),
    [slots, step]
  );

  return (
    <div
      className="relative flex items-center justify-center max-w-full aspect-square"
      style={{ width: size, height: size }}
    >
      {/* 极轻静态烛火柔光晕（无动画，零 GPU 空载耗电） */}
      <div
        className="absolute inset-3 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(239, 212, 146, 0.24) 50%, rgba(201, 151, 62, 0.08) 68%, transparent 75%)',
        }}
      />

      {/* 底层：标准 HTML <picture> 承载表盘原画（彻底规避 Android WebView SVG <image> 破图） */}
      {!bezelError && (
        <picture className="absolute inset-0 w-full h-full pointer-events-none select-none">
          <source srcSet={clockBezelWebp} type="image/webp" />
          <img
            src={clockBezelPng}
            alt="韦斯莱古铜魔法表盘"
            draggable={false}
            decoding="async"
            onError={() => setBezelError(true)}
            className="w-full h-full object-contain"
          />
        </picture>
      )}

      {/* 顶层：透明 SVG 动态刻度、铭文、微徽章与黄铜指针（去除 feDropShadow 与无限动画降低耗电） */}
      <svg
        viewBox="0 0 360 360"
        className="relative z-10 w-full h-full select-none"
        aria-label="韦斯莱家庭魔法时钟"
      >
        <defs>
          <linearGradient id="hpNeedleGold" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8a5f1a" />
            <stop offset="42%" stopColor="#fae4a6" />
            <stop offset="68%" stopColor="#c9973e" />
            <stop offset="100%" stopColor="#5e3e0c" />
          </linearGradient>

          <linearGradient id="hpBezelRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f5dfa0" />
            <stop offset="45%" stopColor="#b8842c" />
            <stop offset="100%" stopColor="#5e3e0c" />
          </linearGradient>

          <radialGradient id="hpGlowSpot" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#efd492" stopOpacity="0.6" />
            <stop offset="60%" stopColor="#c9973e" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#efd492" stopOpacity="0" />
          </radialGradient>

          {bezelError && (
            <>
              <radialGradient id="hpFallbackRim" cx="50%" cy="45%" r="52%">
                <stop offset="72%" stopColor="#6b4914" />
                <stop offset="88%" stopColor="#b8842c" />
                <stop offset="100%" stopColor="#3a2508" />
              </radialGradient>
              <radialGradient id="hpFallbackParchment" cx="50%" cy="48%" r="52%">
                <stop offset="40%" stopColor="#f7ebd0" />
                <stop offset="100%" stopColor="#e4cea1" />
              </radialGradient>
              <radialGradient id="hpFallbackCore" cx="50%" cy="45%" r="55%">
                <stop offset="0%" stopColor="#4c3518" />
                <stop offset="100%" stopColor="#23170d" />
              </radialGradient>
            </>
          )}

          {arcDefs.map((item) => (
            <path key={item.slot.id} id={`hp_arc_${item.slot.code}_${item.idx}`} d={item.d} />
          ))}
        </defs>

        {bezelError && <VectorDialFallback cx={cx} cy={cy} />}

        {/* 极细静态星轨虚线环（取代无限旋转动画，静止 0 GPU 开销） */}
        <circle
          cx={cx}
          cy={cy}
          r="75.5"
          fill="none"
          stroke="#9e742e"
          strokeOpacity="0.45"
          strokeWidth="0.8"
          strokeDasharray="2 6"
        />

        {/* 扇区精细金线 + 菱花分界点 + 弧形中文铭文 + 微徽章 */}
        {arcDefs.map(({ slot, idx, centerDeg }) => {
          const dividerRad = ((idx * step - step / 2 - 90) * Math.PI) / 180;
          const cRad = ((centerDeg - 90) * Math.PI) / 180;
          const gx = cx + Math.cos(cRad) * glyphR;
          const gy = cy + Math.sin(cRad) * glyphR;
          const isSlotActive = selectedMember?.slotCode === slot.code;

          return (
            <g key={slot.id}>
              <line
                x1={cx + Math.cos(dividerRad) * bandInnerR}
                y1={cy + Math.sin(dividerRad) * bandInnerR}
                x2={cx + Math.cos(dividerRad) * bandOuterR}
                y2={cy + Math.sin(dividerRad) * bandOuterR}
                stroke="#8c6222"
                strokeOpacity="0.34"
                strokeWidth="0.85"
              />
              <circle
                cx={cx + Math.cos(dividerRad) * (bandOuterR - 2.5)}
                cy={cy + Math.sin(dividerRad) * (bandOuterR - 2.5)}
                r="1.8"
                fill="#c9973e"
                stroke="#4a3109"
                strokeWidth="0.4"
              />
              {isSlotActive && (
                <circle cx={gx} cy={gy} r="24" fill="url(#hpGlowSpot)" />
              )}
              <text
                fill={slot.color}
                fontSize={isSlotActive ? '14.5' : '13'}
                fontWeight="800"
                letterSpacing="1.8"
                style={{
                  paintOrder: 'stroke',
                  stroke: '#fbf1d7',
                  strokeWidth: 2.8,
                  strokeLinejoin: 'round',
                }}
              >
                <textPath
                  href={`#hp_arc_${slot.code}_${idx}`}
                  startOffset="50%"
                  textAnchor="middle"
                >
                  {slot.label}
                </textPath>
              </text>
              <g transform={`translate(${gx.toFixed(1)} ${gy.toFixed(1)})`}>
                <SlotGlyph code={slot.code} color={slot.color} />
              </g>
            </g>
          );
        })}

        {/* 镂空雕花黄铜剪刀指针 + 直立怀表肖像吊坠（双层描边实现无滤镜立体感） */}
        <g>
          {hands.map(({ member, smoothAngle, lengthRatio }) => {
            const selected = member.id === selectedMemberId;
            const tipDist = 42 * lengthRatio + 54;
            const medallionDist = tipDist - 27;
            const gemColor = member.isStaleOffline ? '#77716a' : member.avatarColor;

            return (
              <g
                key={member.id}
                onClick={() => onSelectMember(member.id)}
                className="cursor-pointer"
                style={{
                  transform: `rotate(${smoothAngle}deg)`,
                  transformOrigin: `${cx}px ${cy}px`,
                  transition: 'transform 900ms cubic-bezier(0.34, 1.38, 0.64, 1)',
                  opacity: member.isStaleOffline ? 0.68 : 1,
                }}
              >
                {/* 巴洛克燕尾配重 */}
                <path
                  d={`M ${cx} ${cy + 27} L ${cx - 5.5} ${cy + 14} L ${cx} ${cy + 2} L ${cx + 5.5} ${cy + 14} Z`}
                  fill="url(#hpNeedleGold)"
                  stroke="#2c1c06"
                  strokeWidth="1"
                />
                {/* 双层锻造金属主针杆 */}
                <line
                  x1={cx}
                  y1={cy + 6}
                  x2={cx}
                  y2={cy - tipDist + 14}
                  stroke="#211405"
                  strokeWidth={selected ? 6.2 : 4.8}
                  strokeLinecap="round"
                />
                <line
                  x1={cx}
                  y1={cy + 6}
                  x2={cx}
                  y2={cy - tipDist + 14}
                  stroke={selected ? '#fae4a6' : gemColor}
                  strokeWidth={selected ? 3.2 : 2.3}
                  strokeLinecap="round"
                />
                {/* 镂空菱花饰节 */}
                <path
                  d={`M ${cx} ${cy - 41} L ${cx - 4.8} ${cy - 32} L ${cx} ${cy - 23} L ${cx + 4.8} ${cy - 32} Z`}
                  fill="#2a1d12"
                  stroke="url(#hpNeedleGold)"
                  strokeWidth="1.5"
                />
                <circle cx={cx} cy={cy - 32} r="1.7" fill="#efd492" />

                {/* 镀金剑尖箭簇 */}
                <path
                  d={`M ${cx} ${cy - tipDist - 6} L ${cx - 5.5} ${cy - tipDist + 10} L ${cx} ${cy - tipDist + 5.5} L ${cx + 5.5} ${cy - tipDist + 10} Z`}
                  fill={selected ? '#fae4a6' : gemColor}
                  stroke="#2c1c06"
                  strokeWidth="1"
                />

                {selected && (
                  <circle cx={cx} cy={cy - medallionDist} r="22" fill="url(#hpGlowSpot)" />
                )}

                {/* 镶金双环怀表肖像吊坠（反向旋转保持文字永远直立） */}
                <g
                  transform={`translate(${cx} ${cy - medallionDist}) rotate(${-smoothAngle})`}
                  style={{
                    transition: 'transform 900ms cubic-bezier(0.34, 1.38, 0.64, 1)',
                  }}
                >
                  <circle r={selected ? 15.2 : 12.6} fill="#1b1106" fillOpacity="0.48" />
                  <circle
                    r={selected ? 14.2 : 11.8}
                    fill="url(#hpBezelRing)"
                    stroke="#3a2508"
                    strokeWidth="1"
                  />
                  <circle
                    r={selected ? 11.4 : 9.3}
                    fill={gemColor}
                    stroke="#fff0c8"
                    strokeWidth="0.7"
                    strokeOpacity="0.65"
                  />
                  <text
                    y="0.6"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#fff8e8"
                    fontSize={selected ? '10.8' : '9.2'}
                    fontWeight="800"
                  >
                    {member.name.slice(0, 1)}
                  </text>
                </g>
              </g>
            );
          })}
        </g>

        {/* 中央宝石八芒星双层浮雕黄铜轴承 */}
        <circle cx={cx} cy={cy} r="15.5" fill="#1b1106" fillOpacity="0.52" />
        <circle cx={cx} cy={cy} r="14.5" fill="url(#hpBezelRing)" stroke="#3a2508" strokeWidth="1.4" />
        <circle cx={cx} cy={cy} r="10" fill="#23170d" stroke="#efd492" strokeWidth="0.85" />
        <path
          d={`M ${cx} ${cy - 7.8} L ${cx + 2.1} ${cy - 2.1} L ${cx + 7.8} ${cy} L ${cx + 2.1} ${cy + 2.1} L ${cx} ${cy + 7.8} L ${cx - 2.1} ${cy + 2.1} L ${cx - 7.8} ${cy} L ${cx - 2.1} ${cy - 2.1} Z`}
          fill="#fae4a6"
        />
        <circle cx={cx} cy={cy} r="2.4" fill="#8f2920" stroke="#fae4a6" strokeWidth="0.6" />
      </svg>
    </div>
  );
}
