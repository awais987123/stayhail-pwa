type Tone = 'neutral' | 'progress' | 'success' | 'error' | 'premium';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-soft-section text-secondary-text',
  progress: 'bg-soft-section text-primary',
  success: 'bg-green-50 text-success',
  error: 'bg-red-50 text-error',
  premium: 'bg-amber-50 text-premium-accent',
};

export function StatusBadge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${toneClasses[tone]}`}>{label}</span>;
}
