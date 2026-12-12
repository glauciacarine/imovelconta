import { Conta } from '../../../core/modelos';
import { gerarCsv, montarRelatorio } from './relatorio';

function cobranca(apto: string, valor: number, paga = false) {
  return { id: 0, apartamento_id: 1, apartamento_numero: apto, valor, taxa: 0, consumo: 0, qtd_moradores: null, paga, paga_em: null };
}

function conta(id: number, tipo: string, nome: string, cobrancas: ReturnType<typeof cobranca>[]): Conta {
  return {
    id, tipo, tipo_nome: nome, referencia: '2026-11', vencimento: '2026-12-05', valor_total: 0, taxa_servico: 0,
    tem_pdf: false, apartamento_numero: null, nome_original: null, criado_em: '', cobrancas,
  } as Conta;
}

// Apto 103 em novembro: aluguel, IPTU e condomínio pagos; água e internet em aberto
const contas = [
  conta(1, 'aluguel', 'Aluguel', [cobranca('103', 900, true)]),
  conta(2, 'agua', 'Água', [cobranca('103', 80.74)]),
  conta(3, 'iptu', 'IPTU', [cobranca('103', 30, true)]),
  conta(4, 'condominio', 'Condomínio', [cobranca('103', 50, true)]),
  conta(5, 'internet', 'Internet', [cobranca('103', 60)]),
];

describe('relatório do histórico', () => {
  const relatorio = montarRelatorio(contas, true, { apartamento: '103' }, '2026-12-11');

  it('soma a cobrança do mês sem os centavos', () => {
    expect(relatorio.total).toBe(1060); // 1.060,74 → 1.060
    expect(relatorio.pago).toBe(980);
    expect(relatorio.emAberto).toBe(80);
  });

  it('deixa a internet fora da soma, com total separado', () => {
    expect(relatorio.internet).toBe(60);
    expect(relatorio.internetAberto).toBe(60);
    expect(relatorio.colunas).not.toContain('internet' as never);
  });

  it('a água vence junto com a cobrança do mês e aparece vencida depois do dia 5', () => {
    const agua = relatorio.detalhes.find((d) => d.tipo === 'agua');
    expect(agua?.vencimento).toBe('2026-12-05');
    expect(agua?.situacao).toBe('vencida');
  });

  it('gera a planilha com números que o Excel soma (vírgula nos centavos)', () => {
    const csv = gerarCsv(relatorio, true, ['Histórico do apartamento 103']);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('nov/2026;900,00;80,74;50,00;30,00;1060,00;980,00;80,00;60,00;60,00;');
  });

  it('impede fórmulas na planilha', () => {
    const csv = gerarCsv(relatorio, true, ['=HYPERLINK("x")']);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
