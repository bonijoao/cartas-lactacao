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
    // o rebanho de exemplo é só para demonstração: não vai para o armazenamento e some ao recarregar
    const exemplos = new Set(estado.registros.filter(r => r.exemplo).map(r => r.animal));
    const registros = estado.registros.filter(r => !r.exemplo);
    const prefs = { ...estado.prefs };
    if (exemplos.has(prefs.animal)) prefs.animal = '';
    localStorage.setItem(CHAVE, JSON.stringify({ registros, prefs }));
  } catch { /* armazenamento cheio ou bloqueado: segue só em memória */ }
}

export function limpar() {
  localStorage.removeItem(CHAVE);
}
