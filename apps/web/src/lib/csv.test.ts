import { describe, expect, it } from 'vitest';
import { escapeCsvField, toCsv } from './csv';

describe('CSV z przeglądarki (D-353)', () => {
  it('cudzysłów, przecinek i nowa linia w cudzysłowie; puste dla null', () => {
    expect(escapeCsvField('a "b", c')).toBe('"a ""b"", c"');
    expect(escapeCsvField('dwie\nlinie')).toBe('"dwie\nlinie"');
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(0)).toBe('0');
  });

  it.each(['=HYPERLINK("x")', '+1', '-1', '@SUM(A1)', ' =1', '|cmd', '\tx'])('formuła %j dostaje apostrof', (value) => {
    expect(escapeCsvField(value)).toMatch(/^"?'/);
  });

  it('BOM, nagłówek i wiersze rozdzielone CRLF', () => {
    const csv = toCsv(['Kampania', 'Odbiorcy'], [['Żółta', 40]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('Kampania,Odbiorcy\r\nŻółta,40\r\n');
  });
});
