import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

export const CLINICAL_EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Calm, single-lead clinical ECG waveform using compositor stroke-dashoffset animation.
 * Intended strictly for live clinical queue / wait telemetry indicators (never decorative dots).
 */
export const VitalPulseWaveform: React.FC<{
  className?: string;
  strokeClassName?: string;
}> = ({
  className = 'w-12 h-5 shrink-0',
  strokeClassName = 'stroke-[#0086A3] dark:stroke-[#4DD8F0]',
}) => (
  <svg
    viewBox="0 0 64 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    {/* Subtle clinical baseline trace */}
    <path
      d="M2 13 H14 L18 13 L21 9 L24 13 H29 L32 3 L36 21 L39 11 L42 13 H62"
      className={`${strokeClassName} opacity-20`}
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Moving ECG pulse trace */}
    <motion.path
      d="M2 13 H14 L18 13 L21 9 L24 13 H29 L32 3 L36 21 L39 11 L42 13 H62"
      className={strokeClassName}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray="24 68"
      initial={{ strokeDashoffset: 92 }}
      animate={{ strokeDashoffset: 0 }}
      transition={{
        duration: 2.4,
        repeat: Infinity,
        ease: 'linear',
      }}
    />
  </svg>
);

/**
 * Smooth, zero-latency clinical view/step transition (<= 200ms compositor transform + opacity).
 * initial={false} ensures the first screen renders immediately without blocking LCP.
 */
export const ClinicalStageTransition: React.FC<{
  stageKey: string | number;
  children: React.ReactNode;
  className?: string;
}> = ({ stageKey, children, className }) => (
  <AnimatePresence mode="wait" initial={false}>
    <motion.div
      key={stageKey}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.18, ease: CLINICAL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  </AnimatePresence>
);

/**
 * GPU-compositor scaleX countdown bar for the 5-minute slot hold (300s).
 * Uses transform scaleX rather than width to avoid layout thrashing.
 */
export const SlotHoldScaleBar: React.FC<{
  secondsLeft: number;
  totalSeconds?: number;
}> = ({ secondsLeft, totalSeconds = 300 }) => {
  const ratio = Math.max(0, Math.min(1, secondsLeft / totalSeconds));
  const isUrgent = secondsLeft <= 45;
  return (
    <div
      className="h-1 w-full rounded-full bg-[#00B8D9]/20 overflow-hidden mt-2"
      aria-hidden="true"
    >
      <div
        className={`h-full w-full origin-left transition-transform duration-1000 linear ${
          isUrgent ? 'bg-[#F59E0B]' : 'bg-[#0086A3] dark:bg-[#4DD8F0]'
        }`}
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
};

/**
 * Gentle upward arrival motion for SMS handset message previews.
 */
export const SmsIncomingMotion: React.FC<{
  messageKey: string;
  children: React.ReactNode;
}> = ({ messageKey, children }) => (
  <motion.div
    key={messageKey}
    initial={{ opacity: 0, y: 10, scale: 0.985 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    transition={{ duration: 0.22, ease: CLINICAL_EASE }}
  >
    {children}
  </motion.div>
);

/**
 * Tactile clinical card with subtle compositor lift on hover.
 */
export const TactileClinicalCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <motion.div
    whileHover={{ y: -2 }}
    transition={{ duration: 0.16, ease: CLINICAL_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);
