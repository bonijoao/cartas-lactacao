import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: k => mem.delete(k),
};
const { carregar, salvar } = await import('../js/armazenamento.js');

test('vacas de exemplo não sobrevivem ao recarregar a página', () => {
  salvar({
    registros: [
      { id: 'a', animal: 'Mimosa', dim: 10, y: 20, unidade: 'kg', paricao: null },
      { id: 'b', animal: 'Serena (exemplo)', dim: 10, y: 20, unidade: 'kg', paricao: null, exemplo: true },
    ],
    prefs: { chave: 'PAL_p1', unidade: 'kg', animal: 'Serena (exemplo)' },
  });
  const s = carregar();
  assert.deepEqual(s.registros.map(r => r.id), ['a']);
  assert.equal(s.prefs.chave, 'PAL_p1');
  assert.equal(s.prefs.animal, '');
});

test('animal destacado real é mantido', () => {
  salvar({ registros: [{ id: 'a', animal: 'Mimosa', dim: 10, y: 20, unidade: 'kg' }], prefs: { animal: 'Mimosa' } });
  assert.equal(carregar().prefs.animal, 'Mimosa');
});
