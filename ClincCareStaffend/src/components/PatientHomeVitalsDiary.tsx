import React, { useMemo, useState } from 'react';
import { Activity, CheckCircle2, Droplets, HeartPulse, Plus, Thermometer } from 'lucide-react';
import type { HomeVitalDiaryEntry } from '../services/dataService';

interface PatientHomeVitalsDiaryProps {
  entries: HomeVitalDiaryEntry[];
  submitting: boolean;
  onLogEntry: (payload: {
    systolic: number;
    diastolic: number;
    bloodGlucoseMgDl: number;
    temperatureC: number;
    symptoms: string;
  }) => Promise<void>;
}

type DiaryMetricKey = 'bp' | 'glucose' | 'temp';

const METRIC_CONFIG: Record<
  DiaryMetricKey,
  { label: string; shortLabel: string; unit: string; min: number; max: number }
> = {
  bp: {
    label: 'Blood Pressure (Systolic)',
    shortLabel: 'BP (mmHg)',
    unit: 'mmHg',
    min: 80,
    max: 185,
  },
  glucose: {
    label: 'Blood Glucose',
    shortLabel: 'Glucose (mg/dL)',
    unit: 'mg/dL',
    min: 60,
    max: 220,
  },
  temp: {
    label: 'Body Temperature',
    shortLabel: 'Temp (°C)',
    unit: '°C',
    min: 35.5,
    max: 40.0,
  },
};

const QUICK_SYMPTOMS = [
  'Feeling well',
  'Mild headache',
  'Dizziness',
  'Fatigue',
  'Cough / Fever',
  'Swelling',
];

export const PatientHomeVitalsDiary: React.FC<PatientHomeVitalsDiaryProps> = ({
  entries,
  submitting,
  onLogEntry,
}) => {
  const [metric, setMetric] = useState<DiaryMetricKey>('bp');
  const [systolic, setSystolic] = useState('128');
  const [diastolic, setDiastolic] = useState('82');
  const [glucose, setGlucose] = useState('102');
  const [temperature, setTemperature] = useState('36.8');
  const [symptoms, setSymptoms] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const meta = METRIC_CONFIG[metric];

  const chartGeometry = useMemo(() => {
    const width = 440;
    const height = 176;
    const padLeft = 38;
    const padRight = 20;
    const padTop = 18;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    if (entries.length === 0) {
      return { width, height, padLeft, plotH, coords: [], polyline: '', areaPath: '' };
    }

    const extractValue = (item: HomeVitalDiaryEntry) => {
      if (metric === 'bp') return item.systolic;
      if (metric === 'glucose') return item.bloodGlucoseMgDl;
      return item.temperatureC;
    };

    const coords = entries.map((item, idx) => {
      const x =
        entries.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (entries.length - 1)) * plotW;
      const val = extractValue(item);
      const clamped = Math.max(meta.min, Math.min(meta.max, val));
      const ratio = (clamped - meta.min) / (meta.max - meta.min);
      const y = padTop + plotH - ratio * plotH;
      const shortTick =
        item.dateLabel.length > 9 ? item.dateLabel.slice(0, 6) : item.dateLabel;
      return {
        id: item.id,
        x,
        y,
        shortTick,
        dateLabel: item.dateLabel,
        displayVal:
          metric === 'bp'
            ? `${item.systolic}/${item.diastolic}`
            : metric === 'temp'
              ? item.temperatureC.toFixed(1)
              : String(item.bloodGlucoseMgDl),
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

    return { width, height, padLeft, plotH, coords, polyline, areaPath };
  }, [entries, metric, meta]);

  const latestPoint = chartGeometry.coords[chartGeometry.coords.length - 1];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedNotice(null);
    try {
      await onLogEntry({
        systolic: Number(systolic),
        diastolic: Number(diastolic),
        bloodGlucoseMgDl: Number(glucose),
        temperatureC: Number(temperature),
        symptoms,
      });
      setSymptoms('');
      setSavedNotice('Patient-reported home reading saved to your diary.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to log reading.');
    }
  };

  const appendQuickSymptom = (chip: string) => {
    setSymptoms((prev) => {
      if (!prev.trim()) return chip;
      if (prev.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${prev.trim()}; ${chip}`;
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Mobile-First Input Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 clinic-surface rounded-xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Log Home Vitals & Symptoms
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Self-entered readings help your care team monitor trends between clinic visits.
            </p>
          </div>
          <span
            className="status-badge shrink-0"
            style={{ backgroundColor: '#E6FAFD', color: '#007A99' }}
          >
            <span className="status-badge-dot" style={{ backgroundColor: '#00B8D9' }} />
            Patient-Reported
          </span>
        </div>

        {formError && (
          <div
            role="alert"
            className="p-3 rounded-lg border text-xs font-medium"
            style={{
              backgroundColor: '#FFF1F0',
              borderColor: '#FF4D4F',
              color: '#CF1322',
            }}
          >
            {formError}
          </div>
        )}

        {savedNotice && (
          <div
            role="status"
            className="p-3 rounded-lg border text-xs font-semibold flex items-center gap-2"
            style={{
              backgroundColor: '#ECFDF3',
              borderColor: '#16A34A',
              color: '#15803D',
            }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Blood Pressure */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="hv-systolic"
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              <HeartPulse className="w-3.5 h-3.5" style={{ color: '#00B8D9' }} />
              <span>Systolic BP (mmHg)</span>
            </label>
            <input
              id="hv-systolic"
              type="number"
              inputMode="numeric"
              min={70}
              max={250}
              value={systolic}
              onChange={(e) => setSystolic(e.target.value)}
              required
              className="w-full h-11 px-3 rounded-lg border text-sm font-mono clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="hv-diastolic"
              className="text-xs font-semibold block"
              style={{ color: 'var(--text-primary)' }}
            >
              Diastolic BP (mmHg)
            </label>
            <input
              id="hv-diastolic"
              type="number"
              inputMode="numeric"
              min={40}
              max={160}
              value={diastolic}
              onChange={(e) => setDiastolic(e.target.value)}
              required
              className="w-full h-11 px-3 rounded-lg border text-sm font-mono clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        {/* Blood Glucose & Temperature */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="hv-glucose"
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              <Droplets className="w-3.5 h-3.5" style={{ color: '#00B8D9' }} />
              <span>Blood Glucose (mg/dL)</span>
            </label>
            <input
              id="hv-glucose"
              type="number"
              inputMode="numeric"
              min={30}
              max={600}
              value={glucose}
              onChange={(e) => setGlucose(e.target.value)}
              required
              className="w-full h-11 px-3 rounded-lg border text-sm font-mono clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="hv-temp"
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              <Thermometer className="w-3.5 h-3.5" style={{ color: '#00B8D9' }} />
              <span>Temperature (°C)</span>
            </label>
            <input
              id="hv-temp"
              type="number"
              step="0.1"
              inputMode="decimal"
              min={34}
              max={43}
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              required
              className="w-full h-11 px-3 rounded-lg border text-sm font-mono clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        {/* Symptoms */}
        <div className="space-y-2">
          <label
            htmlFor="hv-symptoms"
            className="text-xs font-semibold flex items-center gap-1.5"
            style={{ color: 'var(--text-primary)' }}
          >
            <Activity className="w-3.5 h-3.5" style={{ color: '#00B8D9' }} />
            <span>Symptoms & Notes</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_SYMPTOMS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => appendQuickSymptom(chip)}
                className="px-2.5 py-1 rounded-md border text-xs font-medium transition-colors clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: '#007A99',
                }}
              >
                + {chip}
              </button>
            ))}
          </div>
          <textarea
            id="hv-symptoms"
            rows={2}
            value={symptoms}
            onChange={(e) => setSymptoms(e.target.value)}
            placeholder="Describe any symptoms, medication timing, or how you feel..."
            className="w-full p-3 rounded-lg border text-sm clinic-focus"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 px-4 rounded-lg text-sm font-bold text-white inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 clinic-focus"
          style={{ backgroundColor: '#00B8D9' }}
        >
          <Plus className="w-4 h-4" />
          <span>{submitting ? 'Saving Home Reading...' : 'Save Patient-Reported Reading'}</span>
        </button>
      </form>

      {/* Right: Fresh Aqua (#00B8D9) Trend Chart + Diary Entries */}
      <div
        className="lg:col-span-7 clinic-surface rounded-xl p-5 space-y-4"
        style={{ borderColor: '#00B8D9' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Home Vitals Trend
              </h3>
              <span
                className="status-badge"
                style={{ backgroundColor: '#E6FAFD', color: '#007A99' }}
              >
                <span className="status-badge-dot" style={{ backgroundColor: '#00B8D9' }} />
                Patient-Reported
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              Clearly separated from verified hospital clinical vitals recorded by nurses and doctors.
            </p>
          </div>

          {latestPoint && (
            <div
              className="px-3 py-2 rounded-lg border text-left sm:text-right shrink-0"
              style={{ backgroundColor: '#E6FAFD', borderColor: '#00B8D9' }}
            >
              <div className="text-[11px] font-semibold" style={{ color: '#007A99' }}>
                Latest · {latestPoint.dateLabel}
              </div>
              <div className="text-base font-bold font-mono tabular-nums" style={{ color: '#007A99' }}>
                {latestPoint.displayVal} {meta.unit}
              </div>
            </div>
          )}
        </div>

        {/* Metric Tabs */}
        <div className="flex flex-wrap gap-2">
          {(['bp', 'glucose', 'temp'] as const).map((key) => {
            const active = metric === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                className="px-3 py-2 rounded-lg border text-xs font-bold transition-colors clinic-focus"
                style={{
                  backgroundColor: active ? '#00B8D9' : 'var(--bg-subtle)',
                  borderColor: active ? '#00B8D9' : 'var(--border-default)',
                  color: active ? '#FFFFFF' : '#007A99',
                }}
              >
                {METRIC_CONFIG[key].shortLabel}
              </button>
            );
          })}
        </div>

        {/* SVG Chart */}
        <div
          className="rounded-xl border p-3"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
              No patient-reported readings logged yet. Add your first reading on the form.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
              className="w-full h-44 sm:h-48"
              role="img"
              aria-label={`Patient-Reported ${meta.label} trend chart`}
            >
              {[0, 0.5, 1].map((step) => {
                const y = 18 + chartGeometry.plotH * (1 - step);
                const labelVal =
                  metric === 'temp'
                    ? (meta.min + (meta.max - meta.min) * step).toFixed(1)
                    : Math.round(meta.min + (meta.max - meta.min) * step);
                return (
                  <g key={step}>
                    <line
                      x1={chartGeometry.padLeft}
                      y1={y}
                      x2={chartGeometry.width - 20}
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
                <path d={chartGeometry.areaPath} fill="#00B8D9" fillOpacity="0.16" />
              )}

              {chartGeometry.polyline && (
                <polyline
                  fill="none"
                  stroke="#00B8D9"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chartGeometry.polyline}
                />
              )}

              {chartGeometry.coords.map((pt) => (
                <g key={pt.id}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4.5"
                    fill="#FFFFFF"
                    stroke="#00B8D9"
                    strokeWidth="2.5"
                  />
                  <text
                    x={pt.x}
                    y={chartGeometry.height - 6}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#526484"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {pt.shortTick}
                  </text>
                </g>
              ))}
            </svg>
          )}
        </div>

        {/* Symptom & Vitals Diary Log */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              Recent Patient-Reported Diary ({entries.length})
            </span>
            <span className="text-[11px] font-medium" style={{ color: '#007A99' }}>
              Synced to Doctor OPD Home Vitals Panel
            </span>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {[...entries].reverse().map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold" style={{ color: '#007A99' }}>
                      {item.timestampLabel}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                      style={{ backgroundColor: '#E6FAFD', color: '#007A99' }}
                    >
                      {item.sourceLabel}
                    </span>
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {item.symptoms}
                  </div>
                </div>

                <div
                  className="font-mono tabular-nums font-bold shrink-0"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {item.systolic}/{item.diastolic} mmHg · {item.bloodGlucoseMgDl} mg/dL ·{' '}
                  {item.temperatureC.toFixed(1)}°C
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
