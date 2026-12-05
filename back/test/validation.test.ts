import { describe, it, expect } from 'vitest';
import { parseConnectionInfo, parseLimit, ValidationError } from '../src/utils/validation';

const valid = {
  dbType: 'sqlserver', host: ' localhost ', port: '1433',
  database: 'master', username: 'sa', password: 'x',
};

describe('parseConnectionInfo', () => {
  it('normaliza datos válidos', () => {
    expect(parseConnectionInfo(valid)).toEqual({
      dbType: 'sqlserver', host: 'localhost', port: 1433,
      database: 'master', username: 'sa', password: 'x',
    });
  });

  it('rechaza un motor desconocido', () => {
    expect(() => parseConnectionInfo({ ...valid, dbType: 'mysql' })).toThrow(ValidationError);
  });

  it('rechaza campos vacíos', () => {
    expect(() => parseConnectionInfo({ ...valid, host: '  ' })).toThrow(/host/);
    expect(() => parseConnectionInfo({ ...valid, password: undefined })).toThrow(/password/);
  });

  it('rechaza puertos fuera de rango', () => {
    for (const port of ['0', '70000', 'abc', '14.5']) {
      expect(() => parseConnectionInfo({ ...valid, port })).toThrow(/puerto/);
    }
  });
});

describe('parseLimit', () => {
  it('usa 5 por defecto', () => {
    expect(parseLimit(undefined)).toBe(5);
    expect(parseLimit('abc')).toBe(5);
  });
  it('acota entre 1 y 50', () => {
    expect(parseLimit('0')).toBe(1);
    expect(parseLimit('-3')).toBe(1);
    expect(parseLimit('10')).toBe(10);
    expect(parseLimit('100000')).toBe(50);
  });
});
