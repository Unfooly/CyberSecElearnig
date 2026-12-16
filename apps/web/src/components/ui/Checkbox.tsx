import type { InputHTMLAttributes } from 'react';
import { FOCUS_RING } from './Button';

/**
 * Pole wyboru 18 px wg makiet „new desig” (D-351): puste = sama ramka zamiast systemowego szarego; przy wymuszonych kolorach systemu wraca
 * pole systemowe. Tylko kontrolowane (`checked`, nie `defaultChecked`). Etykietę (widoczną albo `aria-label`) i większy cel dotyku daje element `<label>` wołającego.
 */
export default function Checkbox({ partial = false, ...rest }: { partial?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'>) {
  return (
    <span className="relative inline-flex size-[18px] shrink-0 items-center justify-center">
      <input
        {...rest}
        type="checkbox"
        ref={(element) => {
          if (element) element.indeterminate = partial;
        }}
        className={`size-[18px] cursor-pointer appearance-none rounded border border-border-strong checked:border-accent-solid checked:bg-accent-solid indeterminate:border-accent-solid indeterminate:bg-accent-solid forced-colors:appearance-auto ${FOCUS_RING}`}
      />
      {(rest.checked || partial) && (
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute size-3.5 text-white forced-colors:hidden"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={partial ? 'M4 8h8' : 'M3.5 8.5l3 3 6-7'} />
        </svg>
      )}
    </span>
  );
}
