/**
 * Límites para un CSV elegido por la persona (revisión B2): un archivo enorme
 * congela la pestaña y origina demasiadas búsquedas en AniList.
 * - maxBytes: tamaño máximo (chequear `file.size` antes de leerlo; acá se mide en caracteres).
 * - maxRows: filas de datos.
 * - maxFieldChars: largo de cada campo.
 * - maxGroups: títulos distintos a buscar en AniList (ver `buildImportCandidates`).
 * Un historial real de Netflix de muchos años queda muy por debajo.
 */
export interface CsvLimits {
  maxBytes: number;
  maxRows: number;
  maxFieldChars: number;
  maxGroups: number;
}

export const CSV_LIMITS: Readonly<CsvLimits> = Object.freeze({
  maxBytes: 5_000_000,
  maxRows: 20_000,
  maxFieldChars: 1_000,
  maxGroups: 500,
});

export type CsvErrorCode = 'too-large' | 'too-many-rows' | 'field-too-long' | 'not-netflix' | 'too-many-titles';

const CSV_MESSAGES: Record<CsvErrorCode, (limits: CsvLimits) => string> = {
  'too-large': (l) => `El archivo es demasiado grande (máximo ${Math.round(l.maxBytes / 1_000_000)} MB).`,
  'too-many-rows': (l) => `El archivo tiene demasiadas filas (máximo ${l.maxRows.toLocaleString('es-AR')}).`,
  'field-too-long': (l) => `Hay un campo demasiado largo (máximo ${l.maxFieldChars} caracteres). ¿Es el CSV de Netflix?`,
  'not-netflix': () => 'Este archivo no parece el historial de Netflix: falta la columna Title/Título y no tiene fechas.',
  'too-many-titles': (l) => `Son demasiados títulos para buscar de una vez (máximo ${l.maxGroups}).`,
};

export class CsvError extends Error {
  readonly code: CsvErrorCode;
  constructor(code: CsvErrorCode, limits: CsvLimits = CSV_LIMITS) {
    super(CSV_MESSAGES[code](limits));
    this.name = 'CsvError';
    this.code = code;
  }
}

/**
 * Parser CSV mínimo (RFC 4180): comillas, comillas escapadas y saltos de línea dentro de campos.
 * Lanza `CsvError` si el texto pasa los límites (ver `CSV_LIMITS`).
 */
export function parseCsv(text: string, limits: CsvLimits = CSV_LIMITS): string[][] {
  if (text.length > limits.maxBytes) throw new CsvError('too-large', limits);
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const pushField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    pushField();
    if (row.some((f) => f.length > 0)) {
      // +1: la primera puede ser el encabezado.
      if (rows.length >= limits.maxRows + 1) throw new CsvError('too-many-rows', limits);
      rows.push(row);
    }
    row = [];
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      pushField();
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      endRow();
    } else {
      field += c;
    }
    if (field.length > limits.maxFieldChars) throw new CsvError('field-too-long', limits);
  }
  endRow();
  return rows;
}
