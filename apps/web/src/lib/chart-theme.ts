import type { CSSProperties } from 'react';

// Kolory wykresów (recharts) ze zmiennych motywu (D-237): ten sam wykres jest poprawny w jasnym panelu, w ciemnym panelu administratora i
// na wydruku (@media print przywraca jasne tokeny). SVG przyjmuje var() w atrybutach prezentacji (stroke/fill).
export const CHART = {
  accent: 'rgb(var(--c-accent))',
  accentInk: 'rgb(var(--c-accent-ink))',
  success: 'rgb(var(--c-success))',
  warning: 'rgb(var(--c-warning))',
  warningInk: 'rgb(var(--c-warning-ink))',
  danger: 'rgb(var(--c-danger))',
  // Para kliknięcia / zgłoszenia (D-238) - sprawdzona walidatorem palety w obu motywach; zawsze z legendą i etykietą przy linii.
  seriesBad: 'rgb(var(--c-series-bad))',
  seriesGood: 'rgb(var(--c-series-good))',
  grid: 'rgb(var(--c-border))',
  axis: 'rgb(var(--c-muted))',
  ink: 'rgb(var(--c-ink))',
} as const;

// 13 px (D-316): osie to miesiące i wartości - daty i opisy w panelu nie mniejsze niż 13 px.
export const CHART_TICK = { fontSize: 13, fill: CHART.axis } as const;

export const CHART_TOOLTIP: { contentStyle: CSSProperties; labelStyle: CSSProperties; itemStyle: CSSProperties } = {
  contentStyle: {
    background: 'rgb(var(--c-raised))',
    border: '1px solid rgb(var(--c-border-strong))',
    borderRadius: 10,
    color: 'rgb(var(--c-ink))',
    fontSize: 13,
  },
  labelStyle: { color: 'rgb(var(--c-muted))' },
  itemStyle: { color: 'rgb(var(--c-ink))' },
};
