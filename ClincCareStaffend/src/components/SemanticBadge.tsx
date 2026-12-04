import React from 'react';
import type { SemanticBadgeTone } from '../types/rbac';

interface SemanticBadgeProps {
  label: string;
  tone: SemanticBadgeTone;
  className?: string;
}

const TONE_CLASS: Record<SemanticBadgeTone, string> = {
  success: 'status-badge--success',
  warning: 'status-badge--warning',
  danger: 'status-badge--danger',
  info: 'status-badge--info',
};

export const SemanticBadge: React.FC<SemanticBadgeProps> = ({
  label,
  tone,
  className = '',
}) => {
  return (
    <span className={`status-badge ${TONE_CLASS[tone]} ${className}`.trim()}>
      <span className="status-badge-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
