import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  centil, faixas, converter, lerNumero, detectarColunas, classe, qnorm, pnorm,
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
