// Cennik na stronie głównej nie ma kwot (D-226: „Wycena indywidualna”), więc tu został tylko adres serwisu.

// Publiczny adres serwisu - do metadanych (canonical, Open Graph).
export const SITE_URL = process.env.SITE_URL ?? process.env.FRONTEND_URL ?? 'http://localhost:3000';
