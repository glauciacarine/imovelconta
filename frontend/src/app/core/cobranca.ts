/**
 * Regras da cobrança do mês, usadas em todas as telas.
 *
 * - A cobrança do mês (aluguel + água + condomínio + IPTU) é cobrada sem os centavos,
 *   sempre arredondando para baixo: R$ 980,74 → R$ 980,00.
 * - A referência é o mês de consumo (1 a 30) e a cobrança vence no dia 5 do mês seguinte:
 *   novembro → vence 05/12.
 */

/** Tira os centavos, arredondando para baixo: 980.74 → 980. */
export function semCentavos(valor: number): number {
  // arredonda para o centavo antes, para 980.9999999 (erro de conta) não virar 980
  return Math.floor(Math.round(valor * 100) / 100);
}

/**
 * Quanto falta pagar da cobrança do mês: o total sem centavos menos o que já foi pago.
 * Ex.: total R$ 980,74 (cobrado R$ 980,00), aluguel de R$ 900,00 pago → falta R$ 80,00.
 */
export function faltaPagar(totalSemCentavos: number, pago: number): number {
  return Math.max(0, Math.round((totalSemCentavos - pago) * 100) / 100);
}

/** "2026-11" → "2026-12-05": vencimento padrão da cobrança do mês. */
export function vencimentoDoMes(referencia: string): string {
  const [ano, mes] = referencia.split('-').map(Number);
  return mes === 12 ? `${ano + 1}-01-05` : `${ano}-${String(mes + 1).padStart(2, '0')}-05`;
}

/** O mês anterior ao de hoje ("AAAA-MM"): em dezembro, a cobrança a fazer é a de novembro. */
export function mesAnterior(): string {
  const hoje = new Date();
  const data = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}
