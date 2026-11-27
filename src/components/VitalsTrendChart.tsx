import React, { useMemo, useState } from 'react';
import type { PersonalBaseline, VitalReading } from '../types/pulseora.ts';

interface VitalsTrendChartProps {
  vitals: VitalReading[];
  baseline: PersonalBaseline;
  title?: string;
}

type ChartMetric = 'heartRate' | 'spo2' | 'temperature' | 'sleepHours';

const METRIC_META: Record<ChartMetric, { label: string; unit: string; color: string; minFloor: number; maxCeil: number }> = {
  heartRate: { label: 'Heart Rate', unit: 'bpm', color: '#721B2E', minFloor: 50, maxCeil: 140 },
  spo2: { label: 'SpO₂', unit: '%', color: '#1D6F72', minFloor: 88, maxCeil: 100 },
  temperature: { label: 'Temp', unit: '°C', color: '#B45309', minFloor: 35.5, maxCeil: 40 },
  sleepHours: { label: 'Sleep', unit: 'hrs', color: '#1E5B8C', minFloor: 3, maxCeil: 10 },
};

export const VitalsTrendChart: React.FC<VitalsTrendChartProps> = ({ vitals, baseline, title = 'Health Trend' }) => {
  const [metric, setMetric] = useState<ChartMetric>('heartRate');
  const [range, setRange] = useState<'7d' | '14d'>('14d');

  const points = useMemo(() => {
    const ordered = [...vitals]
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
      .slice(range === '7d' ? -7 : -14);

    return ordered.map((v) => {
      const val =
        metric === 'heartRate'
          ? v.heartRate
          : metric === 'spo2'
            ? v.spo2
            : metric === 'temperature'
              ? v.temperature
              : v.sleepHours ?? 7;
      return {
        id: v.id,
        dateLabel: new Date(v.timestamp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        value: val,
        isSample: v.isSampleData,
      };
    });
  }, [metric, range, vitals]);

  const meta = METRIC_META[metric];
  const baselineMean =
    metric === 'heartRate'
      ? baseline.heartRate.mean
      : metric === 'spo2'
        ? baseline.spo2.mean
        : metric === 'temperature'
          ? baseline.temperature.mean
          : baseline.sleepHours.mean;

  const width = 620;
  const height = 210;
  const padX = 36;
  const padY = 22;

  const values = points.map((p) => p.value);
  const rawMin = values.length ? Math.min(...values, baselineMean || meta.minFloor) : meta.minFloor;
  const rawMax = values.length ? Math.max(...values, baselineMean || meta.maxCeil) : meta.maxCeil;
  const yMin = Math.floor(Math.max(meta.minFloor - 4, rawMin - (metric === 'temperature' ? 0.6 : 4)));
  const yMax = Math.ceil(Math.min(meta.maxCeil + 4, rawMax + (metric === 'temperature' ? 0.6 : 4)));
  const ySpan = Math.max(1, yMax - yMin);

  const coords = points.map((p, idx) => {
    const x =
      points.length <= 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.value - yMin) / ySpan) * (height - padY * 2);
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const baselineY =
    baselineMean > 0
      ? height - padY - ((baselineMean - yMin) / ySpan) * (height - padY * 2)
      : null;

  return (
    <div className="bg-white border border-[#E6DDD0] rounded-xl p-4 sm:p-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-semibold text-[#1F1A1C]">{title}</h3>
          <p className="text-xs text-[#6B5E62]">
            {baselineMean > 0
              ? `14-day personal baseline: ${baselineMean} ${meta.unit}`
              : 'Log more readings to establish personal baseline'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F2ECE1] rounded-lg">
            {(Object.keys(METRIC_META) as ChartMetric[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  metric === m ? 'bg-white text-[#721B2E]' : 'text-[#574B4F] hover:text-[#1F1A1C]'
                }`}
              >
                {METRIC_META[m].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F2ECE1] rounded-lg">
            <button
              type="button"
              onClick={() => setRange('7d')}
              className={`px-2 py-1 text-xs font-medium rounded-md ${
                range === '7d' ? 'bg-white text-[#1F1A1C]' : 'text-[#574B4F]'
              }`}
            >
              7D
            </button>
            <button
              type="button"
              onClick={() => setRange('14d')}
              className={`px-2 py-1 text-xs font-medium rounded-md ${
                range === '14d' ? 'bg-white text-[#1F1A1C]' : 'text-[#574B4F]'
              }`}
            >
              14D
            </button>
          </div>
        </div>
      </div>

      {points.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-sm text-[#6B5E62] bg-[#FAF7F2] rounded-lg">
          No measurements recorded for this period yet.
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-48 sm:h-52 select-none"
            role="img"
            aria-label={`${meta.label} trend chart`}
          >
            {/* Horizontal grid lines */}
            {[0, 0.5, 1].map((t, i) => {
              const y = padY + t * (height - padY * 2);
              const val = (yMax - t * ySpan).toFixed(metric === 'temperature' ? 1 : 0);
              return (
                <g key={i}>
                  <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#EFE7DA" strokeWidth="1" />
                  <text x={4} y={y + 4} fontSize="10" fill="#7A6D71" className="font-mono">
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Personal Baseline Reference Line */}
            {baselineY !== null && baselineY >= padY && baselineY <= height - padY && (
              <g>
                <line
                  x1={padX}
                  y1={baselineY}
                  x2={width - padX}
                  y2={baselineY}
                  stroke="#1D6F72"
                  strokeDasharray="4 4"
                  strokeWidth="1.5"
                />
                <text x={width - padX - 4} y={baselineY - 5} textAnchor="end" fontSize="10" fill="#1D6F72">
                  Baseline {baselineMean}
                </text>
              </g>
            )}

            {/* Trend Line */}
            {coords.length > 1 && (
              <polyline
                fill="none"
                stroke={meta.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polyline}
              />
            )}

            {/* Data Points */}
            {coords.map((pt, i) => (
              <g key={pt.id}>
                <circle cx={pt.x} cy={pt.y} r="4" fill="#FFFFFF" stroke={meta.color} strokeWidth="2.5">
                  <title>{`${pt.dateLabel}: ${pt.value} ${meta.unit}`}</title>
                </circle>
                {(i === 0 || i === coords.length - 1 || i === Math.floor(coords.length / 2)) && (
                  <text
                    x={pt.x}
                    y={height - 4}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#6B5E62"
                  >
                    {pt.dateLabel}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
};
