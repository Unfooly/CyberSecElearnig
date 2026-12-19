import { GLOBAL_TEMPLATE_META, NO_TEMPLATE_META, templateMeta, templateUsage } from './template-catalog';

describe('template-catalog (D-354)', () => {
  const link = (id: string, key: string | null, sourceTemplateId: string | null = null) => ({ id, key, sourceTemplateId });

  it('każdy szablon startowy ma kategorię i trudność', () => {
    expect(Object.keys(GLOBAL_TEMPLATE_META).sort()).toEqual(['dyrektor-przelew', 'faktura', 'hr-urlopy', 'it-aktualizacja', 'kurier', 'reset-hasla']);
    for (const meta of Object.values(GLOBAL_TEMPLATE_META)) {
      expect(meta.category).toBeTruthy();
      expect(['EASY', 'MEDIUM', 'HARD']).toContain(meta.difficulty);
    }
  });

  it('klon (także klon klonu) dziedziczy opis po szablonie globalnym; bez źródła, z usuniętym źródłem i w pętli - brak opisu', () => {
    const visible = new Map(
      [link('g', 'kurier'), link('c1', null, 'g'), link('c2', null, 'c1'), link('own', null), link('lost', null, 'usuniety'), link('x', null, 'y'), link('y', null, 'x')].map((item) => [
        item.id,
        item,
      ]),
    );
    expect(templateMeta(visible.get('g')!, visible)).toEqual(GLOBAL_TEMPLATE_META.kurier);
    expect(templateMeta(visible.get('c1')!, visible)).toEqual(GLOBAL_TEMPLATE_META.kurier);
    expect(templateMeta(visible.get('c2')!, visible)).toEqual(GLOBAL_TEMPLATE_META.kurier);
    expect(templateMeta(visible.get('own')!, visible)).toEqual(NO_TEMPLATE_META);
    expect(templateMeta(visible.get('lost')!, visible)).toEqual(NO_TEMPLATE_META);
    expect(templateMeta(visible.get('x')!, visible)).toEqual(NO_TEMPLATE_META);
    // Nieznany klucz globalny (szablon dodany bez opisu) - brak opisu zamiast błędu.
    expect(templateMeta(link('n', 'nowy-klucz'), visible)).toEqual(NO_TEMPLATE_META);
  });

  it('użycie: liczy każdą kampanię, a skuteczność tylko z kampanii z widocznym wynikiem', () => {
    const campaigns = [
      { id: 'c1', templateId: 't1' },
      { id: 'c2', templateId: 't1' },
      { id: 'c3', templateId: 't1' }, // wynik ukryty progiem
      { id: 'c4', templateId: 't1' }, // bez wyniku (np. awaria agregacji)
      { id: 'c5', templateId: 't2' }, // sam ukryty wynik
      { id: 'c6', templateId: null },
    ];
    const results = new Map([
      ['c1', { delivered: 40, clicked: 12 }],
      ['c2', { delivered: 3, clicked: 2 }],
      ['c3', { delivered: null, clicked: null }],
      ['c5', { delivered: null, clicked: null }],
    ]);
    const usage = templateUsage(campaigns, results);
    expect(usage.get('t1')).toEqual({ usedCount: 4, clickRate: 32.6 });
    expect(usage.get('t2')).toEqual({ usedCount: 1, clickRate: null });
    expect(usage.size).toBe(2);
  });
});
