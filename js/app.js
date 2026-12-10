import {
  centil, faixas, converter, lerNumero, detectarColunas, classe, quantil, pnorm,
  normalizarParicao, refEfetiva, unidadeDoCabecalho, decodificarTexto,
} from './nucleo.js';
import * as armazenamento from './armazenamento.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SUFIXO_EX = ' (exemplo)';
const nomeVaca = a => String(a).endsWith(SUFIXO_EX) ? a.slice(0, -SUFIXO_EX.length) : a;
const nomeUnid = u => u === 'L' ? 'litros' : 'kg';

const SITUACAO = {
  'alerta-forte': 'Muito abaixo', alerta: 'Abaixo', normal: 'Dentro do esperado', destaque: 'Acima', fora: 'Fora da curva',
};
const COR = { 'alerta-forte': '#b3412f', alerta: '#c08414', normal: '#3b6e57', destaque: '#2f5d8a', fora: '#a9a293' };
const TINTA = '#1f2420', TINTA3 = '#5e665f', FIO = '#e6e2d8';
const COR_OUTROS = ['#8a5d08', '#2f5d8a'];

// Rótulo de cada curva na ponta direita, como nas curvas de crescimento impressas.
const rotulosCurvas = {
  id: 'rotulosCurvas',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.textBaseline = 'middle';
    const rot = [];
    chart.data.datasets.forEach((ds, i) => {
      if (!ds.rotulo) return;
      const pts = chart.getDatasetMeta(i).data;
      const ult = pts[pts.length - 1];
      if (!ult || ult.y < chartArea.top || ult.y > chartArea.bottom) return;
      rot.push({ ds, y: ult.y, x: ult.x < chartArea.right - 4 ? ult.x + 5 : chartArea.right + 6 });
    });
    // afasta rótulos que se encostam (mín. 12 px), de cima para baixo
    rot.sort((a, b) => a.y - b.y);
    for (let i = 1; i < rot.length; i++) if (rot[i].y - rot[i - 1].y < 12) rot[i].y = rot[i - 1].y + 12;
    for (const { ds, x, y } of rot) {
      ctx.font = `${ds.rotuloForte ? 700 : 600} 11px "Source Sans 3", system-ui, sans-serif`;
      ctx.fillStyle = ds.rotuloCor ?? TINTA3;
      ctx.fillText(ds.rotulo, x, y);
    }
    ctx.restore();
  },
};

const estado = { cartas: null, chaves: [], registros: [], prefs: {}, grafico: null, importacao: null, desfazer: null };

// ---------- inicialização ----------
async function iniciar() {
  const resp = await fetch('data/cartas.json');
  if (!resp.ok) throw new Error(`não foi possível baixar as curvas (HTTP ${resp.status}). Abra o site por um endereço http(s), não como arquivo local.`);
  estado.cartas = await resp.json();
  for (const r of Object.values(estado.cartas.refs)) r.probs = estado.cartas.probs;
  estado.chaves = Object.keys(estado.cartas.refs);

  const salvo = armazenamento.carregar();
  estado.registros = salvo.registros;
  estado.prefs = Object.assign({ chave: 'PAL_todas', unidade: null, animal: '', outros: false }, salvo.prefs);
  if (!estado.cartas.refs[estado.prefs.chave]) estado.prefs.chave = 'PAL_todas';
  if (!estado.prefs.unidade) estado.prefs.unidade = ref().unidade;

  montarSeletores();
  ligarEventos();
  atualizar();
  if (!estado.registros.some(r => !r.exemplo)) $('#boas-vindas').showModal();
}

const ref = (k = estado.prefs.chave) => estado.cartas.refs[k];
const nomeCria = p => p === 'Todas' ? 'todas as crias' : p.endsWith('+') ? `${parseInt(p, 10)}ª cria ou mais` : `${p}ª cria`;
const nomeRef = r => `${r.rebanho}, ${nomeCria(r.paricao)}`;
const prefixo = k => k.split('_')[0];

function montarSeletores() {
  const rebanhos = [...new Map(estado.chaves.map(k => [prefixo(k), ref(k).rebanho])).entries()];
  $('#sel-rebanho').innerHTML = rebanhos.map(([p, nome]) => `<option value="${p}">${esc(nome)}</option>`).join('');
  $('#sel-rebanho').value = prefixo(estado.prefs.chave);
  montarParicoes();
  $('#sel-unidade').value = estado.prefs.unidade;
  $('#in-unidade').value = estado.prefs.unidade;
  $('#imp-unidade').value = estado.prefs.unidade;
  $('#chk-outros').checked = !!estado.prefs.outros;
}

function montarParicoes() {
  const p = $('#sel-rebanho').value;
  const chaves = estado.chaves.filter(k => prefixo(k) === p);
  $('#sel-paricao').innerHTML = chaves.map(k => {
    const t = nomeCria(ref(k).paricao);
    return `<option value="${k}">${t[0].toUpperCase() + t.slice(1)}</option>`;
  }).join('');
  $('#sel-paricao').value = chaves.includes(estado.prefs.chave) ? estado.prefs.chave : chaves[0];
  estado.prefs.chave = $('#sel-paricao').value;
}

function seguir(animal) {
  estado.prefs.animal = animal;
  irPara('carta');
  atualizar();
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
  $('#chk-outros').addEventListener('change', () => { estado.prefs.outros = $('#chk-outros').checked; atualizar(); });
  $('#frase').addEventListener('click', e => {
    const b = e.target.closest('button[data-animal]');
    if (b) seguir(estado.prefs.animal === b.dataset.animal ? '' : b.dataset.animal);
  });

  $('#form-registro').addEventListener('submit', adicionarManual);
  $$('#form-registro input').forEach(i => i.addEventListener('input', () => i.removeAttribute('aria-invalid')));
  $('#in-arquivo').addEventListener('change', lerArquivo);
  $('#btn-importar').addEventListener('click', importar);
  $('#mapa-colunas select[data-campo="producao"]').addEventListener('change', atualizarUnidadeImp);
  $('#btn-exemplo').addEventListener('click', carregarExemplo);
  $('#btn-exemplo-2').addEventListener('click', carregarExemplo);
  $('#btn-ajuda').addEventListener('click', () => $('#boas-vindas').showModal());
  $('#boas-vindas').addEventListener('click', e => {
    const b = e.target.closest('[data-escolha]');
    if (e.target === e.currentTarget) { e.currentTarget.close(); return; }   // clique fora da caixa
    if (!b) return;
    $('#boas-vindas').close();
    if (b.dataset.escolha === 'exemplo') carregarExemplo();
    else usarMeusDados();
  });
  $('#btn-sair-exemplo').addEventListener('click', () => {
    estado.registros = estado.registros.filter(r => !r.exemplo);
    atualizar();
  });
  $('#btn-meus-dados').addEventListener('click', usarMeusDados);
  $('#btn-limpar').addEventListener('click', () => {
    if (!estado.registros.length || !confirm('Apagar todos os lançamentos deste navegador? Isso não tem volta.')) return;
    estado.registros = [];
    estado.prefs.animal = '';
    atualizar();
  });
  $('#btn-exportar').addEventListener('click', exportarCSV);
  $('#tab-registros').addEventListener('click', e => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const i = estado.registros.findIndex(r => r.id === b.dataset.id);
    if (i < 0) return;
    const [r] = estado.registros.splice(i, 1);
    atualizar();
    avisar(`Apagado: ${nomeVaca(r.animal)}, DEL ${fmt(r.dim, 0)}.`, () => { estado.registros.splice(i, 0, r); atualizar(); });
  });
  $('#btn-desfazer').addEventListener('click', () => {
    const f = estado.desfazer;
    esconderAviso();
    if (f) f();
  });
  const abrirVaca = e => {
    const tr = e.target.closest('tr[data-animal]');
    if (!tr || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    seguir(tr.dataset.animal);
  };
  $('#tab-rebanho').addEventListener('click', abrirVaca);
  $('#tab-rebanho').addEventListener('keydown', abrirVaca);
}

function usarMeusDados() {
  estado.registros = estado.registros.filter(r => !r.exemplo);
  irPara('lancar');
  atualizar();
  $('#in-animal').focus();
}

let timerAviso = null;
function avisar(texto, desfazer) {
  estado.desfazer = desfazer;
  $('#aviso-texto').textContent = texto;
  $('#aviso').hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(esconderAviso, 7000);
}
function esconderAviso() {
  $('#aviso').hidden = true;
  estado.desfazer = null;
}

function irPara(aba) {
  $$('.abas button').forEach(b => {
    const ativa = b.dataset.aba === aba;
    b.classList.toggle('ativa', ativa);
    b.setAttribute('aria-selected', String(ativa));
  });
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

const ordemP = c => c.p ?? (c.status === 'abaixo' ? -1 : c.status === 'acima' ? 101 : 200);
function ultimasPorAnimal(avaliados) {
  const m = new Map();
  for (const r of avaliados) {
    const a = m.get(r.animal);
    if (!a) m.set(r.animal, { ultimo: r, n: 1 });
    else { a.n++; if (r.dim >= a.ultimo.dim) a.ultimo = r; }
  }
  return [...m.entries()].map(([animal, v]) => ({ animal, ...v }))
    .sort((a, b) => ordemP(a.ultimo.c) - ordemP(b.ultimo.c));
}
const rotuloCentil = c => c.status === 'fora' ? '—' : c.rotulo;

// ---------- renderização ----------
function atualizar() {
  armazenamento.salvar(estado);
  const avaliados = estado.registros.map(avaliar);
  infoRef();
  seletorAnimais();
  grafico(avaliados);
  frase(avaliados);
  tabelaRegistros(avaliados);
  tabelaRebanho(avaliados);
  $('#faixa-exemplo').hidden = !temExemplo();
}

function infoRef() {
  const r = ref();
  const u = estado.prefs.unidade;
  $('#info-ref').textContent = `Referência: ${r.vacas.toLocaleString('pt-BR')} vacas e ${r.registros.toLocaleString('pt-BR')} pesagens, do 1º ao ${r.dim.length}º dia de lactação (modelo GAMLSS ${r.familia}).` +
    (r.unidade !== u ? ` A curva original está em ${nomeUnid(r.unidade)}; convertida com 1 litro = 1,032 kg.` : '');
  $('#titulo-grafico').textContent = nomeRef(r);
  $('#ref-rebanho').textContent = `Comparando com ${nomeRef(r)}. A situação é a da última pesagem de cada vaca.`;
}

function seletorAnimais() {
  const animais = [...new Set(estado.registros.map(r => r.animal))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  if (estado.prefs.animal && !animais.includes(estado.prefs.animal)) estado.prefs.animal = '';
  $('#sel-animal').innerHTML = '<option value="">nenhuma</option>' + animais.map(a => `<option value="${esc(a)}">${esc(nomeVaca(a))}</option>`).join('');
  $('#sel-animal').value = estado.prefs.animal;
  $('#lista-animais').innerHTML = animais.filter(a => !a.endsWith(SUFIXO_EX)).map(a => `<option value="${esc(a)}">`).join('');
}

// Frase-resumo acima do gráfico: quem precisa de atenção, com o nome clicável.
function frase(avaliados) {
  const el = $('#frase');
  const vacas = ultimasPorAnimal(avaliados.filter(a => a.chave === estado.prefs.chave));
  if (!vacas.length) { el.hidden = true; return; }
  const nomes = lista => {
    const b = lista.slice(0, 5).map(v => `<button class="nome" data-animal="${esc(v.animal)}">${esc(nomeVaca(v.animal))}</button>`);
    if (lista.length > 5) b.push(`mais ${lista.length - 5}`);
    return b.length > 1 ? b.slice(0, -1).join(', ') + ' e ' + b[b.length - 1] : b[0];
  };
  const de = k => vacas.filter(v => v.ultimo.classe === k);
  const forte = de('alerta-forte'), baixo = de('alerta'), acima = de('destaque');
  const n = vacas.length;
  const partes = [`${n === 1 ? '1 vaca' : n + ' vacas'} na última pesagem.`];
  if (forte.length) partes.push(`<span class="t-alerta-forte">Muito abaixo do esperado:</span> ${nomes(forte)}.`);
  if (baixo.length) partes.push(`<span class="t-alerta">Abaixo:</span> ${nomes(baixo)}.`);
  if (!forte.length && !baixo.length) partes.push('Nenhuma abaixo do esperado.');
  if (acima.length) partes.push(`<span class="t-destaque">Acima:</span> ${nomes(acima)}.`);
  el.innerHTML = partes.join(' ');
  el.hidden = false;
}

// C50 dos outros rebanhos com a mesma cria (ou "todas"), para comparar os rebanhos entre si.
function medianasOutros() {
  const atual = ref();
  return estado.chaves
    .filter(k => prefixo(k) !== prefixo(estado.prefs.chave))
    .map(k => ref(k))
    .filter(r => r.paricao === atual.paricao)
    .map((r, i) => ({ r, cor: COR_OUTROS[i % COR_OUTROS.length] }));
}

function grafico(avaliados) {
  const r = ref();
  const u = estado.prefs.unidade;
  const conv = (v, de = r.unidade) => converter(v, de, u);
  const f = faixas(r);
  const serie = p => f.dim.map((d, i) => ({ x: d, y: conv(f.c[p][i]) }));
  const verde = a => `rgba(46,91,69,${a})`;
  const banda = (p, fill, cor) => ({
    data: serie(p), borderWidth: 0.8, borderColor: verde(0.45), pointRadius: 0, fill, backgroundColor: cor,
    label: 'C' + p, rotulo: 'C' + p,
  });

  const visiveis = avaliados.filter(a => a.chave === estado.prefs.chave);
  const outros = avaliados.length - visiveis.length;
  const pontos = visiveis.map(a => ({ x: a.dim, y: converter(a.y, a.unidade, u), a }));
  const sel = estado.prefs.animal;
  const trilha = pontos.filter(p => p.a.animal === sel).sort((p, q) => p.x - q.x);

  const extras = estado.prefs.outros ? medianasOutros().map(({ r: o, cor }) => {
    const fo = faixas(o, [50]);
    return {
      label: 'outro', data: fo.dim.map((d, i) => ({ x: d, y: conv(fo.c[50][i], o.unidade) })),
      borderColor: cor, borderWidth: 1.8, borderDash: [6, 4], pointRadius: 0, fill: false,
      rotulo: o.rebanho.replace(/ \(.*\)$/, ''), rotuloCor: cor, rotuloForte: true,
    };
  }) : [];

  const datasets = [
    banda(5, false), banda(95, 0, verde(0.10)),
    banda(10, false), banda(90, 2, verde(0.11)),
    banda(25, false), banda(75, 4, verde(0.14)),
    { data: serie(50), borderColor: '#1f4232', borderWidth: 2.4, pointRadius: 0, fill: false, label: 'C50', rotulo: 'C50', rotuloCor: TINTA, rotuloForte: true },
    ...extras,
    {
      type: 'scatter', label: 'vacas', data: pontos,
      pointBackgroundColor: pontos.map(p => sel && p.a.animal !== sel ? 'rgba(150,160,155,.35)' : COR[p.a.classe]),
      pointBorderColor: '#fffefb', pointBorderWidth: 0.8,
      pointRadius: pontos.length > 1500 ? 2 : 4, pointHoverRadius: 7,
    },
    { label: 'trilha', data: trilha, borderColor: '#1d2b24', borderWidth: 1.6, pointRadius: 0, fill: false, tension: 0.2 },
  ];

  const topo = Math.max(...serie(95).map(p => p.y), ...pontos.map(p => p.y), ...extras.flatMap(e => e.data.map(p => p.y)), 1);
  const passo = topo > 60 ? 10 : 5;
  const yMax = Math.ceil(topo * 1.04 / passo) * passo;
  const xMax = Math.max(r.dim.length, ...extras.map(e => e.data.length));
  if (estado.grafico) {
    const o = estado.grafico.options;
    estado.grafico.data.datasets = datasets;
    o.scales.y.title.text = `Produção (${nomeUnid(u)} por dia)`;
    o.scales.x.max = xMax;
    o.scales.y.max = yMax;
    o.scales.y.ticks.stepSize = passo;
    estado.grafico.update('none');
  } else {
    Chart.defaults.font.family = '"Source Sans 3", system-ui, sans-serif';
    Chart.defaults.font.size = 13;
    Chart.defaults.color = TINTA3;
    estado.grafico = new Chart($('#grafico'), {
      plugins: [rotulosCurvas],
      type: 'line',
      data: { datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { right: 62, top: 6 } },
        interaction: { mode: 'nearest', intersect: true },
        plugins: {
          legend: { display: false },
          tooltip: {
            filter: it => it.dataset.label === 'vacas',
            backgroundColor: TINTA, padding: 10, titleFont: { weight: 600, size: 14 }, bodyFont: { size: 13 },
            callbacks: {
              title: its => nomeVaca(its[0].raw.a.animal),
              label: it => {
                const a = it.raw.a;
                return [`DEL ${fmt(a.dim, 0)}: ${fmt(it.raw.y)} ${nomeUnid(estado.prefs.unidade)}`, `${SITUACAO[a.classe]} (centil ${rotuloCentil(a.c)})`];
              },
            },
          },
        },
        scales: {
          x: {
            type: 'linear', min: 0, max: xMax,
            title: { display: true, text: 'Dias de lactação (DEL)', color: TINTA, font: { size: 14 } },
            grid: { color: FIO }, border: { color: TINTA }, ticks: { stepSize: 50 },
          },
          y: {
            min: 0, max: yMax,
            title: { display: true, text: `Produção (${nomeUnid(u)} por dia)`, color: TINTA, font: { size: 14 } },
            grid: { color: FIO }, border: { color: TINTA }, ticks: { stepSize: passo },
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
  av.textContent = outros ? `${outros === 1 ? '1 pesagem de outra cria não aparece' : outros + ' pesagens de outras crias não aparecem'} neste gráfico. Troque a cria lá em cima para vê-las.` : '';
}

function celSituacao(a) {
  return `<td class="sit" data-r="Situação:"><span class="ponto ${a.classe}"></span><span class="situacao ${a.classe}">${SITUACAO[a.classe]}</span></td>`;
}

function tabelaRegistros(avaliados) {
  $('#n-registros').textContent = avaliados.length.toLocaleString('pt-BR');
  $('#btn-limpar').hidden = !avaliados.length;
  const u = estado.prefs.unidade;
  const LIM = 500;
  const linhas = avaliados.slice(-LIM).reverse().map(a => `<tr>
    <td class="cab"><strong>${esc(nomeVaca(a.animal))}</strong></td>
    <td data-r="Cria:">${a.paricao ? nomeCria(a.paricao) : '—'}</td>
    <td class="num" data-r="DEL:">${fmt(a.dim, 0)}</td>
    <td class="num" data-r="Produção:">${fmt(converter(a.y, a.unidade, u))} ${nomeUnid(u)}</td>
    <td class="num" data-r="Centil:">${rotuloCentil(a.c)}</td>
    ${celSituacao(a)}
    <td class="acao"><button class="x" data-id="${a.id}" aria-label="Apagar ${esc(nomeVaca(a.animal))}, DEL ${fmt(a.dim, 0)}" title="Apagar"><svg aria-hidden="true"><use href="#i-lixo"/></svg></button></td></tr>`).join('');
  $('#tab-registros').innerHTML = avaliados.length
    ? `<thead><tr><th>Vaca</th><th>Cria</th><th class="num">DEL</th><th class="num">Produção</th><th class="num">Centil</th><th>Situação</th><th><span class="sr">Apagar</span></th></tr></thead><tbody>${linhas}</tbody>` +
      (avaliados.length > LIM ? `<caption class="nota">Mostrando os ${LIM} lançamentos mais recentes.</caption>` : '')
    : '<tbody><tr><td class="nota">Nada lançado ainda.</td></tr></tbody>';
}

function tabelaRebanho(avaliados) {
  const u = estado.prefs.unidade;
  const vacas = ultimasPorAnimal(avaliados);
  const conta = k => vacas.filter(v => v.ultimo.classe === k).length;
  const forte = conta('alerta-forte'), alerta = conta('alerta'), dest = conta('destaque');
  const kpi = (v, r, cls) => `<div class="kpi ${cls} ${v ? 'tem' : ''}"><div class="v">${v}</div><div class="r">${r}</div></div>`;
  $('#resumo').innerHTML = kpi(vacas.length, 'vacas acompanhadas', '') + kpi(forte, 'muito abaixo', 'alerta-forte') +
    kpi(alerta, 'abaixo', 'alerta') + kpi(dest, 'acima', 'destaque');
  const pil = $('#contador-alerta');
  pil.hidden = forte + alerta === 0;
  pil.textContent = forte + alerta;
  pil.title = `${forte + alerta} vaca(s) abaixo do esperado`;

  $('#tab-rebanho').innerHTML = vacas.length ? `<thead><tr><th>Vaca</th><th>Comparada com</th><th class="num">DEL</th><th class="num">Produção</th><th class="num">Centil</th><th>Situação</th><th class="num">Pesagens</th></tr></thead><tbody>` +
    vacas.map(({ animal, ultimo: a, n }) => `<tr class="clicavel" data-animal="${esc(animal)}" tabindex="0" title="Ver a curva de ${esc(nomeVaca(animal))}">
      <td class="cab"><strong>${esc(nomeVaca(animal))}</strong></td><td class="ref" data-r="Comparada com:">${esc(nomeCria(ref(a.chave).paricao))}</td>
      <td class="num" data-r="DEL:">${fmt(a.dim, 0)}</td><td class="num" data-r="Produção:">${fmt(converter(a.y, a.unidade, u))} ${nomeUnid(u)}</td>
      <td class="num" data-r="Centil:">${rotuloCentil(a.c)}</td>
      ${celSituacao(a)}
      <td class="num" data-r="Pesagens:">${n}</td></tr>`).join('') + '</tbody>'
    : '<tbody><tr><td class="nota">Nenhuma vaca lançada ainda.</td></tr></tbody>';
}

// ---------- entrada de dados ----------
const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const limparNome = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const LIMITE_DEL = 600, LIMITE_PROD = 90;   // kg ou litros por dia

function adicionarManual(e) {
  e.preventDefault();
  const campos = { animal: $('#in-animal'), dim: $('#in-dim'), y: $('#in-y') };
  const animal = limparNome(campos.animal.value);
  const dim = lerNumero(campos.dim.value);
  const y = lerNumero(campos.y.value);
  const erros = [];
  if (!animal) erros.push(['animal', 'falta o nome ou número da vaca']);
  if (!Number.isFinite(dim) || dim < 1) erros.push(['dim', 'DEL precisa ser um número de dias (1, 2, 3…)']);
  else if (dim > LIMITE_DEL) erros.push(['dim', `DEL de ${fmt(dim, 0)} dias passa de ${LIMITE_DEL}; confira`]);
  if (!Number.isFinite(y) || y <= 0) erros.push(['y', 'a produção precisa ser um número maior que zero (ex.: 28,5)']);
  else if (y > LIMITE_PROD) erros.push(['y', `${fmt(y)} por dia é demais para uma vaca; confira a vírgula`]);
  Object.values(campos).forEach(c => c.removeAttribute('aria-invalid'));
  const ret = $('#retorno-form');
  if (erros.length) {
    erros.forEach(([k]) => campos[k].setAttribute('aria-invalid', 'true'));
    campos[erros[0][0]].focus();
    ret.className = 'retorno erro';
    ret.textContent = 'Confira: ' + erros.map(x => x[1]).join('; ') + '.';
    return;
  }
  const r = { id: novoId(), animal, dim, y, unidade: $('#in-unidade').value, paricao: normalizarParicao($('#in-paricao').value) };
  estado.registros.push(r);
  atualizar();
  const a = avaliar(r);
  ret.className = a.classe === 'alerta-forte' || a.classe === 'alerta' ? 'retorno atencao' : 'retorno ok';
  ret.textContent = a.c.status === 'fora'
    ? `${animal}, DEL ${fmt(dim, 0)}: anotado, mas a curva só vai até o DEL ${ref(a.chave).dim.length}.`
    : `${animal}, DEL ${fmt(dim, 0)}: anotado. ${SITUACAO[a.classe]} (centil ${a.c.rotulo}).`;
  campos.dim.value = ''; campos.y.value = '';
  campos.dim.focus();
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

// A biblioteca de Excel (~900 kB) só é baixada quando alguém envia um .xlsx/.ods.
let promessaXLSX = null;
function carregarXLSX() {
  if (window.XLSX) return Promise.resolve();
  promessaXLSX ??= new Promise((ok, falha) => {
    const s = Object.assign(document.createElement('script'), { src: 'vendor/xlsx.full.min.js' });
    s.onload = ok;
    s.onerror = () => { promessaXLSX = null; falha(new Error('não consegui baixar o leitor de Excel; confira a internet')); };
    document.head.append(s);
  });
  return promessaXLSX;
}

async function lerArquivo() {
  const arq = $('#in-arquivo').files[0];
  const ret = $('#retorno-imp');
  ret.textContent = '';
  if (!arq) return;
  $('.arquivo span').textContent = arq.name;
  try {
    let linhas;
    if (/\.(csv|txt)$/i.test(arq.name)) {
      linhas = separarCSV(decodificarTexto(await arq.arrayBuffer()));
    } else {
      ret.className = 'retorno';
      ret.textContent = 'Abrindo a planilha…';
      await carregarXLSX();
      const wb = XLSX.read(await arq.arrayBuffer(), { type: 'array' });
      linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    }
    if (linhas.length < 2) throw new Error('a planilha precisa de uma linha de títulos e pelo menos uma linha de dados');
    const cab = linhas[0].map(c => String(c).trim());
    estado.importacao = { cab, dados: linhas.slice(1) };
    const det = detectarColunas(cab);
    $$('#mapa-colunas select[data-campo]').forEach(s => {
      const opc = s.dataset.campo === 'paricao' ? '<option value="">não tem</option>' : '<option value="">escolha</option>';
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
    ret.textContent = 'Não consegui ler o arquivo: ' + err.message + '.';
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
    ret.textContent = 'Escolha as colunas da vaca, do DEL e da produção.';
    return;
  }
  const unidade = $('#imp-unidade').value;
  let ok = 0;
  const ruins = [];
  imp.dados.forEach((l, i) => {
    const animal = limparNome(l[col.animal]);
    const dim = lerNumero(l[col.dim]);
    const y = lerNumero(l[col.producao]);
    let motivo = null;
    if (!animal) motivo = 'sem vaca';
    else if (!Number.isFinite(dim) || dim < 1 || dim > LIMITE_DEL) motivo = `DEL "${l[col.dim]}"`;
    else if (!Number.isFinite(y) || y <= 0 || y > LIMITE_PROD) motivo = `produção "${l[col.producao]}"`;
    if (motivo) { ruins.push(`linha ${i + 2}: ${motivo}`); return; }
    estado.registros.push({ id: novoId(), animal, dim, y, unidade, paricao: col.paricao == null ? null : normalizarParicao(l[col.paricao]) });
    ok++;
  });
  atualizar();
  ret.className = !ok ? 'retorno erro' : ruins.length ? 'retorno atencao' : 'retorno ok';
  ret.innerHTML = `${ok.toLocaleString('pt-BR')} pesagem(ns) importada(s).` + (ruins.length
    ? ` ${ruins.length.toLocaleString('pt-BR')} linha(s) ficaram de fora:<ul>${ruins.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}${ruins.length > 8 ? `<li>e mais ${ruins.length - 8}</li>` : ''}</ul>`
    : '');
  $('#mapa-colunas').hidden = true;
  $('#in-arquivo').value = '';
  $('.arquivo span').textContent = 'Escolher outro arquivo…';
  estado.importacao = null;
}

// Rebanho de exemplo simulado a partir da própria curva (nenhum dado real), marcado com exemplo: true.
// Serena começa no meio e cai aos poucos até perto do C3, como uma vaca com problema que vai se instalando.
function gerarExemplo() {
  let s = 20261211;
  const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const r = ref();
  const dmax = r.dim.length;
  const vacas = [
    { nome: 'Mimosa', z: 1.45 }, { nome: 'Estrela', z: 0.4 }, { nome: 'Malhada', z: -0.2 },
    { nome: 'Pintada', z: -1.4 }, { nome: 'Boneca', z: 0.8 }, { nome: 'Serena', z: 0.15, queda: true },
  ];
  const novos = [];
  for (const v of vacas) {
    const ini = 3 + Math.floor(rnd() * 15);
    const fim = Math.min(dmax - 1, v.queda ? 236 : 120 + Math.floor(rnd() * 160));
    let e = 0;
    for (let d = ini; d <= fim; d += 2) {
      e = v.queda ? 0.6 * e + 0.15 * normal() : 0.75 * e + 0.28 * normal();
      // queda suave (curva em S) de 2,3 desvios entre o DEL 80 e o DEL 200
      const t = v.queda ? Math.min(Math.max((d - 80) / 120, 0), 1) : 0;
      const queda = -2.3 * t * t * (3 - 2 * t);
      const y = quantil(r, d, 100 * pnorm(v.z + queda + e));
      novos.push({ id: novoId(), animal: v.nome + SUFIXO_EX, dim: d, y: Math.round(y * 10) / 10, unidade: r.unidade, paricao: null, exemplo: true });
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
  estado.prefs.animal = 'Serena' + SUFIXO_EX;
  irPara('carta');
  atualizar();
}

function exportarCSV() {
  const u = estado.prefs.unidade;
  const num = (v, d) => Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '';
  const linhas = [['vaca', 'cria', 'DEL', `producao_${u}`, 'referencia', 'centil', 'situacao']];
  for (const a of estado.registros.map(avaliar)) {
    linhas.push([nomeVaca(a.animal), a.paricao ?? '', num(a.dim, 0), num(converter(a.y, a.unidade, u), 2), nomeRef(ref(a.chave)), a.c.p == null ? a.c.rotulo : num(a.c.p, 1), SITUACAO[a.classe]]);
  }
  const csv = '﻿' + linhas.map(l => l.map(c => /[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'cartas-lactacao-rebanho.csv' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

iniciar().catch(err => {
  document.querySelector('main').innerHTML = `<div class="bloco"><p class="retorno erro">Erro ao carregar as curvas: ${esc(err.message)}</p></div>`;
});
