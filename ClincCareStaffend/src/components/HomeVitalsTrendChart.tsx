import React, { useMemo, useState } from 'react';
import type { HomeVitalPoint } from '../services/dataService';

interface HomeVitalsTrendChartProps {
  points: HomeVitalPoint[];
}

type HomeMetricKey = 'bp' | 'pulse' | 'spo2' | 'temp';

const METRIC_META: Record<
  HomeMetricKey,
  { label: string; unit: string; min: number; max: number }
> = {
  bp: { label: 'Blood Pressure (Systolic)', unit: 'mmHg', min: 90, max: 190 },
  pulse: { label: 'Heart Rate', unit: 'bpm', min: 50, max: 130 },
  spo2: { label: 'SpO2', unit: '%', min: 88, max: 100 },
  temp: { label: 'Temperature', unit: '°C', min: 35.5, max: 40.0 },
};

export const HomeVitalsTrendChart: React.FC<HomeVitalsTrendChartProps> = ({ points }) => {
  const [metric, setMetric] = useState<HomeMetricKey>('bp');

  const meta = METRIC_META[metric];

  const chartGeometry = useMemo(() => {
    const width = 420;
    const height = 164;
    const padLeft = 36;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    if (points.length === 0) {
      return { width, height, padLeft, padBottom, plotH, coords: [], polyline: '', areaPath: '' };
    }

    const extractVal = (pt: HomeVitalPoint): number => {
      if (metric === 'bp') return pt.systolic;
      if (metric === 'pulse') return pt.pulseBpm;
      if (metric === 'spo2') return pt.spo2Percent;
      return pt.temperatureC;
    };

    const coords = points.map((pt, index) => {
      const x =
        points.length === 1
          ? padLeft + plotW / 2
          : padLeft + (index / (points.length - 1)) * plotW;
      const val = extractVal(pt);
      const clamped = Math.max(meta.min, Math.min(meta.max, val));
      const ratio = (clamped - meta.min) / (meta.max - meta.min);
      const y = padTop + plotH - ratio * plotH;
      return {
        x,
        y,
        val,
        displayVal:
          metric === 'bp'
            ? `${pt.systolic}/${pt.diastolic}`
            : metric === 'temp'
              ? pt.temperatureC.toFixed(1)
              : String(val),
        dateLabel: pt.dateLabel,
        sourceNote: pt.sourceNote,
      };
    });

    const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const baselineY = padTop + plotH;
    const areaPath =
      coords.length > 0
        ? `M ${coords[0].x.toFixed(1)},${baselineY} ` +
          coords.map((c) => `L ${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ') +
          ` L ${coords[coords.length - 1].x.toFixed(1)},${baselineY} Z`
        : '';

    return { width, height, padLeft, padBottom, plotH, coords, polyline, areaPath };
  }, [points, metric, meta]);

  const latest = chartGeometry.coords[chartGeometry.coords.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex p-0.5 rounded-lg border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: '#00B8D9',
          }}
        >
          {(
            [
              { id: 'bp', label: 'BP' },
              { id: 'pulse', label: 'Pulse' },
              { id: 'spo2', label: 'SpO2' },
              { id: 'temp', label: 'Temp' },
            ] as const
          ).map((tab) => {
            const active = metric === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMetric(tab.id)}
                className="px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors clinic-focus"
                style={{
                  backgroundColor: active ? '#00B8D9' : 'transparent',
                  color: active ? '#FFFFFF' : '#007A99',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {latest && (
          <div className="text-right">
            <span className="text-[11px] block" style={{ color: 'var(--text-secondary)' }}>
              Latest self-entry ({latest.dateLabel})
            </span>
            <span className="text-sm font-bold font-mono tabular-nums" style={{ color: '#007A99' }}>
              {latest.displayVal} {meta.unit}
            </span>
          </div>
        )}
      </div>

      {/* Fresh Aqua (#00B8D9) SVG Trend Chart */}
      <div
        className="rounded-xl border p-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
      >
        <svg
          viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
          className="w-full h-44"
          role="img"
          aria-label={`Patient-Reported Home Vitals ${meta.label} trend`}
        >
          {/* Horizontal reference gridlines */}
          {[0, 0.5, 1].map((step) => {
            const y = 18 + chartGeometry.plotH * (1 - step);
            const labelVal = Math.round(meta.min + (meta.max - meta.min) * step);
            return (
              <g key={step}>
                <line
                  x1={chartGeometry.padLeft}
                  y1={y}
                  x2={chartGeometry.width - 18}
                  y2={y}
                  stroke="#D6E4FF"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={chartGeometry.padLeft - 6}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#526484"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {chartGeometry.areaPath && (
            <path d={chartGeometry.areaPath} fill="#00B8D9" fillOpacity="0.14" />
          )}

          {chartGeometry.polyline && (
            <polyline
              fill="none"
              stroke="#00B8D9"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={chartGeometry.polyline}
            />
          )}

          {chartGeometry.coords.map((pt) => (
            <g key={pt.dateLabel}>
              <circle cx={pt.x} cy={pt.y} r="4.5" fill="#FFFFFF" stroke="#00B8D9" strokeWidth="2.5" />
              <text
                x={pt.x}
                y={chartGeometry.height - 6}
                textAnchor="middle"
                fontSize="10"
                fill="#526484"
                fontFamily="IBM Plex Mono, monospace"
              >
                {pt.dateLabel}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Chronological Self-Reported Readings Table */}
      <div className="space-y-1.5 max-h-44 overflow-y-auto">
        {[...points].reverse().map((pt) => (
          <div
            key={pt.dateLabel}
            className="px-3 py-2 rounded-lg border flex items-center justify-between gap-3 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div className="min-w-0">
              <span className="font-mono font-semibold" style={{ color: '#007A99' }}>
                {pt.dateLabel}
              </span>
              <span className="mx-1.5" style={{ color: 'var(--text-secondary)' }}>
                ·
              </span>
              <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                {pt.sourceNote}
              </span>
            </div>
            <div
              className="font-mono tabular-nums font-semibold shrink-0"
              style={{ color: 'var(--text-primary)' }}
            >
              {pt.systolic}/{pt.diastolic} · {pt.pulseBpm}bpm · {pt.spo2Percent}%
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
