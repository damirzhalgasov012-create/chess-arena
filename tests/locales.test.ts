import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import en from '../locales/en.json';
import kk from '../locales/kk.json';
import ru from '../locales/ru.json';
import { pickLanguage } from '../src/lib/i18n.ts';

const flat = (o: object, prefix = ''): Record<string, string> =>
  Object.fromEntries(Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'string' ? [[prefix + k, v]] : Object.entries(flat(v, `${prefix}${k}.`))));
const vars = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort();
const base = flat(en);

test.each([['kk', kk], ['ru', ru]])('%s has the same keys and placeholders as en', (_, dict) => {
  const other = flat(dict);
  expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
  for (const k in base) expect(vars(other[k]), k).toEqual(vars(base[k]));
});

test('every key used in the source exists', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  const source = files.map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n');
  const used = [...source.matchAll(/['"]([a-z]+\.[A-Za-z_]\w*(?:\.\w+)*)['"]/g)].map((m) => m[1])
    .filter((k) => k.split('.')[0] in en);
  expect(used.length).toBeGreaterThan(80);
  expect(used.filter((k) => !(k in base))).toEqual([]);
});

test('language detection', () => {
  expect(pickLanguage(null, ['kk-KZ', 'ru'])).toBe('kk');
  expect(pickLanguage(null, ['ru-RU'])).toBe('ru');
  expect(pickLanguage(null, ['de-DE'])).toBe('en');
  expect(pickLanguage('ru', ['kk'])).toBe('ru');
  expect(pickLanguage('xx', [])).toBe('en');
});
