// Przypis autorstwa ikon wymagany przez darmową licencję Flaticon (D-327): „Uicons by Flaticon” z linkiem. Usunąć wolno dopiero po wykupieniu
// subskrypcji Premium (wtedy też wpis w docs/decisions.md).
export const ICON_CREDIT_URL = 'https://www.flaticon.com/uicons';

export default function IconCredit({ className }: { className?: string }) {
  return (
    <span className={className}>
      Ikony:{' '}
      <a href={ICON_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
        Uicons by Flaticon
      </a>
    </span>
  );
}
