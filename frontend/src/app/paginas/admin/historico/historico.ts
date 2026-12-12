import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';

import { ApiService } from '../../../core/api.service';
import { mesAnterior } from '../../../core/cobranca';
import { mensagemDeErro } from '../../../core/erros';
import { DataBrPipe, MesBrPipe, ReaisPipe } from '../../../core/formatos';
import { Apartamento, Conta, Morador } from '../../../core/modelos';
import { ordenarLista } from '../../../core/ordenacao';
import { NOME_COLUNA, dataBr, gerarCsv, hojeIso, mesCurto, montarRelatorio } from './relatorio';

type Modo = 'apartamento' | 'mes';

/** Abre no mês anterior: em dezembro, a cobrança que importa é a de novembro (vence 05/12). */
const mesAtual = mesAnterior;

/**
 * Histórico e relatórios: um apartamento mês a mês, ou um mês com todos os apartamentos.
 * Dá para baixar como planilha (abre no Excel) ou imprimir / salvar em PDF.
 */
@Component({
  selector: 'app-historico',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataBrPipe, MesBrPipe, ReaisPipe],
  templateUrl: './historico.html',
})
export class Historico implements OnInit {
  protected readonly api = inject(ApiService);

  /** Vem do endereço: /admin/historico?apto=3 abre direto no apartamento 3. */
  readonly apto = input<string>();

  protected readonly contas = signal<Conta[]>([]);
  protected readonly apartamentos = signal<Apartamento[]>([]);
  protected readonly moradores = signal<Morador[]>([]);
  protected readonly erro = signal<string | null>(null);
  protected readonly carregando = signal(true);

  protected readonly modo = signal<Modo>('apartamento');
  protected readonly apartamentoId = signal<number | null>(null);
  protected readonly de = signal('');
  protected readonly ate = signal('');
  protected readonly mes = signal(mesAtual());

  protected readonly nomeColuna = NOME_COLUNA;
  protected readonly geradoEm = dataBr(hojeIso());

  /** Todos os apartamentos, até os inativos: o histórico deles continua valendo. */
  protected readonly listaApartamentos = computed(() =>
    ordenarLista(this.apartamentos(), (a) => a.numero, 'asc'),
  );

  protected readonly apartamento = computed(
    () => this.apartamentos().find((a) => a.id === this.apartamentoId()) ?? null,
  );

  /** Moradores(as) atuais do apartamento (sem os administradores), para o cabeçalho. */
  protected readonly nomesMoradores = computed(() =>
    this.moradores()
      .filter((m) => m.apartamento_id === this.apartamentoId() && m.ativo && !m.administrador)
      .map((m) => m.nome)
      .join(', '),
  );

  protected readonly porApartamento = computed(() => this.modo() === 'apartamento');

  protected readonly relatorio = computed(() => {
    if (this.porApartamento()) {
      const numero = this.apartamento()?.numero;
      if (!numero) return null;
      return montarRelatorio(this.contas(), true, { apartamento: numero, de: this.de(), ate: this.ate() });
    }
    return montarRelatorio(this.contas(), false, { mes: this.mes() });
  });

  /** Título e linhas de identificação, iguais na tela impressa e na planilha. */
  protected readonly cabecalho = computed(() => {
    if (!this.porApartamento()) {
      return { titulo: `Resumo de ${mesCurto(this.mes())}`, linhas: [] as string[] };
    }
    const apto = this.apartamento();
    const linhas: string[] = [];
    if (this.nomesMoradores()) linhas.push(`Moradores(as): ${this.nomesMoradores()}`);
    linhas.push(`Período: ${this.textoPeriodo()}`);
    return { titulo: `Histórico do apartamento ${apto?.numero ?? ''}`, linhas };
  });

  ngOnInit(): void {
    this.api.listarApartamentos().subscribe((lista) => {
      this.apartamentos.set(lista);
      const pedido = Number(this.apto());
      const inicial = lista.find((a) => a.id === pedido) ?? ordenarLista(lista.filter((a) => a.ativo), (a) => a.numero, 'asc')[0];
      this.apartamentoId.set(inicial?.id ?? null);
    });
    this.api.listarMoradores().subscribe((lista) => this.moradores.set(lista));
    this.api.listarContas().subscribe({
      next: (lista) => {
        this.contas.set(lista);
        this.carregando.set(false);
      },
      error: (erro) => {
        this.erro.set(mensagemDeErro(erro));
        this.carregando.set(false);
      },
    });
  }

  private textoPeriodo(): string {
    const de = this.de();
    const ate = this.ate();
    if (de && ate) return `${mesCurto(de)} a ${mesCurto(ate)}`;
    if (de) return `a partir de ${mesCurto(de)}`;
    if (ate) return `até ${mesCurto(ate)}`;
    return 'todos os meses';
  }

  protected valorDe(evento: Event): string {
    return (evento.target as HTMLInputElement | HTMLSelectElement).value;
  }

  escolherApartamento(evento: Event): void {
    this.apartamentoId.set(Number(this.valorDe(evento)) || null);
  }

  limparPeriodo(): void {
    this.de.set('');
    this.ate.set('');
  }

  /** Planilha .csv: abre no Excel com os valores como números (dá para somar). */
  baixarPlanilha(): void {
    const relatorio = this.relatorio();
    if (!relatorio) return;
    const { titulo, linhas } = this.cabecalho();
    const csv = gerarCsv(relatorio, this.porApartamento(), [titulo, ...linhas, `Gerado em ${this.geradoEm}`]);

    const nome = this.porApartamento()
      ? `historico-apto-${(this.apartamento()?.numero ?? '').replace(/[^\w-]+/g, '')}.csv`
      : `resumo-${this.mes()}.csv`;
    const endereco = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = endereco;
    link.download = nome;
    link.click();
    URL.revokeObjectURL(endereco);
  }

  /** Abre a janela de impressão do navegador. Lá dá para escolher "Salvar como PDF". */
  imprimir(): void {
    window.print();
  }
}
