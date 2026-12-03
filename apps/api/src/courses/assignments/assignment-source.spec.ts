import { AssignmentSource } from '@prisma/client';
import { visibleAssignmentSource } from './course-assignment.dto';

// Źródło przypisania (B-201 pkt 2, D-247): przy wyłączonych wynikach imiennych źródła automatyczne (w tym z kliknięć) scalone w AUTOMATIC.
describe('visibleAssignmentSource', () => {
  const all: AssignmentSource[] = ['SELF', 'ADMIN', 'PATH', 'AUTO_NEW_EMPLOYEES', 'AUTO_CLICK', 'PHISHING_CLICK'];

  it('wyniki imienne włączone: źródło bez zmian; brak źródła (sprzed kolumny) = null', () => {
    expect(all.map((source) => visibleAssignmentSource(source, true))).toEqual(all);
    expect(visibleAssignmentSource(null, true)).toBeNull();
  });

  it('wyniki imienne wyłączone: wszystkie automatyczne jako AUTOMATIC (kliknięcia nieodróżnialne od nowych pracowników), ręczne bez zmian', () => {
    expect(all.map((source) => visibleAssignmentSource(source, false))).toEqual(['SELF', 'ADMIN', 'PATH', 'AUTOMATIC', 'AUTOMATIC', 'AUTOMATIC']);
    expect(visibleAssignmentSource(null, false)).toBeNull();
  });
});
