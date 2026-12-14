// Números, dinheiro e datas no jeito brasileiro.

const moedaFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtCache = new Map();

export function numero(v, casas = 0) {
  if (v === null || v === undefined || Number.isNaN(v)) return '';
  if (!fmtCache.has(casas)) fmtCache.set(casas, new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));
  return fmtCache.get(casas).format(v);
}

export const moeda = (v) => (v === null || v === undefined || Number.isNaN(v) ? '' : moedaFmt.format(v));
export const km = (v) => (v === null || v === undefined ? '' : `${numero(v)} km`);

/** "1.234,56", "1234.56", "R$ 5,69" → número; texto vazio → null; inválido → NaN. */
export function lerNumero(texto) {
  let s = String(texto ?? '').replace(/R\$|\s|km/gi, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 116.867 é milhar, não decimal
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** '2026-03-02' → '02/03/2026' */
export function data(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** '2026-03' → 'mar/26' */
export const mes = (am) => `${MESES[Number(am.slice(5, 7)) - 1]}/${am.slice(2, 4)}`;

/** Data de hoje no fuso do computador, como 'aaaa-mm-dd'. */
export function hoje(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function somarMeses(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Dias de a até b (b - a). */
export const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export const plural = (n, um, varios) => `${numero(n)} ${n === 1 ? um : varios}`;
