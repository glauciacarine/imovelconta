import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ApiService } from '../../core/api.service';
import { mensagemDeErro } from '../../core/erros';
import { DataBrPipe, MesBrPipe, ReaisPipe } from '../../core/formatos';
import { Painel } from '../../core/modelos';

/** Painel do(a) morador(a): apartamento, contas, itens emprestados, endereço e avisos. */
@Component({
  selector: 'app-painel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DataBrPipe, MesBrPipe, ReaisPipe],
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

  /** Só os apartamentos que têm itens emprestados. */
  protected readonly apartamentosComItens = computed(
    () => this.dados()?.apartamentos.filter((a) => a.itens.length > 0) ?? [],
  );

  /** Mostra o número do apartamento nas contas só quando a pessoa tem mais de um. */
  protected readonly variosApartamentos = computed(() => (this.dados()?.apartamentos.length ?? 0) > 1);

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

  copiarEndereco(apartamentoId: number, numeroApartamento: string): void {
    // Endereço numa linha só, pronto para colar em compras e cadastros
    const texto = this.linhasDoEndereco(numeroApartamento).join(', ');
    navigator.clipboard.writeText(texto).then(() => {
      this.copiado.set(apartamentoId);
      setTimeout(() => this.copiado.set(null), 2000);
    });
  }
}
