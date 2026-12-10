// Núcleo de cálculo das cartas de lactação (sem dependência de DOM).
// Uma "ref" é { probs:[% crescentes], dim:[1..dmax], q:[[quantis por prob] por DEL], unidade }.

export const L_PARA_KG = 1.032;

// Inversa da normal padrão (Acklam), erro relativo ~1e-9.
export function qnorm(p) {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -qnorm(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// Normal padrão acumulada (erfc de Numerical Recipes, erro < 1.2e-7).
export function pnorm(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * x);
  const erfc = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z >= 0 ? 1 - erfc / 2 : erfc / 2;
}

const fmt = v => String(v).replace('.', ',');

// Quantis interpolados linearmente no DEL (dim real entre 1 e dmax). null se fora.
export function quantisNoDim(ref, dim) {
  const dmax = ref.dim.length;
  if (!Number.isFinite(dim) || dim < 1 || dim > dmax) return null;
  const i = Math.floor(dim) - 1, f = dim - Math.floor(dim);
  if (f === 0 || i + 1 >= dmax) return ref.q[i];
  return ref.q[i].map((v, k) => v + f * (ref.q[i + 1][k] - v));
}

// Centil (%) de uma produção y no DEL dim, interpolado em escala z entre os quantis vizinhos.
export function centil(ref, dim, y) {
  const q = quantisNoDim(ref, dim);
  if (!q || !Number.isFinite(y)) return { p: null, rotulo: 'fora da referência', status: 'fora' };
  const P = ref.probs, n = P.length;
  if (y < q[0]) return { p: null, rotulo: '<' + fmt(P[0]), status: 'abaixo' };
  if (y > q[n - 1]) return { p: null, rotulo: '>' + fmt(P[n - 1]), status: 'acima' };
  let k = 0;
  while (k < n - 2 && y > q[k + 1]) k++;
  const z0 = qnorm(P[k] / 100), z1 = qnorm(P[k + 1] / 100);
  const w = q[k + 1] > q[k] ? (y - q[k]) / (q[k + 1] - q[k]) : 0.5;
  const p = 100 * pnorm(z0 + w * (z1 - z0));
  // arredonda para longe da mediana, para o rótulo nunca cruzar os limiares de alerta (5, 10, 90)
  const casas = p < 10 || p > 90 ? 10 : 1;
  const v = (p < 50 ? Math.floor(p * casas) : Math.ceil(p * casas)) / casas;
  return { p, rotulo: fmt(casas === 10 ? v.toFixed(1) : v), status: 'ok' };
}

// Produção correspondente ao centil p (%) no DEL dim; inversa de centil(). p é travado na grade.
export function quantil(ref, dim, p) {
  const q = quantisNoDim(ref, dim);
  if (!q) return null;
  const P = ref.probs, n = P.length;
  const pc = Math.min(Math.max(p, P[0]), P[n - 1]);
  let k = 0;
  while (k < n - 2 && pc > P[k + 1]) k++;
  const z0 = qnorm(P[k] / 100), z1 = qnorm(P[k + 1] / 100), z = qnorm(pc / 100);
  const w = (z - z0) / (z1 - z0);
  return q[k] + w * (q[k + 1] - q[k]);
}

// Curvas dos centis do gráfico (C5..C95) ao longo dos DEL da referência.
export function faixas(ref, cents = [5, 10, 25, 50, 75, 90, 95]) {
  const c = {};
  for (const p of cents) {
    const k = ref.probs.indexOf(p);
    c[p] = ref.q.map(linha => linha[k]);
  }
  return { dim: ref.dim.slice(), c };
}

export function converter(y, de, para) {
  if (de === para) return y;
  return de === 'kg' ? y / L_PARA_KG : y * L_PARA_KG;
}

export function lerNumero(v) {
  if (typeof v === 'number') return v;
  if (v == null) return NaN;
  const s = String(v).trim().replace(/\s/g, '');
  if (s === '') return NaN;
  // "1.234,5" -> 1234.5 ; "27,5" -> 27.5
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(norm) ? Number(norm) : NaN;
}

const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// [campo, casa, exclui, preferido entre vários candidatos]
const REGRAS = [
  ['dim', /(^|[^a-z])(del|dim|dias?|days?)([^a-z]|$)|dias em lacta/, /data|date|idade|seco|aberto|gesta|prenhe/],
  ['producao', /leite|produ|kg|litro|milk|yield/, /peso|data|date|gordura|proteina|ccs|celula/, /total|dia|diaria|daily/],
  ['paricao', /paric|lactac|ordem|parity|lactation|parto|numero de partos/, /data|date|dias|previs/],
  ['animal', /vaca|animal|brinco|(^|[^a-z])id([^a-z]|$)|numero|cow|nome|identif/, /data|date/],
];

// Índices das colunas de animal, DEL, produção e parição (null se não achar).
export function detectarColunas(cabecalho) {
  const nomes = cabecalho.map(semAcento);
  const res = { animal: null, dim: null, producao: null, paricao: null };
  const usados = new Set();
  for (const [campo, casa, exclui, prefere] of REGRAS) {
    const cand = nomes.map((n, j) => j).filter(j => !usados.has(j) && casa.test(nomes[j]) && !exclui.test(nomes[j]));
    const i = (prefere && cand.find(j => prefere.test(nomes[j]))) ?? cand[0];
    if (i !== undefined) { res[campo] = i; usados.add(i); }
  }
  return res;
}

// Texto de um arquivo: UTF-8 (com ou sem BOM) ou, se inválido, Windows-1252 (CSV do Excel em português).
export function decodificarTexto(buf) {
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { t = new TextDecoder('windows-1252').decode(buf); }
  return t.replace(/^\uFEFF/, '');
}

export function classe(p, status = 'ok') {
  if (status === 'fora') return 'fora';
  if (status === 'abaixo') return 'alerta-forte';
  if (status === 'acima') return 'destaque';
  if (p < 5) return 'alerta-forte';
  if (p < 10) return 'alerta';
  if (p > 90) return 'destaque';
  return 'normal';
}

// "1", 2, "3ª", "4+", 7 -> '1'|'2'|'3'|'4+'; inválido -> null.
export function normalizarParicao(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (/\d[\/\-]\d/.test(s)) return null;   // parece data
  const m = s.match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  if (n < 1 || n > 15) return null;
  return n >= 4 ? '4+' : String(n);
}

// Carta usada para um registro: a da parição do registro (mesmo rebanho) quando a seleção é por
// parição e essa carta existe; senão a selecionada. "Todas" vale para todos os registros.
export function refEfetiva(selecionada, paricao, chaves) {
  if (!paricao || selecionada.endsWith('_todas')) return selecionada;
  const k = selecionada.split('_')[0] + '_p' + paricao;
  return chaves.includes(k) ? k : selecionada;
}

// Unidade indicada no nome da coluna de produção ('kg' | 'L' | null).
export function unidadeDoCabecalho(nome) {
  const n = String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/(^|[^a-z])kg([^a-z]|$)|quilo/.test(n)) return 'kg';
  if (/(^|[^a-z])(l|lt|litros?)([^a-z]|$)/.test(n)) return 'L';
  return null;
}
