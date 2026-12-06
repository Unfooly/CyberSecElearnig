'use client';

import dynamic from 'next/dynamic';

// Leniwe ładowanie treści podglądu (D-258): bez renderu na serwerze, osobny plik JS pobierany po wczytaniu strony. Rama podglądu ma stałą
// wysokość (DashboardPreview), więc pojawienie się treści nie przesuwa strony.
const DashboardPreviewLazy = dynamic(() => import('./DashboardPreviewBody'), { ssr: false });

export default DashboardPreviewLazy;
