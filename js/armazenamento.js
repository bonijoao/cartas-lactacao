// Persistência local (só no navegador do usuário; nada é enviado).
const CHAVE = 'cartas-lactacao:v1';

export function carregar() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE));
    return { registros: Array.isArray(s?.registros) ? s.registros : [], prefs: s?.prefs ?? {} };
  } catch {
    return { registros: [], prefs: {} };
  }
}

export function salvar(estado) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ registros: estado.registros, prefs: estado.prefs }));
  } catch { /* armazenamento cheio ou bloqueado: segue só em memória */ }
}

export function limpar() {
  localStorage.removeItem(CHAVE);
}
