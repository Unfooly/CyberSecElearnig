import { escapeLike } from './threat-report-inbox.service';

describe('escapeLike', () => {
  it('escapuje znaki wzorca LIKE i sam znak ucieczki', () => {
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('faktura_2026')).toBe('faktura\\_2026');
    expect(escapeLike('C:\\temp')).toBe('C:\\\\temp');
    expect(escapeLike('%_\\')).toBe('\\%\\_\\\\');
  });

  it('zwykły tekst zostaje bez zmian', () => {
    expect(escapeLike('Rabat zł awizo@kurier.info')).toBe('Rabat zł awizo@kurier.info');
  });
});
