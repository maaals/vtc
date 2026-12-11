// Único sitio que toca la librería de Excel (read-excel-file + write-excel-file).
// Se carga con import() dinámico: solo se descarga cuando alguien importa o
// exporta de verdad, así que el paquete principal de la aplicación no crece.
// Se usa la variante "universal-single-thread": funciona igual en el navegador
// y en las pruebas (Node) y no necesita Web Workers.
import type { HojaCruda, HojaExcel, ValorExcel, TipoColumna } from '../../lib/excel';

type CeldaEscrita =
  | string
  | number
  | null
  | {
      value: string | number | Date;
      type?: StringConstructor | NumberConstructor | DateConstructor;
      format?: string;
      fontWeight?: 'bold';
      backgroundColor?: string;
    };

export const FORMATO_FECHA = 'dd/mm/yyyy';
export const FORMATO_FECHA_HORA = 'dd/mm/yyyy hh:mm';
export const FORMATO_MES = 'mm/yyyy';
export const FORMATO_IMPORTE = '#,##0.00';
export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Tamaño máximo razonable de un archivo para importar (10 MB). */
export const TAMANO_MAXIMO = 10 * 1024 * 1024;

function celda(valor: ValorExcel, tipo: TipoColumna): CeldaEscrita {
  if (valor === null || valor === '') return null;
  if (valor instanceof Date) {
    const format = tipo === 'fechaHora' ? FORMATO_FECHA_HORA : tipo === 'mes' ? FORMATO_MES : FORMATO_FECHA;
    return { value: valor, type: Date, format };
  }
  if (typeof valor === 'number') {
    return tipo === 'importe' ? { value: valor, type: Number, format: FORMATO_IMPORTE } : valor;
  }
  return { value: valor, type: String };
}

function titulo(texto: string): CeldaEscrita {
  return { value: texto, type: String, fontWeight: 'bold', backgroundColor: '#E7EFFB' };
}

function filasDe(hoja: HojaExcel): CeldaEscrita[][] {
  const filas: CeldaEscrita[][] = [];
  if (hoja.notas?.length) {
    hoja.notas.forEach((nota, i) => filas.push([i === 0 ? { value: nota, type: String, fontWeight: 'bold' } : nota]));
    filas.push([]);
  }
  filas.push(hoja.columnas.map((c) => titulo(c.titulo)));
  for (const fila of hoja.filas) {
    filas.push(hoja.columnas.map((c, j) => celda(fila[j] ?? null, c.tipo)));
  }
  return filas;
}

/** Escribe un libro .xlsx con las hojas indicadas y lo devuelve como ArrayBuffer. */
export async function escribirLibro(hojas: HojaExcel[]): Promise<ArrayBuffer> {
  const { default: writeExcelFile } = await import('write-excel-file/universal-single-thread');
  const libro = hojas.map((h) => ({
    sheet: h.nombre,
    data: filasDe(h),
    columns: h.columnas.map((c) => ({ width: c.ancho })),
    // la fila de títulos se queda fija al bajar (salvo si hay notas encima)
    ...(h.notas?.length ? {} : { stickyRowsCount: 1 }),
  }));
  return writeExcelFile(libro).toArrayBuffer();
}

/** Lee todas las hojas de un .xlsx. Lanza un error si el archivo no es un Excel válido. */
export async function leerArchivoExcel(archivo: Blob | ArrayBuffer): Promise<HojaCruda[]> {
  const { default: readExcelFile } = await import('read-excel-file/universal-single-thread');
  const hojas = await readExcelFile(archivo);
  return hojas.map((h) => ({ nombre: h.sheet, filas: h.data }));
}

/** Guarda el archivo en el dispositivo (descarga del navegador). */
export function descargar(contenido: ArrayBuffer, nombre: string): void {
  const url = URL.createObjectURL(new Blob([contenido], { type: TIPO_XLSX }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.rel = 'noopener';
  enlace.style.display = 'none';
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Safari necesita que la dirección siga viva un momento después del clic
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Escribe el libro y lo descarga con ese nombre. */
export async function descargarLibro(hojas: HojaExcel[], nombre: string): Promise<void> {
  descargar(await escribirLibro(hojas), nombre);
}
