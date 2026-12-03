import { overdueDigestMail } from './training-reminders.service';

// Zbiorczy mail reakcji „Zaległe szkolenia” (D-248): temat, data w strefie organizacji, link do szkoleń.
describe('overdueDigestMail', () => {
  const target = (count: number) => ({
    email: 'anna@firma.test',
    firstName: 'Anna',
    // 30.11.2026 22:59:59.999 UTC = koniec dnia 30.11 w Warszawie; 1.12 23:30 UTC to już 2.12 w Warszawie (data liczona w strefie).
    courses: [
      { title: 'Hasła', dueDate: new Date('2026-11-30T22:59:59.999Z') },
      { title: 'Łańcuszek', dueDate: new Date('2026-12-01T23:30:00.000Z') },
    ].slice(0, count),
  });

  it('jeden kurs: temat w liczbie pojedynczej, dzień terminu w strefie organizacji, link bez podwójnego ukośnika', () => {
    const mail = overdueDigestMail(target(1), 'Europe/Warsaw', 'https://app.test///');
    expect(mail).toMatchObject({ to: 'anna@firma.test', subject: 'Minął termin szkolenia', templateName: 'training-overdue-digest' });
    expect(mail.templateData).toEqual({ firstName: 'Anna', courses: [{ title: 'Hasła', dueDate: '30 listopada 2026' }], coursesUrl: 'https://app.test/courses' });
  });

  it('kilka kursów: temat w liczbie mnogiej; data liczona w strefie (nie w UTC)', () => {
    const mail = overdueDigestMail(target(2), 'Europe/Warsaw', undefined);
    expect(mail.subject).toBe('Minęły terminy szkoleń');
    expect(mail.templateData.courses[1]).toEqual({ title: 'Łańcuszek', dueDate: '2 grudnia 2026' });
    expect(mail.templateData.coursesUrl).toBe('http://localhost:3000/courses');
  });
});
