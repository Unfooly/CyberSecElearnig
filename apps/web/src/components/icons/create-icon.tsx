import { forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from 'react';

// Wspólna fabryka ikon UIcons (D-327). Kształty generuje scripts/build-uicons.mjs; tu tylko opakowanie SVG.
// API zgodne z dotychczasowymi ikonami: `size` (domyślnie 24), `className`, kolor z `currentColor` (klasy `text-*`), dekoracyjna
// (`aria-hidden`), chyba że dostanie `aria-label`/`aria-labelledby`/`role`. `strokeWidth` jest przyjmowane i ignorowane - UIcons to
// wypełnione kształty o stałej grubości linii (wariant Bold); nie przekazuj `fill` (np. `fill="none"` dałoby niewidoczną ikonę) - wypełniony
// wariant to osobna ikona Solid w mapie (np. `ShieldSolid`).

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'ref'> & {
  size?: number | string;
  strokeWidth?: number | string;
};

export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>;

export function createIcon(slug: string, d: string): IconComponent {
  const Icon = forwardRef<SVGSVGElement, IconProps>(function Icon({ size = 24, className, strokeWidth: _strokeWidth, ...rest }, ref) {
    const labelled = rest['aria-label'] !== undefined || rest['aria-labelledby'] !== undefined || rest.role !== undefined;
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="-30 -30 360 360"
        fill="currentColor"
        aria-hidden={labelled ? undefined : true}
        focusable="false"
        className={className ? `uicon uicon-${slug} ${className}` : `uicon uicon-${slug}`}
        {...rest}
      >
        <path d={d} />
      </svg>
    );
  });
  Icon.displayName = slug;
  return Icon;
}
