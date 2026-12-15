import { Award } from '@/components/icons';
import type { LeaderboardEntry } from '@/lib/gamification-types';

const XP = new Intl.NumberFormat('pl-PL', { useGrouping: 'always' });
const TROPHY = { src: '/ranking/puchar.webp', width: 420, height: 487 };

/**
 * Ciemny baner „Ranking firmowy” wg makiety (D-346): tytuł strony, własna pozycja i puchary po bokach (od md - na telefonie nie ma na nie
 * miejsca). Baner jest ciemny w obu motywach, dlatego kolory wprost, jak w „Osiągnięciach” (D-341). `me: null` - bez pigułki (ranking
 * niedostępny albo brak XP w okresie).
 */
export default function RankingBanner({ me }: { me: Pick<LeaderboardEntry, 'rank' | 'xp'> | null }) {
  return (
    <header
      data-testid="ranking-banner"
      className="relative isolate flex flex-col items-center justify-center overflow-hidden rounded-card border border-zinc-800 bg-[#0F1219] px-6 py-10 text-center md:min-h-[300px] md:px-40 lg:px-48"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_92%_15%,rgba(124,58,237,0.24),transparent_45%),radial-gradient(ellipse_at_8%_95%,rgba(67,56,202,0.26),transparent_42%)]"
      />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-4 -z-10 hidden w-[130px] flex-col items-center md:flex lg:left-[4%] xl:w-[172px] min-[1400px]:left-[11%]">
        {/* eslint-disable-next-line @next/next/no-img-element -- mała statyczna grafika z public/ranking */}
        <img src={TROPHY.src} alt="" width={TROPHY.width} height={TROPHY.height} className="relative z-10 h-auto w-[86%] -scale-x-100" />
        <svg viewBox="0 0 224 107" className="-mt-4 block h-auto w-full">
          <path d="M112 0l112 25-112 31L0 25z" fill="#22252F" />
          <path d="M0 25l112 31v51H0z" fill="#1C1F29" />
          <path d="M224 25L112 56v51h112z" fill="#171A23" />
          <path d="M0 25l112 31 112-31M112 56v51" fill="none" stroke="#343845" strokeWidth="1" />
        </svg>
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element -- jw. */}
      <img
        src={TROPHY.src}
        alt=""
        width={TROPHY.width}
        height={TROPHY.height}
        className="pointer-events-none absolute right-4 top-1/2 -z-10 hidden h-auto w-[112px] -translate-y-1/2 md:block lg:right-[4%] xl:top-[66px] xl:w-[148px] xl:translate-y-0 min-[1400px]:right-[11%]"
      />
      <h1 className="text-3xl font-bold tracking-[-0.01em] text-white">Ranking firmowy</h1>
      <p className="mt-2 text-base text-zinc-400 xl:text-lg">Najbardziej czujni pracownicy w Twojej organizacji · Top 20</p>
      {me && (
        <p
          data-testid="ranking-my-position"
          className="mt-6 inline-flex items-center gap-2 rounded-btn border border-purple-400/40 bg-purple-500/10 px-4 py-2 text-sm font-semibold tabular-nums text-purple-300"
        >
          <Award size={16} aria-hidden="true" />
          Twoja pozycja: #{me.rank} · {XP.format(me.xp)} XP
        </p>
      )}
    </header>
  );
}
