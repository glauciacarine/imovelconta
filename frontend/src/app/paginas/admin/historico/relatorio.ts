import { Conta } from '../../../core/modelos';

/**
 * Monta o histórico (por apartamento ou por mês) a partir das contas lançadas.
 * Fica separado da tela para poder ser testado e usado também na planilha.
 */

/** Colunas de valores, na ordem da planilha de controle. A luz não entra: é só o PDF. */
export const COLUNAS = ['aluguel', 'agua', 'condominio', 'iptu', 'internet'] as const;
export type Coluna = (typeof COLUNAS)[number];

export const NOME_COLUNA: Record<Coluna, string> = {
  aluguel: 'Aluguel',
  agua: 'Água',
  condominio: 'Condomínio',
  iptu: 'IPTU',
  internet: 'Internet',
};

export interface Linha {
  rotulo: string; // o mês ("2026-12") ou o apartamento ("101")
  valores: Partial<Record<Coluna, number>>;
  total: number;
  pago: number;
  emAberto: number;
  luzId: number | null; // conta de luz do mês/apartamento, para abrir o PDF
}

export type Situacao = 'paga' | 'aberta' | 'vencida';

export interface Detalhe {
  rotulo: string; // mês ou apartamento, como na linha
  tipo: Coluna;
  conta: string; // "Aluguel", "Água"...
  vencimento: string | null;
  valor: number;
  situacao: Situacao;
  pagaEm: string | null;
}

export interface Relatorio {
  linhas: Linha[];
  colunas: Coluna[]; // só as que têm algum valor, para a tabela não ficar larga à toa
  totais: Partial<Record<Coluna, number>>;
  total: number;
  pago: number;
  emAberto: number;
  detalhes: Detalhe[];
}

/** Hoje em "AAAA-MM-DD", no horário do computador (e não em UTC). */
export function hojeIso(): string {
  const hoje = new Date();
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const dia = String(hoje.getDate()).padStart(2, '0');
  return `${hoje.getFullYear()}-${mes}-${dia}`;
}

/** Soma em centavos, para não acumular erro de arredondamento (0,1 + 0,2...). */
function somar(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}

const ordem = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/**
 * @param porApartamento true: uma linha por mês (histórico de um apartamento).
 *                       false: uma linha por apartamento (um mês).
 * @param filtro escolhe as contas e cobranças que entram.
 */
export function montarRelatorio(
  contas: readonly Conta[],
  porApartamento: boolean,
  filtro: { apartamento?: string; mes?: string; de?: string; ate?: string },
  hoje = hojeIso(),
): Relatorio {
  const dentroDoPeriodo = (referencia: string) =>
    (!filtro.mes || referencia === filtro.mes) &&
    (!filtro.de || referencia >= filtro.de) &&
    (!filtro.ate || referencia <= filtro.ate);
  const doApartamento = (numero: string | null) => !filtro.apartamento || numero === filtro.apartamento;

  const linhas = new Map<string, Linha>();
  const linha = (rotulo: string): Linha => {
    let atual = linhas.get(rotulo);
    if (!atual) {
      atual = { rotulo, valores: {}, total: 0, pago: 0, emAberto: 0, luzId: null };
      linhas.set(rotulo, atual);
    }
    return atual;
  };
  const detalhes: Detalhe[] = [];

  for (const conta of contas) {
    if (!dentroDoPeriodo(conta.referencia)) continue;

    if (conta.tipo === 'energia') {
      // Luz: não tem valor no sistema, só o PDF do apartamento
      if (!conta.apartamento_numero || !doApartamento(conta.apartamento_numero)) continue;
      linha(porApartamento ? conta.referencia : conta.apartamento_numero).luzId = conta.id;
      continue;
    }

    const coluna = conta.tipo as Coluna;
    if (!COLUNAS.includes(coluna)) continue;

    for (const cobranca of conta.cobrancas) {
      if (!doApartamento(cobranca.apartamento_numero)) continue;
      const rotulo = porApartamento ? conta.referencia : cobranca.apartamento_numero;
      const atual = linha(rotulo);
      atual.valores[coluna] = somar(atual.valores[coluna] ?? 0, cobranca.valor);
      atual.total = somar(atual.total, cobranca.valor);
      if (cobranca.paga) atual.pago = somar(atual.pago, cobranca.valor);
      else atual.emAberto = somar(atual.emAberto, cobranca.valor);

      let situacao: Situacao = 'paga';
      if (!cobranca.paga) situacao = conta.vencimento && conta.vencimento < hoje ? 'vencida' : 'aberta';
      detalhes.push({
        rotulo,
        tipo: coluna,
        conta: conta.tipo_nome,
        vencimento: conta.vencimento,
        valor: cobranca.valor,
        situacao,
        pagaEm: cobranca.paga ? cobranca.paga_em : null,
      });
    }
  }

  // Meses do mais antigo para o mais novo; apartamentos em ordem (101, 102... Cond)
  const comparar = (a: string, b: string) => ordem.compare(a, b);
  const ordenadas = [...linhas.values()].sort((a, b) => comparar(a.rotulo, b.rotulo));
  detalhes.sort((a, b) => comparar(a.rotulo, b.rotulo) || COLUNAS.indexOf(a.tipo) - COLUNAS.indexOf(b.tipo));

  const totais: Partial<Record<Coluna, number>> = {};
  for (const l of ordenadas) {
    for (const coluna of COLUNAS) {
      const valor = l.valores[coluna];
      if (valor !== undefined) totais[coluna] = somar(totais[coluna] ?? 0, valor);
    }
  }

  return {
    linhas: ordenadas,
    colunas: COLUNAS.filter((c) => totais[c] !== undefined),
    totais,
    total: ordenadas.reduce((s, l) => somar(s, l.total), 0),
    pago: ordenadas.reduce((s, l) => somar(s, l.pago), 0),
    emAberto: ordenadas.reduce((s, l) => somar(s, l.emAberto), 0),
    detalhes,
  };
}

// ---------- Planilha (CSV que abre direto no Excel) ----------

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-12" → "dez/2026". */
export function mesCurto(referencia: string): string {
  const [ano, mes] = referencia.split('-');
  return `${MESES[Number(mes) - 1] ?? mes}/${ano}`;
}

/** "2026-12-10" → "10/12/2026". */
export function dataBr(valor: string | null): string {
  if (!valor) return '';
  const [ano, mes, dia] = valor.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** 1234.5 → "1234,50": número que o Excel em português entende e soma. */
function numeroExcel(valor: number | undefined): string {
  return valor === undefined ? '' : valor.toFixed(2).replace('.', ',');
}

/** Põe aspas quando o texto tem ; ou aspas, e impede fórmulas (texto começando com = + - @). */
function celula(texto: string): string {
  let limpo = texto;
  if (/^[=+\-@]/.test(limpo)) limpo = "'" + limpo;
  return /[;"\n]/.test(limpo) ? `"${limpo.replace(/"/g, '""')}"` : limpo;
}

const NOME_SITUACAO: Record<Situacao, string> = { paga: 'Paga', aberta: 'Em aberto', vencida: 'Vencida' };

/**
 * CSV separado por ";" com vírgula nos centavos: o padrão do Excel no Brasil.
 * Começa com o BOM (﻿) para os acentos aparecerem certos.
 */
export function gerarCsv(relatorio: Relatorio, porApartamento: boolean, cabecalho: string[]): string {
  const rotulo = porApartamento ? 'Mês' : 'Apto';
  const formatarRotulo = (r: string) => (porApartamento ? mesCurto(r) : r);
  const linhas: string[][] = cabecalho.map((texto) => [texto]);
  linhas.push([]);

  linhas.push([rotulo, ...relatorio.colunas.map((c) => NOME_COLUNA[c]), 'Total', 'Pago', 'Em aberto', 'Conta de luz']);
  for (const l of relatorio.linhas) {
    linhas.push([
      formatarRotulo(l.rotulo),
      ...relatorio.colunas.map((c) => numeroExcel(l.valores[c])),
      numeroExcel(l.total),
      numeroExcel(l.pago),
      numeroExcel(l.emAberto),
      l.luzId ? 'Enviada' : '',
    ]);
  }
  linhas.push([
    'Total',
    ...relatorio.colunas.map((c) => numeroExcel(relatorio.totais[c])),
    numeroExcel(relatorio.total),
    numeroExcel(relatorio.pago),
    numeroExcel(relatorio.emAberto),
    '',
  ]);

  linhas.push([]);
  linhas.push(['Cobranças']);
  linhas.push([rotulo, 'Conta', 'Vencimento', 'Valor', 'Situação', 'Paga em']);
  for (const d of relatorio.detalhes) {
    linhas.push([
      formatarRotulo(d.rotulo),
      d.conta,
      dataBr(d.vencimento),
      numeroExcel(d.valor),
      NOME_SITUACAO[d.situacao],
      dataBr(d.pagaEm),
    ]);
  }

  return '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n';
}
