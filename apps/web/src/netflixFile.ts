import { CSV_LIMITS, groupNetflixHistory, parseNetflixCsv } from '@anime-tracker/core';

export async function readNetflixFile(file: File) {
  if (!/\.csv$/i.test(file.name)) throw new Error('Elegí el archivo .csv de Actividad de visualización de Netflix.');
  if (file.size > CSV_LIMITS.maxBytes) throw new Error(`El archivo supera el máximo de ${CSV_LIMITS.maxBytes / 1_000_000} MB.`);
  const text = await file.text();
  if (text.includes('\0')) throw new Error('El archivo contiene datos binarios. Elegí el CSV de Netflix.');
  const groups = groupNetflixHistory(parseNetflixCsv(text));
  if (!groups.length) throw new Error('El archivo no contiene títulos para importar.');
  if (groups.length > CSV_LIMITS.maxGroups) throw new Error(`Podés consultar hasta ${CSV_LIMITS.maxGroups} títulos por importación.`);
  return groups;
}
