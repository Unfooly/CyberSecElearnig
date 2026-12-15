// Ilustracje i krótkie opisy modułów na stronie Moduły (D-348): grafiki wycięte z makiety właściciela (`public/modules/`), opisy z kafelków
// tej makiety. To wygląd listy, nie treść szkolenia - moduły i ich wersje (packages/content) zostają bez zmian.

export interface ModuleArt {
  /** Ilustracja kafelka (304×262, przezroczyste krawędzie, rysowana pod ciemne tło). */
  image: string;
  /** Duża ilustracja do karty „Aktualny moduł”; brak - karta pokazuje miniaturę modułu. */
  banner?: string;
  /** Opis na kafelek, mieści się w dwóch liniach. */
  summary: string;
}

// Klucz = slug modułu (katalog w packages/content/modules).
export const MODULE_ART: Readonly<Record<string, ModuleArt>> = {
  'najlatwiejsze-drzwi': {
    image: '/modules/najlatwiejsze-drzwi.webp',
    summary: 'Nie każda sieć jest bezpieczna. Poznaj zasady ochrony danych w firmie.',
  },
  'wyludzone-haslo': {
    image: '/modules/wyludzone-haslo.webp',
    summary: 'Twoim zadaniem jest rozpoznać podejrzane wiadomości.',
  },
  'glos-z-helpdesku': {
    image: '/modules/glos-z-helpdesku.webp',
    banner: '/modules/glos-z-helpdesku-baner.webp',
    summary: 'Telefoniczne próby wyłudzenia haseł, kodów i danych przez rzekome IT.',
  },
  'na-skroty': {
    image: '/modules/na-skroty.webp',
    summary: 'Nieautoryzowane oprogramowanie i zagrożenia z nim związane.',
  },
  lancuszek: {
    image: '/modules/lancuszek.webp',
    summary: 'Fałszywy profil, podejrzane linki i pliki od rzekomych znajomych.',
  },
  'faktura-na-piatek': {
    image: '/modules/faktura-na-piatek.webp',
    summary: 'Jeden e-mail z podrobioną fakturą może zablokować całą firmę.',
  },
  'haslo-do-wszystkiego': {
    image: '/modules/haslo-do-wszystkiego.webp',
    summary: 'Silne hasła i menedżery haseł. Oszustowi wystarczy imię psa.',
  },
  'kod-na-ladzie': {
    image: '/modules/kod-na-ladzie.webp',
    summary: 'Zagrożenia związane z nieostrożnym skanowaniem kodów QR.',
  },
};

/**
 * Ilustracja modułu po ścieżce miniatury z API („assets/<slug>/images/miniatura.<hash>.webp”) - lista kursów nie zwraca sluga, a ścieżka go
 * zawiera. Kurs bez miniatury albo spoza listy - null (kafelek pokazuje wtedy miniaturę albo ikonę tematu i opis z API).
 */
export function moduleArt(thumbnail: string | null | undefined): ModuleArt | null {
  const slug = (thumbnail ?? '').split('/').find((segment) => Object.prototype.hasOwnProperty.call(MODULE_ART, segment));
  return slug ? MODULE_ART[slug] : null;
}
