import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  centil, faixas, converter, lerNumero, detectarColunas, classe, qnorm, pnorm, quantil,
} from '../js/nucleo.js';

const PROBS = [0.5, 1, 2.5, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 75, 80, 85, 90, 95, 97.5, 99, 99.5];
const DMAX = 50;
// referência sintética: Normal(30, 5) constante no DEL
const ref = {
  probs: PROBS,
  dim: Array.from({ length: DMAX }, (_, i) => i + 1),
  q: Array.from({ length: DMAX }, () => PROBS.map(p => 30 + 5 * qnorm(p / 100))),
  unidade: 'kg',
};

const perto = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} não está a ${tol} de ${b}`);

test('qnorm/pnorm inversas', () => {
  perto(qnorm(0.975), 1.959964, 1e-4);
  perto(pnorm(1.959964), 0.975, 1e-5);
});

test('centil na mediana e no C95', () => {
  perto(centil(ref, 10, 30).p, 50, 0.5);
  perto(centil(ref, 10, 30 + 1.645 * 5).p, 95, 0.5);
  assert.equal(centil(ref, 10, 30).status, 'ok');
});

test('centil interpola entre DEL inteiros', () => {
  perto(centil(ref, 10.5, 30).p, 50, 0.5);
});

test('fora da grade de quantis não extrapola', () => {
  const b = centil(ref, 10, 0);
  assert.equal(b.status, 'abaixo');
  assert.equal(b.rotulo, '<0,5');
  assert.equal(b.p, null);
  const a = centil(ref, 10, 100);
  assert.equal(a.status, 'acima');
  assert.equal(a.rotulo, '>99,5');
});

test('DEL fora do suporte', () => {
  assert.equal(centil(ref, DMAX + 1, 30).status, 'fora');
  assert.equal(centil(ref, 0, 30).status, 'fora');
  assert.equal(centil(ref, -3, 30).status, 'fora');
  assert.equal(centil(ref, NaN, 30).status, 'fora');
});

test('faixas devolve os centis pedidos', () => {
  const f = faixas(ref);
  assert.equal(f.dim.length, DMAX);
  for (const p of [5, 10, 25, 50, 75, 90, 95]) assert.equal(f.c[p].length, DMAX);
  perto(f.c[50][0], 30, 1e-9);
});

test('conversão de unidade', () => {
  perto(converter(10.32, 'kg', 'L'), 10, 1e-9);
  perto(converter(10, 'L', 'kg'), 10.32, 1e-9);
  assert.equal(converter(7, 'kg', 'kg'), 7);
});

test('lerNumero aceita vírgula decimal e rejeita lixo', () => {
  assert.equal(lerNumero('27,5'), 27.5);
  assert.equal(lerNumero(' 27.5 '), 27.5);
  assert.equal(lerNumero(31), 31);
  assert.ok(Number.isNaN(lerNumero('abc')));
  assert.ok(Number.isNaN(lerNumero('')));
});

test('detectarColunas reconhece cabeçalhos comuns', () => {
  assert.deepEqual(detectarColunas(['Vaca', 'DEL', 'Leite (kg)']),
    { animal: 0, dim: 1, producao: 2, paricao: null });
  const d = detectarColunas(['animal_id', 'DIM', 'producao', 'paricao']);
  assert.equal(d.animal, 0); assert.equal(d.dim, 1); assert.equal(d.producao, 2); assert.equal(d.paricao, 3);
  const e = detectarColunas(['Brinco', 'Dias em lactação', 'Produção diária', 'Lactação']);
  assert.equal(e.animal, 0); assert.equal(e.dim, 1); assert.equal(e.producao, 2); assert.equal(e.paricao, 3);
});

test('classe por centil', () => {
  assert.equal(classe(3), 'alerta-forte');
  assert.equal(classe(7), 'alerta');
  assert.equal(classe(50), 'normal');
  assert.equal(classe(95), 'destaque');
  assert.equal(classe(null, 'abaixo'), 'alerta-forte');
  assert.equal(classe(null, 'acima'), 'destaque');
  assert.equal(classe(null, 'fora'), 'fora');
});

test('quantil é a inversa de centil', async () => {
  const { quantil } = await import('../js/nucleo.js');
  perto(quantil(ref, 10, 50), 30, 0.01);
  perto(quantil(ref, 10, 95), 30 + 1.645 * 5, 0.05);
  perto(centil(ref, 20, quantil(ref, 20, 3)).p, 3, 0.05);
  assert.equal(quantil(ref, DMAX + 5, 50), null);
  perto(quantil(ref, 10, 0.01), quantil(ref, 10, 0.5), 1e-9); // trava nos extremos
});

test('normalizarParicao e refEfetiva', async () => {
  const { normalizarParicao, refEfetiva } = await import('../js/nucleo.js');
  assert.equal(normalizarParicao('1'), '1');
  assert.equal(normalizarParicao(2), '2');
  assert.equal(normalizarParicao('3ª'), '3');
  assert.equal(normalizarParicao(6), '4+');
  assert.equal(normalizarParicao('4+'), '4+');
  assert.equal(normalizarParicao(''), null);
  assert.equal(normalizarParicao('x'), null);
  assert.equal(normalizarParicao(0), null);
  const chaves = ['PAL_todas', 'PAL_p1', 'PAL_p2', 'PAL_p3', 'PAL_p4+', 'CZ_p1'];
  assert.equal(refEfetiva('PAL_p1', '3', chaves), 'PAL_p3');
  assert.equal(refEfetiva('PAL_p1', null, chaves), 'PAL_p1');
  assert.equal(refEfetiva('PAL_todas', '3', chaves), 'PAL_todas');
  assert.equal(refEfetiva('CZ_p1', '2', chaves), 'CZ_p1');
});

test('unidadeDoCabecalho lê a unidade do nome da coluna', async () => {
  const { unidadeDoCabecalho } = await import('../js/nucleo.js');
  assert.equal(unidadeDoCabecalho('Leite (kg)'), 'kg');
  assert.equal(unidadeDoCabecalho('Produção (L)'), 'L');
  assert.equal(unidadeDoCabecalho('litros/dia'), 'L');
  assert.equal(unidadeDoCabecalho('milk_kg'), 'kg');
  assert.equal(unidadeDoCabecalho('Leite'), null);
  assert.equal(unidadeDoCabecalho('Lactação'), null);
});

test('detectarColunas evita armadilhas comuns', () => {
  const a = detectarColunas(['Vaca', 'Data do parto', 'DEL', 'Leite (kg)']);
  assert.equal(a.dim, 2); assert.equal(a.producao, 3); assert.equal(a.paricao, null);
  const b = detectarColunas(['Animal', 'Idade (dias)', 'DEL', 'Leite']);
  assert.equal(b.dim, 2); assert.equal(b.producao, 3);
  const c = detectarColunas(['Animal', 'Peso (kg)', 'DEL', 'Leite']);
  assert.equal(c.producao, 3);
  const d = detectarColunas(['Vaca', 'DEL', 'Leite manhã', 'Leite tarde', 'Leite total']);
  assert.equal(d.producao, 4);
});

test('normalizarParicao rejeita valores absurdos (datas)', async () => {
  const { normalizarParicao } = await import('../js/nucleo.js');
  assert.equal(normalizarParicao('12/03/2025'), null);
  assert.equal(normalizarParicao(45000), null);
  assert.equal(normalizarParicao(9), '4+');
});

test('decodificarTexto aceita UTF-8 e Windows-1252', async () => {
  const { decodificarTexto } = await import('../js/nucleo.js');
  const utf8 = new TextEncoder().encode('Vaca;Parição\nConceição;2');
  assert.equal(decodificarTexto(utf8.buffer), 'Vaca;Parição\nConceição;2');
  const cp1252 = Uint8Array.from([0x50, 0x61, 0x72, 0x69, 0xE7, 0xE3, 0x6F]); // "Parição"
  assert.equal(decodificarTexto(cp1252.buffer), 'Parição');
  const bom = Uint8Array.from([0xEF, 0xBB, 0xBF, 0x41]);
  assert.equal(decodificarTexto(bom.buffer), 'A');
});

test('rótulo do centil não cruza os limiares de alerta', () => {
  const r5 = quantil2 => quantil2; // marcador
  const p = centil(ref, 10, 30 + 5 * qnorm(0.0497));
  assert.equal(classe(p.p, p.status), 'alerta-forte');
  assert.ok(Number(p.rotulo.replace(',', '.')) < 5, p.rotulo);
  const q = centil(ref, 10, 30 + 5 * qnorm(0.0997));
  assert.ok(Number(q.rotulo.replace(',', '.')) < 10, q.rotulo);
  const s = centil(ref, 10, 30 + 5 * qnorm(0.9004));
  assert.equal(classe(s.p, s.status), 'destaque');
  assert.ok(Number(s.rotulo.replace(',', '.')) > 90, s.rotulo);
});

test('rótulo do centil é inteiro, sem cruzar os limiares de alerta', () => {
  assert.equal(centil(ref, 10, 30).rotulo, '50');
  assert.equal(centil(ref, 10, 30 + 5 * qnorm(0.0497)).rotulo, '4');
  assert.equal(centil(ref, 10, 30 + 5 * qnorm(0.9004)).rotulo, '91');
  assert.equal(centil(ref, 10, 30 + 5 * qnorm(0.007)).rotulo, '<1');
  assert.equal(centil(ref, 10, 30 + 5 * qnorm(0.993)).rotulo, '>99');
});
