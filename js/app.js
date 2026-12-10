import {
  centil, faixas, converter, lerNumero, detectarColunas, classe, quantil, pnorm,
  normalizarParicao, refEfetiva, unidadeDoCabecalho, decodificarTexto,
} from './nucleo.js';
import * as armazenamento from './armazenamento.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SITUACAO = {
  'alerta-forte': 'Abaixo do C5', alerta: 'Abaixo do C10', normal: 'Normal', destaque: 'Acima do C90', fora: 'Fora da referência',
};
const COR = { 'alerta-forte': '#b3412f', alerta: '#c08414', normal: '#3b6e57', destaque: '#2f5d8a', fora: '#b9b3a5' };
const TINTA = '#1f2420', TINTA3 = '#7d857f', FIO = '#e6e2d8';

// Rótulo de cada curva de centil na ponta direita, como nas curvas de crescimento impressas.
const rotulosCentis = {
  id: 'rotulosCentis',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.font = '600 11px "Source Sans 3", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    chart.data.datasets.forEach((ds, i) => {
      if (!/^C\d+$/.test(ds.label)) return;
      const pts = chart.getDatasetMeta(i).data;
      const ult = pts[pts.length - 1];
      if (!ult || ult.y < chartArea.top || ult.y > chartArea.bottom) return;
      ctx.fillStyle = ds.label === 'C50' ? TINTA : TINTA3;
      ctx.fillText(ds.label, chartArea.right + 6, ult.y);
    });
    ctx.restore();
  },
};

const estado = { cartas: null, chaves: [], registros: [], prefs: {}, grafico: null, importacao: null };

// ---------- inicialização ----------
async function iniciar() {
  const resp = await fetch('data/cartas.json');
  if (!resp.ok) throw new Error(`não foi possível baixar as curvas (HTTP ${resp.status}). Abra o site por um endereço http(s), não como arquivo local.`);
  estado.cartas = await resp.json();
  for (const r of Object.values(estado.cartas.refs)) r.probs = estado.cartas.probs;
  estado.chaves = Object.keys(estado.cartas.refs);

  const salvo = armazenamento.carregar();
  estado.registros = salvo.registros;
  estado.prefs = Object.assign({ chave: 'PAL_todas', unidade: null, animal: '' }, salvo.prefs);
  if (!estado.cartas.refs[estado.prefs.chave]) estado.prefs.chave = 'PAL_todas';
  if (!estado.prefs.unidade) estado.prefs.unidade = ref().unidade;

  montarSeletores();
  ligarEventos();
  atualizar();
  if (!estado.registros.some(r => !r.exemplo)) $('#boas-vindas').showModal();
}

const ref = (k = estado.prefs.chave) => estado.cartas.refs[k];
const nomeRef = r => `${r.rebanho} — ${r.paricao === 'Todas' ? 'todas as parições' : r.paricao === '1' ? 'primíparas' : r.paricao + 'ª parição'}`;
const prefixo = k => k.split('_')[0];

function montarSeletores() {
  const rebanhos = [...new Map(estado.chaves.map(k => [prefixo(k), ref(k).rebanho])).entries()];
  $('#sel-rebanho').innerHTML = rebanhos.map(([p, nome]) => `<option value="${p}">${esc(nome)}</option>`).join('');
  $('#sel-rebanho').value = prefixo(estado.prefs.chave);
  montarParicoes();
  $('#sel-unidade').value = estado.prefs.unidade;
  $('#in-unidade').value = estado.prefs.unidade;
  $('#imp-unidade').value = estado.prefs.unidade;
}

function montarParicoes() {
  const p = $('#sel-rebanho').value;
  const chaves = estado.chaves.filter(k => prefixo(k) === p);
  $('#sel-paricao').innerHTML = chaves.map(k => {
    const par = ref(k).paricao;
    return `<option value="${k}">${par === 'Todas' ? 'Todas as parições' : par === '1' ? '1ª (primíparas)' : par + 'ª'}</option>`;
  }).join('');
  $('#sel-paricao').value = chaves.includes(estado.prefs.chave) ? estado.prefs.chave : chaves[0];
  estado.prefs.chave = $('#sel-paricao').value;
}

function ligarEventos() {
  $$('.abas button').forEach(b => b.addEventListener('click', () => irPara(b.dataset.aba)));
  $$('[data-ir]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); irPara(a.dataset.ir); }));

  $('#sel-rebanho').addEventListener('change', () => {
    const atual = ref().paricao;
    const p = $('#sel-rebanho').value;
    const mesma = estado.chaves.find(k => prefixo(k) === p && ref(k).paricao === atual);
    estado.prefs.chave = mesma ?? estado.chaves.find(k => prefixo(k) === p);
    montarParicoes();
    if (temExemplo()) trocarExemplo();
    atualizar();
  });
  $('#sel-paricao').addEventListener('change', () => {
    estado.prefs.chave = $('#sel-paricao').value;
    if (temExemplo()) trocarExemplo();
    atualizar();
  });
  $('#sel-unidade').addEventListener('change', () => {
    estado.prefs.unidade = $('#sel-unidade').value;
    $('#in-unidade').value = estado.prefs.unidade;
    $('#imp-unidade').value = estado.prefs.unidade;
    atualizar();
  });
  $('#sel-animal').addEventListener('change', () => { estado.prefs.animal = $('#sel-animal').value; atualizar(); });

  $('#form-registro').addEventListener('submit', adicionarManual);
  $('#in-arquivo').addEventListener('change', lerArquivo);
  $('#btn-importar').addEventListener('click', importar);
  $('#mapa-colunas select[data-campo="producao"]').addEventListener('change', atualizarUnidadeImp);
  $('#btn-exemplo').addEventListener('click', carregarExemplo);
  $('#btn-exemplo-2').addEventListener('click', carregarExemplo);
  $('#boas-vindas').addEventListener('click', e => {
    const b = e.target.closest('[data-escolha]');
    if (e.target === e.currentTarget) { e.currentTarget.close(); return; }   // clique fora da caixa
    if (!b) return;
    $('#boas-vindas').close();
    if (b.dataset.escolha === 'exemplo') carregarExemplo();
    else { irPara('lancar'); $('#in-animal').focus(); }
  });
  $('#btn-sair-exemplo').addEventListener('click', () => {
    estado.registros = estado.registros.filter(r => !r.exemplo);
    atualizar();
  });
  $('#btn-meus-dados').addEventListener('click', () => {
    estado.registros = estado.registros.filter(r => !r.exemplo);
    irPara('lancar');
    atualizar();
    $('#in-animal').focus();
  });
  $('#btn-limpar').addEventListener('click', () => {
    if (!estado.registros.length || !confirm('Apagar todos os lançamentos deste navegador?')) return;
    estado.registros = [];
    estado.prefs.animal = '';
    atualizar();
  });
  $('#btn-exportar').addEventListener('click', exportarCSV);
  $('#tab-registros').addEventListener('click', e => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    estado.registros = estado.registros.filter(r => r.id !== b.dataset.id);
    atualizar();
  });
  $('#tab-rebanho').addEventListener('click', e => {
    const tr = e.target.closest('tr[data-animal]');
    if (!tr) return;
    estado.prefs.animal = tr.dataset.animal;
    irPara('carta');
    atualizar();
  });
}

function irPara(aba) {
  $$('.abas button').forEach(b => b.classList.toggle('ativa', b.dataset.aba === aba));
  $$('.aba').forEach(s => { s.hidden = s.id !== 'aba-' + aba; });
  if (aba === 'carta' && estado.grafico) estado.grafico.resize();
}

// ---------- cálculo ----------
function avaliar(r) {
  const chave = refEfetiva(estado.prefs.chave, r.paricao, estado.chaves);
  const rf = ref(chave);
  const c = centil(rf, r.dim, converter(r.y, r.unidade, rf.unidade));
  return { ...r, chave, c, classe: classe(c.p, c.status) };
}

function ultimasPorAnimal(avaliados) {
  const m = new Map();
  for (const r of avaliados) {
    const a = m.get(r.animal);
    if (!a) m.set(r.animal, { ultimo: r, n: 1 });
    else { a.n++; if (r.dim >= a.ultimo.dim) a.ultimo = r; }
  }
  return [...m.entries()].map(([animal, v]) => ({ animal, ...v }))
    .sort((a, b) => (a.ultimo.c.p ?? (a.ultimo.c.status === 'abaixo' ? -1 : 101)) - (b.ultimo.c.p ?? (b.ultimo.c.status === 'abaixo' ? -1 : 101)));
}

// ---------- renderização ----------
function atualizar() {
  armazenamento.salvar(estado);
  const avaliados = estado.registros.map(avaliar);
  infoRef();
  seletorAnimais();
  grafico(avaliados);
  tabelaRegistros(avaliados);
  tabelaRebanho(avaliados);
  $('#faixa-exemplo').hidden = !temExemplo();
}

function infoRef() {
  const r = ref();
  const u = estado.prefs.unidade;
  $('#info-ref').innerHTML = `Modelo <strong>${r.familia}</strong> · ${r.vacas.toLocaleString('pt-BR')} vacas · ${r.registros.toLocaleString('pt-BR')} registros · DEL 1 a ${r.dim.length}` +
    (r.unidade !== u ? ` · curva original em ${r.unidade}, convertida (1 L = 1,032 kg)` : '');
  $('#titulo-grafico').textContent = nomeRef(r);
}

function seletorAnimais() {
  const animais = [...new Set(estado.registros.map(r => r.animal))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  if (estado.prefs.animal && !animais.includes(estado.prefs.animal)) estado.prefs.animal = '';
  $('#sel-animal').innerHTML = '<option value="">— nenhum —</option>' + animais.map(a => `<option>${esc(a)}</option>`).join('');
  $('#sel-animal').value = estado.prefs.animal;
  $('#lista-animais').innerHTML = animais.map(a => `<option value="${esc(a)}">`).join('');
}

function grafico(avaliados) {
  const r = ref();
  const u = estado.prefs.unidade;
  const conv = v => converter(v, r.unidade, u);
  const f = faixas(r);
  const serie = p => f.dim.map((d, i) => ({ x: d, y: conv(f.c[p][i]) }));
  const verde = a => `rgba(46,91,69,${a})`;
  const banda = (p, fill, cor) => ({
    data: serie(p), borderWidth: 0.8, borderColor: verde(0.45), pointRadius: 0, fill, backgroundColor: cor, label: 'C' + p,
  });

  const visiveis = avaliados.filter(a => a.chave === estado.prefs.chave);
  const outros = avaliados.length - visiveis.length;
  const pontos = visiveis.map(a => ({ x: a.dim, y: converter(a.y, a.unidade, u), a }));
  const sel = estado.prefs.animal;
  const trilha = pontos.filter(p => p.a.animal === sel).sort((p, q) => p.x - q.x);

  const datasets = [
    banda(5, false), banda(95, 0, verde(0.10)),
    banda(10, false), banda(90, 2, verde(0.11)),
    banda(25, false), banda(75, 4, verde(0.14)),
    { data: serie(50), borderColor: '#1f4232', borderWidth: 2.2, pointRadius: 0, fill: false, label: 'C50' },
    {
      type: 'scatter', label: 'vacas', data: pontos,
      pointBackgroundColor: pontos.map(p => sel && p.a.animal !== sel ? 'rgba(150,160,155,.35)' : COR[p.a.classe]),
      pointBorderColor: '#fffefb', pointBorderWidth: 0.8,
      pointRadius: pontos.length > 1500 ? 2 : 3.5, pointHoverRadius: 6,
    },
    {
      label: 'trilha', data: trilha, borderColor: '#1d2b24', borderWidth: 1.5, pointRadius: 0, fill: false, tension: 0.2,
    },
  ];

  const yMax = Math.ceil(Math.max(...serie(95).map(p => p.y), ...pontos.map(p => p.y), 0) / 5) * 5 + 5;
  if (estado.grafico) {
    estado.grafico.data.datasets = datasets;
    estado.grafico.options.scales.y.title.text = `Produção (${u}/dia)`;
    estado.grafico.options.scales.x.max = r.dim.length;
    estado.grafico.options.scales.y.max = yMax;
    estado.grafico.update('none');
  } else {
    Chart.defaults.font.family = '"Source Sans 3", system-ui, sans-serif';
    Chart.defaults.font.size = 12;
    Chart.defaults.color = TINTA3;
    estado.grafico = new Chart($('#grafico'), {
      plugins: [rotulosCentis],
      type: 'line',
      data: { datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { right: 30, top: 4 } },
        interaction: { mode: 'nearest', intersect: true },
        plugins: {
          legend: { display: false },
          tooltip: {
            filter: it => it.dataset.label === 'vacas',
            callbacks: {
              title: its => `Vaca ${its[0].raw.a.animal}`,
              label: it => {
                const a = it.raw.a;
                return [`DEL ${fmt(a.dim, 0)} · ${fmt(it.raw.y)} ${estado.prefs.unidade}`, `Centil: ${a.c.rotulo} (${SITUACAO[a.classe]})`];
              },
            },
          },
        },
        scales: {
          x: {
            type: 'linear', min: 0, max: r.dim.length,
            title: { display: true, text: 'Dias em lactação (DEL)', color: TINTA, font: { size: 13 } },
            grid: { color: FIO }, border: { color: TINTA }, ticks: { stepSize: 50 },
          },
          y: {
            min: 0, max: yMax,
            title: { display: true, text: `Produção (${u}/dia)`, color: TINTA, font: { size: 13 } },
            grid: { color: FIO }, border: { color: TINTA },
          },
        },
        onClick: (e, els) => {
          const el = els.find(x => estado.grafico.data.datasets[x.datasetIndex].label === 'vacas');
          if (!el) return;
          const a = estado.grafico.data.datasets[el.datasetIndex].data[el.index].a;
          estado.prefs.animal = estado.prefs.animal === a.animal ? '' : a.animal;
          atualizar();
        },
      },
    });
  }

  $('#vazio-carta').hidden = estado.registros.length > 0;
  const av = $('#aviso-outros');
  av.hidden = outros === 0;
  av.textContent = outros ? `${outros} medição(ões) de outras parições não aparecem nesta carta — escolha a parição correspondente para vê-las.` : '';
}

function tabelaRegistros(avaliados) {
  $('#n-registros').textContent = avaliados.length.toLocaleString('pt-BR');
  const u = estado.prefs.unidade;
  const LIM = 500;
  const linhas = avaliados.slice(-LIM).reverse().map(a => `<tr>
    <td>${esc(a.animal)}</td><td>${a.paricao ?? '—'}</td><td class="num">${fmt(a.dim, 0)}</td>
    <td class="num">${fmt(converter(a.y, a.unidade, u))} ${u}</td>
    <td class="num">${a.c.status === 'fora' ? '—' : a.c.rotulo}</td>
    <td><span class="ponto ${a.classe}"></span><span class="situacao ${a.classe}">${SITUACAO[a.classe]}</span></td>
    <td><button class="x" data-id="${a.id}" title="Excluir">✕</button></td></tr>`).join('');
  $('#tab-registros').innerHTML = avaliados.length
    ? `<thead><tr><th>Animal</th><th>Parição</th><th class="num">DEL</th><th class="num">Produção</th><th class="num">Centil</th><th>Situação</th><th></th></tr></thead><tbody>${linhas}</tbody>` +
      (avaliados.length > LIM ? `<caption class="nota">Mostrando os ${LIM} lançamentos mais recentes.</caption>` : '')
    : '<tbody><tr><td class="nota">Nenhum lançamento.</td></tr></tbody>';
}

function tabelaRebanho(avaliados) {
  const u = estado.prefs.unidade;
  const vacas = ultimasPorAnimal(avaliados);
  const conta = k => vacas.filter(v => v.ultimo.classe === k).length;
  const forte = conta('alerta-forte'), alerta = conta('alerta'), dest = conta('destaque');
  $('#resumo').innerHTML = `
    <div class="kpi"><div class="v">${vacas.length}</div><div class="r">vacas acompanhadas</div></div>
    <div class="kpi alerta-forte"><div class="v">${forte}</div><div class="r">abaixo do C5</div></div>
    <div class="kpi alerta"><div class="v">${alerta}</div><div class="r">entre C5 e C10</div></div>
    <div class="kpi destaque"><div class="v">${dest}</div><div class="r">acima do C90</div></div>`;
  const pil = $('#contador-alerta');
  pil.hidden = forte + alerta === 0;
  pil.textContent = forte + alerta;

  $('#tab-rebanho').innerHTML = vacas.length ? `<thead><tr><th>Animal</th><th>Referência</th><th class="num">DEL</th><th class="num">Produção</th><th class="num">Centil</th><th>Situação</th><th class="num">Medições</th></tr></thead><tbody>` +
    vacas.map(({ animal, ultimo: a, n }) => `<tr class="clicavel" data-animal="${esc(animal)}" title="Ver na carta">
      <td><strong>${esc(animal)}</strong></td><td>${esc(ref(a.chave).paricao === 'Todas' ? 'todas as parições' : 'parição ' + ref(a.chave).paricao)}</td>
      <td class="num">${fmt(a.dim, 0)}</td><td class="num">${fmt(converter(a.y, a.unidade, u))} ${u}</td>
      <td class="num">${a.c.status === 'fora' ? '—' : a.c.rotulo}</td>
      <td><span class="ponto ${a.classe}"></span><span class="situacao ${a.classe}">${SITUACAO[a.classe]}</span></td>
      <td class="num">${n}</td></tr>`).join('') + '</tbody>'
    : '<tbody><tr><td class="nota">Nenhuma vaca lançada.</td></tr></tbody>';
}


// ---------- entrada de dados ----------
const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function adicionarManual(e) {
  e.preventDefault();
  const animal = $('#in-animal').value.trim();
  const dim = lerNumero($('#in-dim').value);
  const y = lerNumero($('#in-y').value);
  const ret = $('#retorno-form');
  if (!animal || !Number.isFinite(dim) || dim < 0 || !Number.isFinite(y) || y <= 0) {
    ret.className = 'retorno erro';
    ret.textContent = 'Confira: animal preenchido, DEL e produção numéricos e positivos.';
    return;
  }
  const r = { id: novoId(), animal, dim, y, unidade: $('#in-unidade').value, paricao: normalizarParicao($('#in-paricao').value) };
  estado.registros.push(r);
  atualizar();
  const a = avaliar(r);
  ret.className = 'retorno ok';
  ret.textContent = a.c.status === 'fora'
    ? `${animal}, DEL ${fmt(dim, 0)}: fora do intervalo da referência (DEL 1 a ${ref(a.chave).dim.length}).`
    : `${animal}, DEL ${fmt(dim, 0)}: centil ${a.c.rotulo} — ${SITUACAO[a.classe]}.`;
  $('#in-dim').value = ''; $('#in-y').value = '';
  $('#in-dim').focus();
}

function separarCSV(texto) {
  const prim = texto.split(/\r?\n/)[0] ?? '';
  const sep = [';', '\t', ','].sort((a, b) => prim.split(b).length - prim.split(a).length)[0];
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some(c => c !== '')) linhas.push(linha);
      linha = [];
    } else campo += ch;
  }
  linha.push(campo);
  if (linha.some(c => c !== '')) linhas.push(linha);
  return linhas;
}

async function lerArquivo() {
  const arq = $('#in-arquivo').files[0];
  const ret = $('#retorno-imp');
  ret.textContent = '';
  if (!arq) return;
  try {
    let linhas;
    if (/\.(csv|txt)$/i.test(arq.name)) {
      linhas = separarCSV(decodificarTexto(await arq.arrayBuffer()));
    } else {
      const wb = XLSX.read(await arq.arrayBuffer(), { type: 'array' });
      linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    }
    if (linhas.length < 2) throw new Error('A planilha precisa de um cabeçalho e pelo menos uma linha de dados.');
    const cab = linhas[0].map(c => String(c).trim());
    estado.importacao = { cab, dados: linhas.slice(1) };
    const det = detectarColunas(cab);
    $$('#mapa-colunas select[data-campo]').forEach(s => {
      const opc = s.dataset.campo === 'paricao' ? '<option value="">— não tem (usar a parição escolhida) —</option>' : '<option value="">— escolha —</option>';
      s.innerHTML = opc + cab.map((c, i) => `<option value="${i}">${esc(c || 'coluna ' + (i + 1))}</option>`).join('');
      s.value = det[s.dataset.campo] ?? '';
    });
    atualizarUnidadeImp();
    $('#previa').innerHTML = `<thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>` +
      linhas.slice(1, 6).map(l => `<tr>${cab.map((_, i) => `<td>${esc(l[i] ?? '')}</td>`).join('')}</tr>`).join('') + '</tbody>';
    $('#mapa-colunas').hidden = false;
    ret.className = 'retorno ok';
    ret.textContent = `${(linhas.length - 1).toLocaleString('pt-BR')} linhas lidas. Confira as colunas e clique em Importar.`;
  } catch (err) {
    $('#mapa-colunas').hidden = true;
    ret.className = 'retorno erro';
    ret.textContent = 'Não consegui ler o arquivo: ' + err.message;
  }
}

function atualizarUnidadeImp() {
  const s = $('#mapa-colunas select[data-campo="producao"]');
  const u = s.value === '' ? null : unidadeDoCabecalho(estado.importacao.cab[Number(s.value)]);
  $('#imp-unidade').value = u ?? estado.prefs.unidade;
}

function importar() {
  const imp = estado.importacao;
  if (!imp) return;
  const col = {};
  $$('#mapa-colunas select[data-campo]').forEach(s => { col[s.dataset.campo] = s.value === '' ? null : Number(s.value); });
  const ret = $('#retorno-imp');
  if (col.animal == null || col.dim == null || col.producao == null) {
    ret.className = 'retorno erro';
    ret.textContent = 'Escolha as colunas de animal, DEL e produção.';
    return;
  }
  const unidade = $('#imp-unidade').value;
  let ok = 0, ruins = 0;
  for (const l of imp.dados) {
    const animal = String(l[col.animal] ?? '').trim();
    const dim = lerNumero(l[col.dim]);
    const y = lerNumero(l[col.producao]);
    if (!animal || !Number.isFinite(dim) || dim < 0 || !Number.isFinite(y) || y <= 0) { ruins++; continue; }
    estado.registros.push({ id: novoId(), animal, dim, y, unidade, paricao: col.paricao == null ? null : normalizarParicao(l[col.paricao]) });
    ok++;
  }
  atualizar();
  ret.className = ok ? 'retorno ok' : 'retorno erro';
  ret.textContent = `${ok.toLocaleString('pt-BR')} medição(ões) importada(s)` + (ruins ? `; ${ruins.toLocaleString('pt-BR')} linha(s) ignorada(s) (animal vazio ou DEL/produção inválidos).` : '.');
  $('#mapa-colunas').hidden = true;
  $('#in-arquivo').value = '';
  estado.importacao = null;
}

// Rebanho de exemplo simulado a partir da própria carta (nenhum dado real), marcado com exemplo: true.
function gerarExemplo() {
  let s = 20261211;
  const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const r = ref();
  const dmax = r.dim.length;
  const vacas = [
    { nome: 'Mimosa', z: 1.3 }, { nome: 'Estrela', z: 0.4 }, { nome: 'Malhada', z: -0.2 },
    { nome: 'Pintada', z: -1.35 }, { nome: 'Boneca', z: 0.8 }, { nome: 'Serena', z: 0.1, queda: true },
  ];
  const novos = [];
  for (const v of vacas) {
    const ini = 3 + Math.floor(rnd() * 15);
    const fim = Math.min(dmax, 120 + Math.floor(rnd() * 160));
    let e = 0;
    for (let d = ini; d <= fim; d += 2) {
      e = 0.75 * e + 0.3 * normal();
      const queda = v.queda && d > 100 ? -Math.min(2.4, (d - 100) / 25) : 0;
      const y = quantil(r, d, 100 * pnorm(v.z + queda + e));
      novos.push({ id: novoId(), animal: v.nome + ' (exemplo)', dim: d, y: Math.round(y * 10) / 10, unidade: r.unidade, paricao: null, exemplo: true });
    }
  }
  return novos;
}

const temExemplo = () => estado.registros.some(x => x.exemplo);
function trocarExemplo() {
  estado.registros = estado.registros.filter(x => !x.exemplo).concat(gerarExemplo());
}

function carregarExemplo() {
  trocarExemplo();
  estado.prefs.animal = 'Serena (exemplo)';
  irPara('carta');
  atualizar();
}

function exportarCSV() {
  const u = estado.prefs.unidade;
  const num = (v, d) => Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '';
  const linhas = [['animal', 'paricao', 'DEL', `producao_${u}`, 'referencia', 'centil', 'situacao']];
  for (const a of estado.registros.map(avaliar)) {
    linhas.push([a.animal, a.paricao ?? '', num(a.dim, 0), num(converter(a.y, a.unidade, u), 2), nomeRef(ref(a.chave)), a.c.p == null ? a.c.rotulo : num(a.c.p, 1), SITUACAO[a.classe]]);
  }
  const csv = '﻿' + linhas.map(l => l.map(c => /[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'cartas-lactacao-rebanho.csv' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

iniciar().catch(err => {
  document.querySelector('main').innerHTML = `<div class="cartao"><p class="retorno erro">Erro ao carregar as cartas: ${esc(err.message)}</p></div>`;
});
