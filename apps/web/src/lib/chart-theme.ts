import type { CSSProperties } from 'react';

// Kolory wykresów (recharts) ze zmiennych motywu (D-237): ten sam wykres jest poprawny w jasnym panelu, w ciemnym panelu administratora i
// na wydruku (@media print przywraca jasne tokeny). SVG przyjmuje var() w atrybutach prezentacji (stroke/fill).
export const CHART = {
  accent: 'rgb(var(--c-accent))',
  success: 'rgb(var(--c-success))',
  warning: 'rgb(var(--c-warning))',
  danger: 'rgb(var(--c-danger))',
  grid: 'rgb(var(--c-border))',
  axis: 'rgb(var(--c-muted))',
  ink: 'rgb(var(--c-ink))',
} as const;

export const CHART_TICK = { fontSize: 12, fill: CHART.axis } as const;

export const CHART_TOOLTIP: { contentStyle: CSSProperties; labelStyle: CSSProperties; itemStyle: CSSProperties } = {
  contentStyle: {
    background: 'rgb(var(--c-raised))',
    border: '1px solid rgb(var(--c-border-strong))',
    borderRadius: 10,
    color: 'rgb(var(--c-ink))',
    fontSize: 12,
  },
  labelStyle: { color: 'rgb(var(--c-muted))' },
  itemStyle: { color: 'rgb(var(--c-ink))' },
};
