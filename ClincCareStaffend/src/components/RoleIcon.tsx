import React from 'react';
import {
  Activity,
  BedDouble,
  BellRing,
  Building2,
  CalendarClock,
  ClipboardList,
  FileText,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  Pill,
  QrCode,
  Receipt,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { RoleNavItem } from '../types/rbac';

const ICON_MAP: Record<RoleNavItem['iconName'], React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  UserPlus,
  Users,
  CalendarClock,
  Activity,
  HeartPulse,
  Stethoscope,
  ClipboardList,
  BedDouble,
  FlaskConical,
  Pill,
  Receipt,
  ShieldCheck,
  Building2,
  FileText,
  BellRing,
  QrCode,
  UserCheck,
};

export const RoleIcon: React.FC<{
  name: RoleNavItem['iconName'];
  className?: string;
}> = ({ name, className = 'w-4 h-4' }) => {
  const IconComponent = ICON_MAP[name] ?? LayoutDashboard;
  return <IconComponent className={className} aria-hidden="true" />;
};
