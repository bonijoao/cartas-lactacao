# Cartas de Lactação

Protótipo gratuito de **cartas de referência por centis** para a produção diária de leite ao longo dos dias em lactação (DEL). O produtor lança a produção das vacas (à mão ou por planilha CSV/Excel) e vê em que centil cada uma está em relação a um rebanho de referência. Vacas abaixo do C10 e do C5 aparecem em alerta.

**Acesse:** https://bonijoao.github.io/cartas-lactacao/

## Como funciona

As curvas vêm de modelos GAMLSS (média, dispersão, assimetria e curtose suavizadas por P-splines em função do DEL), com a distribuição escolhida por AIC para cada rebanho e parição. O site traz apenas a grade de quantis desses modelos (`data/cartas.json`); nenhum registro individual dos rebanhos é publicado. Os dados lançados pelo usuário ficam somente no navegador dele.

Tudo roda no navegador, sem servidor: HTML, CSS e JavaScript, com [Chart.js](https://www.chartjs.org/) e [SheetJS](https://sheetjs.com/) incluídos em `vendor/`.

## Bases de referência

- Palmital/UFLA (Lavras-MG): rebanho Holandês em ordenha robotizada.
- Chipre: fazenda comercial, Zenodo, doi:10.5281/zenodo.20068277 (CC BY 4.0).
- República Tcheca: primíparas Holandesas, Mendeley Data, doi:10.17632/j42n4x723g.2 (CC BY 4.0).

## Aviso

Protótipo de pesquisa, **ainda não validado**. Não use para decisões de manejo.

## Testes

```
node --test test/nucleo.test.js
```

## Equipe

João Paulo Bonifácio, Pedro Mambelli Fernandes e Luiz Ricardo Nakamura — Universidade Federal de Lavras (UFLA).
