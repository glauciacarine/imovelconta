import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icone } from '../../compartilhado/icone';
import { ApiService } from '../../core/api.service';
import { mensagemDeErro } from '../../core/erros';
import { DataBrPipe, MesBrPipe, ReaisPipe } from '../../core/formatos';
import { Painel } from '../../core/modelos';

/** Cartão de aluguel ou internet no topo do painel. */
export interface ProximoPagamento {
  tipo: 'aluguel' | 'internet';
  nome: string;
  apartamento: string;
  referencia: string | null; // null = cobrança do mês ainda não gerada
  valor: number;
  vencimento: string | null;
  paga: boolean;
}

/** Painel do(a) morador(a): apartamento, contas, itens emprestados, endereço e avisos. */
@Component({
  selector: 'app-painel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icone, DataBrPipe, MesBrPipe, ReaisPipe],
  templateUrl: './painel.html',
})
export class PainelMorador implements OnInit {
  protected readonly api = inject(ApiService);

  /** Vem da rota /admin/moradores/:id/painel: a administração vendo o painel de outra pessoa. */
  readonly id = input<string>();
  protected readonly visualizando = computed(() => this.id() !== undefined);

  protected readonly dados = signal<Painel | null>(null);
  protected readonly erro = signal<string | null>(null);
  protected readonly copiado = signal<number | null>(null);
  /** Senhas de Wi-Fi à mostra, por "apartamento-rede" (ex.: "3-0"). */
  protected readonly senhasVisiveis = signal<Set<string>>(new Set());
  /** Qual botão de copiar do Wi-Fi acabou de ser usado (ex.: "rede-3"). */
  protected readonly wifiCopiado = signal<string | null>(null);

  /** Só os apartamentos que têm itens emprestados. */
  protected readonly apartamentosComItens = computed(
    () => this.dados()?.apartamentos.filter((a) => a.itens.length > 0) ?? [],
  );

  /** Mostra o número do apartamento nas contas só quando a pessoa tem mais de um. */
  protected readonly variosApartamentos = computed(() => (this.dados()?.apartamentos.length ?? 0) > 1);

  /**
   * Aluguel e internet: a cobrança mais recente de cada apartamento.
   * Se ainda não foi gerada nenhuma, mostra o valor mensal cadastrado no apartamento.
   */
  protected readonly proximos = computed<ProximoPagamento[]>(() => {
    const painel = this.dados();
    if (!painel) return [];

    const tipos = [
      { tipo: 'aluguel' as const, nome: 'Aluguel', valorMensal: (a: Painel['apartamentos'][number]) => a.valor_aluguel },
      { tipo: 'internet' as const, nome: 'Internet', valorMensal: (a: Painel['apartamentos'][number]) => a.valor_internet },
    ];

    const cartoes: ProximoPagamento[] = [];
    for (const apartamento of painel.apartamentos) {
      for (const { tipo, nome, valorMensal } of tipos) {
        // As contas já vêm das mais recentes para as mais antigas
        const ultima = painel.contas.find((c) => c.tipo === tipo && c.apartamento_numero === apartamento.numero);
        if (ultima) {
          cartoes.push({
            tipo, nome, apartamento: apartamento.numero,
            referencia: ultima.referencia, valor: ultima.valor, vencimento: ultima.vencimento, paga: ultima.paga,
          });
        } else if (valorMensal(apartamento)) {
          cartoes.push({
            tipo, nome, apartamento: apartamento.numero,
            referencia: null, valor: valorMensal(apartamento)!, vencimento: null, paga: false,
          });
        }
      }
    }
    return cartoes;
  });

  /** Soma do que ainda falta pagar. */
  protected readonly totalEmAberto = computed(() =>
    (this.dados()?.contas ?? []).filter((c) => !c.paga).reduce((soma, c) => soma + c.valor, 0),
  );

  ngOnInit(): void {
    const id = this.id();
    const pedido = id ? this.api.painelDe(Number(id)) : this.api.painel();
    pedido.subscribe({
      next: (dados) => this.dados.set(dados),
      error: (erro) => this.erro.set(mensagemDeErro(erro)),
    });
  }

  /** Linhas do endereço, já com o número do apartamento. */
  linhasDoEndereco(numeroApartamento: string): string[] {
    const e = this.dados()?.endereco;
    if (!e) return [];
    const rua = [e.logradouro, e.numero].filter(Boolean).join(', ');
    const cidade = [e.cidade, e.uf].filter(Boolean).join('/');
    return [
      e.nome ?? '',
      `${rua} – Apto ${numeroApartamento}`,
      [e.bairro, cidade].filter(Boolean).join(' – '),
      e.cep_formatado ? `CEP ${e.cep_formatado}` : '',
    ].filter(Boolean);
  }

  senhaVisivel(apartamentoId: number, indice: number): boolean {
    return this.senhasVisiveis().has(`${apartamentoId}-${indice}`);
  }

  alternarSenha(apartamentoId: number, indice: number): void {
    const chave = `${apartamentoId}-${indice}`;
    this.senhasVisiveis.update((visiveis) => {
      const novo = new Set(visiveis);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  }

  copiarWifi(texto: string, chave: string): void {
    navigator.clipboard.writeText(texto).then(() => {
      this.wifiCopiado.set(chave);
      setTimeout(() => this.wifiCopiado.set(null), 2000);
    });
  }

  copiarEndereco(apartamentoId: number, numeroApartamento: string): void {
    // Endereço numa linha só, pronto para colar em compras e cadastros
    const texto = this.linhasDoEndereco(numeroApartamento).join(', ');
    navigator.clipboard.writeText(texto).then(() => {
      this.copiado.set(apartamentoId);
      setTimeout(() => this.copiado.set(null), 2000);
    });
  }
}
