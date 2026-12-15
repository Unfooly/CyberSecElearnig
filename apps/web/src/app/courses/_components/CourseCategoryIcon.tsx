import { Bug, KeyRound, LifeBuoy, Mail, ShieldCheck, Siren, type IconComponent } from '@/components/icons';

// Zamiast miniaturek-obrazków (brak assetów, brak gradientów wg BRAND.md):
// ikona kategorii na jednolitym tle soft. Ton zależy od statusu kursu.
const CATEGORY_ICONS: Record<string, IconComponent> = {
  PHISHING_SOCIAL_ENGINEERING: Mail,
  EMAIL_SECURITY: Mail,
  IT_HYGIENE: KeyRound,
  INCIDENT_RESPONSE: Siren,
  MALWARE: Bug,
  GENERAL_AWARENESS: ShieldCheck,
};

/** Ikona tematu modułu (ta sama mapa co w dużym kafelku) - mała ikona w kompaktowej karcie modułu (D-317). */
export function categoryIcon(category: string): IconComponent {
  return CATEGORY_ICONS[category] ?? LifeBuoy;
}

export type CourseIconTone = 'acc' | 'ok' | 'warn';

const TONES: Record<CourseIconTone, string> = {
  // D-343: domyślny ton neutralny (szary kafel), nie miękki fiolet; nazwa `acc` zostaje dla wołających.
  acc: 'bg-hover text-ink',
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
};

export default function CourseCategoryIcon({ category, tone = 'acc' }: { category: string; tone?: CourseIconTone }) {
  const Icon = categoryIcon(category);
  return (
    <div className={`flex h-24 items-center justify-center rounded-card ${TONES[tone]}`} aria-hidden="true">
      <Icon size={28} strokeWidth={2} />
    </div>
  );
}
