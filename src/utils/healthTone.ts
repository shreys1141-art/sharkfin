export type HealthLevel = 'safe' | 'good' | 'neutral' | 'caution' | 'critical';

export interface HealthToneClasses {
  card: string;
  cell: string;
  label: string;
  value: string;
  subtext: string;
  bar: string;
  statusText: string;
}

const HEALTH_TONES: Record<HealthLevel, HealthToneClasses> = {
  safe: {
    card: 'bg-[#ECFDF5] border-[#A7E3C6]',
    cell: 'bg-[#ECFDF5]',
    label: 'text-[#065F46]',
    value: 'text-[#064E3B]',
    subtext: 'text-[#047857]',
    bar: 'bg-[#0F5132]',
    statusText: 'Healthy',
  },
  good: {
    card: 'bg-[#F4FBF7] border-[#CBEAD9]',
    cell: 'bg-[#F4FBF7]',
    label: 'text-[#166534]',
    value: 'text-[#14532D]',
    subtext: 'text-[#166534]',
    bar: 'bg-[#15803D]',
    statusText: 'On track',
  },
  neutral: {
    card: 'bg-white border-[#E6E8EE]',
    cell: 'bg-white',
    label: 'text-[#64748B]',
    value: 'text-[#0F172A]',
    subtext: 'text-[#64748B]',
    bar: 'bg-[#475569]',
    statusText: 'Baseline',
  },
  caution: {
    card: 'bg-[#FFF5F5] border-[#F4CECE]',
    cell: 'bg-[#FFF5F5]',
    label: 'text-[#9F1239]',
    value: 'text-[#881337]',
    subtext: 'text-[#9F1239]',
    bar: 'bg-[#DC2626]',
    statusText: 'Watch',
  },
  critical: {
    card: 'bg-[#FDECEC] border-[#EEAFAF]',
    cell: 'bg-[#FDECEC]',
    label: 'text-[#991B1B]',
    value: 'text-[#7F1D1D]',
    subtext: 'text-[#991B1B]',
    bar: 'bg-[#B91C1C]',
    statusText: 'Urgent',
  },
};

export function getHealthTone(level: HealthLevel): HealthToneClasses {
  return HEALTH_TONES[level];
}
