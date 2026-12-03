import { CSV_LIMITS } from '@anime-tracker/core';
import { expect, it, vi } from 'vitest';
import { readNetflixFile } from './netflixFile.ts';

it('detecta el exceso de bytes antes de leer el archivo', async () => {
  const file = new File([], 'historial.csv');
  Object.defineProperty(file, 'size', { value: CSV_LIMITS.maxBytes + 1 });
  const read = vi.spyOn(file, 'text');
  await expect(readNetflixFile(file)).rejects.toThrow(/máximo/);
  expect(read).not.toHaveBeenCalled();
});
it.each([['historial.txt','Title,Date\nExample,1/2/25'], ['historial.csv','esto no es un csv'],
  ['historial.csv','Title,Date\nBinario\0,1/2/25'], ['historial.csv','Title,Date\n']])('descarta archivos inválidos', async (name, body) => {
  await expect(readNetflixFile(new File([body], name))).rejects.toThrow();
});
it('acepta encabezados con BOM, acentos y títulos entrecomillados', async () => {
  const rows = await readNetflixFile(new File(['\ufeff"Título","Fecha"\n"Serie, ejemplo",02/01/25'], 'HISTORIAL.CSV'));
  expect(rows[0]?.show).toBe('Serie, ejemplo');
});
