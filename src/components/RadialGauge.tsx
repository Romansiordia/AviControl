import { ReactNode } from 'react';
import { formatNumber } from '../utils/calculations';

interface RadialGaugeProps {
  label: string;
  unit: string;
  actual: number | null;
  standard: number | null;
  min: number;
  max: number;
  decimals?: number;
  subtitle?: string;
  mode?: 'higher-better' | 'closer-better';
  icon?: ReactNode;
  iconBgClass?: string;
}

export function RadialGauge({
  label,
  unit,
  actual,
  standard,
  min,
  max,
  decimals = 1,
  subtitle,
  mode = 'closer-better',
  icon,
  iconBgClass = 'bg-[#EAF3EE] text-[#1F6F4A]',
}: RadialGaugeProps) {
  const clamp = (val: number) => Math.max(0, Math.min(1, (val - min) / (max - min)));

  // Semi-circle path geometry (180° arc from left to right)
  const cx = 110;
  const cy = 104;
  const r = 80;
  const strokeWidth = 14;

  const pointAt = (t: number, radius = r) => {
    const angle = Math.PI - t * Math.PI;
    return {
      x: cx + radius * Math.cos(angle),
      y: cy - radius * Math.sin(angle),
    };
  };

  const arcPath = (startT: number, endT: number, radius = r) => {
    const p1 = pointAt(startT, radius);
    const p2 = pointAt(endT, radius);
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const actualT = actual !== null ? clamp(actual) : null;
  const stdT = standard !== null ? clamp(standard) : null;

  let statusLabel = 'Sin dato';
  let statusColorClass = 'text-[#76847E]';
  let arcColor = '#1F6F4A';

  if (actual !== null && standard !== null && standard > 0) {
    const diff = actual - standard;
    const pctDiff = (diff / standard) * 100;
    if (mode === 'higher-better') {
      if (diff >= -1) {
        statusLabel = diff > 0 ? `Sobre meta (+${formatNumber(diff, decimals)})` : 'En meta';
        statusColorClass = 'text-[#16A34A]';
        arcColor = '#16A34A';
      } else if (diff >= -5) {
        statusLabel = `Por debajo (${formatNumber(diff, decimals)})`;
        statusColorClass = 'text-[#D97706]';
        arcColor = '#D97706';
      } else {
        statusLabel = `Bajo meta (${formatNumber(diff, decimals)})`;
        statusColorClass = 'text-[#DC2626]';
        arcColor = '#DC2626';
      }
    } else {
      if (Math.abs(pctDiff) <= 4) {
        statusLabel = `En rango (${diff >= 0 ? '+' : ''}${formatNumber(diff, decimals)})`;
        statusColorClass = 'text-[#16A34A]';
        arcColor = '#16A34A';
      } else if (Math.abs(pctDiff) <= 10) {
        statusLabel = `Desvío leve (${diff >= 0 ? '+' : ''}${formatNumber(diff, decimals)})`;
        statusColorClass = 'text-[#D97706]';
        arcColor = '#D97706';
      } else {
        statusLabel = `Fuera de rango (${diff >= 0 ? '+' : ''}${formatNumber(diff, decimals)})`;
        statusColorClass = 'text-[#DC2626]';
        arcColor = '#DC2626';
      }
    }
  } else if (actual !== null) {
    statusLabel = 'Registrado';
    statusColorClass = 'text-[#1F6F4A]';
  }

  const stdMarker = stdT !== null ? pointAt(stdT, r) : null;
  const stdOuter = stdT !== null ? pointAt(stdT, r + 13) : null;
  const stdInner = stdT !== null ? pointAt(stdT, r - 11) : null;

  const midValue = Math.round((min + max) / 2);

  return (
    <div className="bg-white border border-[#DFE3DD] rounded-xl p-5 flex flex-col justify-between transition-colors hover:border-[#C9CFC7]">
      <div className="flex items-start justify-between gap-2 mb-1">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && (
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${iconBgClass}`}>
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#14211D] leading-snug">{label}</h3>
            {subtitle && <p className="text-xs text-[#76847E] mt-0.5 truncate">{subtitle}</p>}
          </div>
        </div>
        <span className={`text-xs font-medium tabular-nums whitespace-nowrap shrink-0 ${statusColorClass}`}>
          {statusLabel}
        </span>
      </div>

      <div className="flex flex-col items-center mt-1">
        <svg viewBox="0 0 220 124" className="w-full max-w-[235px] overflow-visible" aria-label={`${label}: ${formatNumber(actual, decimals)} ${unit}`}>
          {/* Track background */}
          <path
            d={arcPath(0, 1)}
            fill="none"
            stroke="#ECEFE9"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />

          {/* Subtle reference guide bands when standard is defined */}
          {actualT !== null && (
            <path
              d={arcPath(0, Math.max(0.015, actualT))}
              fill="none"
              stroke={arcColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 200ms ease, opacity 200ms ease' }}
            />
          )}

          {/* Standard marker tick across arc */}
          {stdMarker && stdOuter && stdInner && (
            <g>
              <line
                x1={stdInner.x}
                y1={stdInner.y}
                x2={stdOuter.x}
                y2={stdOuter.y}
                stroke="#14211D"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
              <circle cx={stdOuter.x} cy={stdOuter.y} r={3} fill="#C46A1C" />
            </g>
          )}

          {/* Min / Mid / Max subtle axis ticks */}
          <text x="18" y="119" className="fill-[#76847E] text-[10px] font-mono tabular-nums" textAnchor="start">
            {min}
          </text>
          <text x="110" y="14" className="fill-[#76847E] text-[10px] font-mono tabular-nums" textAnchor="middle">
            {midValue}
          </text>
          <text x="202" y="119" className="fill-[#76847E] text-[10px] font-mono tabular-nums" textAnchor="end">
            {max}
          </text>

          {/* Center Value */}
          <text
            x="110"
            y="84"
            textAnchor="middle"
            className="fill-[#14211D] font-mono font-semibold text-[28px] tabular-nums"
          >
            {actual !== null ? formatNumber(actual, decimals) : '—'}
          </text>
          <text
            x="110"
            y="102"
            textAnchor="middle"
            className="fill-[#51605A] text-[11px] font-medium"
          >
            {unit}
          </text>
        </svg>

        <div className="w-full pt-3 mt-1 border-t border-[#ECEFE9] flex items-center justify-between text-xs">
          <span className="text-[#51605A]">Estándar esperado</span>
          <span className="font-mono font-medium text-[#14211D] tabular-nums">
            {standard !== null ? `${formatNumber(standard, decimals)} ${unit}` : 'Sin estándar'}
          </span>
        </div>
      </div>
    </div>
  );
}
