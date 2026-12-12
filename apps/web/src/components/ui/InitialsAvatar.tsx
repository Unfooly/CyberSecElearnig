// Avatar z inicjałami (32 px, BRAND.md) - neutralne tło z ramką (D-314).
export function initialsFrom(firstName: string | null, lastName: string | null, email: string): string {
  const first = firstName?.trim()[0];
  const last = lastName?.trim()[0];
  if (first || last) {
    return `${first ?? ''}${last ?? ''}`.toUpperCase();
  }
  const segments = (email.split('@')[0] ?? '').split(/[._-]+/).filter(Boolean);
  return `${segments[0]?.[0] ?? '?'}${segments[1]?.[0] ?? ''}`.toUpperCase();
}

export default function InitialsAvatar({ initials, size = 32 }: { initials: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      // D-314: neutralny grafit z cienką ramką zamiast fioletu - na liście kilkudziesięciu osób fioletowe kółka konkurowały z przyciskiem głównym.
      className="flex shrink-0 items-center justify-center rounded-full border border-border-strong bg-raised text-xs font-semibold text-ink"
    >
      {initials}
    </span>
  );
}
