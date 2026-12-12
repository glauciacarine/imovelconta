import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { Icone } from '../../../compartilhado/icone';
import { ApiService } from '../../../core/api.service';
import { mensagemDeErro } from '../../../core/erros';
import { DataBrPipe, MesBrPipe, NumeroBrPipe, ReaisPipe } from '../../../core/formatos';
import { Apartamento, Cobranca, Conta, LeituraAgua } from '../../../core/modelos';

/** Colunas do resumo, na ordem da planilha de controle. */
const COLUNAS_RESUMO = ['aluguel', 'agua', 'condominio', 'iptu', 'internet'] as const;
type ColunaResumo = (typeof COLUNAS_RESUMO)[number];

interface ResultadoLote {
  arquivo: string;
  ok: boolean;
  mensagem: string;
}

interface LinhaResumo {
  apartamento: string;
  pessoas: number | null;
  valores: Partial<Record<ColunaResumo, number>>;
  total: number;
  emAberto: number;
}
import { ordenarLista } from '../../../core/ordenacao';

/** Mês atual no formato "AAAA-MM". Tudo de um mês (aluguel, água, luz...) fica no mesmo mês. */
function mesAtual(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
}

@Component({
  selector: 'app-contas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icone, DataBrPipe, MesBrPipe, NumeroBrPipe, ReaisPipe],
  templateUrl: './contas.html',
})
export class Contas implements OnInit {
  protected readonly api = inject(ApiService);

  protected readonly contas = signal<Conta[]>([]);
  protected readonly apartamentos = signal<Apartamento[]>([]);
  protected readonly arquivo = signal<File | null>(null);
  protected readonly erroLista = signal<string | null>(null);
  protected readonly erroFormulario = signal<string | null>(null);
  protected readonly salvando = signal(false);
  protected readonly lancada = signal(false);
  protected readonly gerando = signal(false);
  protected readonly resultadoGerar = signal<string | null>(null);
  protected readonly erroGerar = signal<string | null>(null);

  /** Para a conta de luz: todos, até os inativos (apartamento vazio também recebe conta). */
  protected readonly todosApartamentos = computed(() => ordenarLista(this.apartamentos(), (a) => a.numero, 'asc'));

  /** Soma do que ainda falta receber, para mostrar no topo. */
  protected readonly emAberto = computed(() =>
    this.contas()
      .filter((c) => c.tipo !== 'energia')
      .flatMap((c) => c.cobrancas)
      .filter((c) => !c.paga)
      .reduce((soma, c) => soma + c.valor, 0),
  );

  // ---------- Resumo do mês (uma linha por apartamento, como a planilha) ----------

  protected readonly colunasResumo = COLUNAS_RESUMO;
  protected readonly mesResumo = signal(mesAtual());

  protected readonly resumo = computed(() => {
    const linhas = new Map<string, LinhaResumo>();

    // A luz não entra: é só o PDF, a moradora paga direto à companhia
    for (const conta of this.contas().filter((c) => c.referencia === this.mesResumo() && c.tipo !== 'energia')) {
      for (const cobranca of conta.cobrancas) {
        const numero = cobranca.apartamento_numero;
        const linha = linhas.get(numero) ?? { apartamento: numero, pessoas: null, valores: {}, total: 0, emAberto: 0 };
        const coluna = conta.tipo as ColunaResumo;
        linha.valores[coluna] = (linha.valores[coluna] ?? 0) + cobranca.valor;
        linha.total += cobranca.valor;
        if (!cobranca.paga) linha.emAberto += cobranca.valor;
        if (conta.tipo === 'agua') linha.pessoas = cobranca.qtd_moradores;
        linhas.set(numero, linha);
      }
    }

    const ordenadas = ordenarLista([...linhas.values()], (l) => l.apartamento, 'asc');
    const totais: Partial<Record<ColunaResumo, number>> = {};
    for (const linha of ordenadas) {
      for (const coluna of COLUNAS_RESUMO) {
        if (linha.valores[coluna] !== undefined) totais[coluna] = (totais[coluna] ?? 0) + linha.valores[coluna]!;
      }
    }
    return {
      linhas: ordenadas,
      totais,
      total: ordenadas.reduce((soma, l) => soma + l.total, 0),
      emAberto: ordenadas.reduce((soma, l) => soma + l.emAberto, 0),
      pessoas: ordenadas.reduce((soma, l) => soma + (l.pessoas ?? 0), 0),
    };
  });

  escolherMesResumo(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    if (valor) this.mesResumo.set(valor);
  }

  // ---------- Várias contas de luz de uma vez ----------

  protected readonly formLote = inject(NonNullableFormBuilder).group({
    referencia: [mesAtual(), Validators.required],
    vencimento: [''],
  });
  protected readonly arquivosLote = signal<File[]>([]);
  protected readonly resultadosLote = signal<ResultadoLote[]>([]);
  protected readonly enviandoLote = signal(false);
  protected readonly progressoLote = signal(0);

  escolherArquivosLote(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    this.arquivosLote.set(Array.from(campo.files ?? []));
    this.resultadosLote.set([]);
  }

  /** Manda um arquivo por vez, para mostrar o resultado de cada um. */
  async enviarLote(campoArquivos: HTMLInputElement): Promise<void> {
    const arquivos = this.arquivosLote();
    if (!arquivos.length || this.formLote.invalid) return;

    const { referencia, vencimento } = this.formLote.getRawValue();
    this.enviandoLote.set(true);
    this.resultadosLote.set([]);
    this.progressoLote.set(0);

    for (const arquivo of arquivos) {
      try {
        const resposta = await firstValueFrom(this.api.luzAutomatica(referencia, vencimento, arquivo));
        this.contas.update((lista) =>
          [resposta.conta, ...lista].sort((a, b) => b.referencia.localeCompare(a.referencia) || b.id - a.id),
        );
        const venc = resposta.conta.vencimento
          ? ` · vence ${resposta.conta.vencimento.split('-').reverse().join('/')}${resposta.vencimento_lido ? '' : ' (do campo padrão)'}`
          : ' · sem vencimento';
        this.resultadosLote.update((lista) => [
          ...lista,
          { arquivo: arquivo.name, ok: true, mensagem: `Apto ${resposta.apartamento_numero}${venc}` },
        ]);
      } catch (erro) {
        this.resultadosLote.update((lista) => [...lista, { arquivo: arquivo.name, ok: false, mensagem: mensagemDeErro(erro) }]);
      }
      this.progressoLote.update((n) => n + 1);
    }

    this.enviandoLote.set(false);
    this.arquivosLote.set([]);
    campoArquivos.value = '';
  }

  protected readonly falhasLote = computed(() => this.resultadosLote().filter((r) => !r.ok).length);

  /** Aluguel, condomínio, IPTU e internet: geradas a partir dos valores de cada apartamento. */
  protected readonly formMes = inject(NonNullableFormBuilder).group({
    referencia: [mesAtual(), Validators.required],
    vencimento: [''],
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    tipo: ['energia' as 'energia' | 'agua', Validators.required],
    apartamento_id: [null as number | null],
    referencia: [mesAtual(), Validators.required],
    vencimento: [''],
    valor: [''], // só na água
    taxa_servico: [''], // só na água (obrigatória); incluída no valor total
  });

  ngOnInit(): void {
    this.api.listarApartamentos().subscribe((lista) => this.apartamentos.set(lista));
    this.api.listarContas().subscribe({
      next: (lista) => this.contas.set(lista),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }

  ehEnergia(): boolean {
    return this.form.controls.tipo.value === 'energia';
  }

  // ---------- Leitura do PDF da água ----------

  protected readonly leituraAgua = signal<LeituraAgua | null>(null);
  protected readonly lendoAgua = signal(false);
  protected readonly erroLeitura = signal<string | null>(null);

  escolherArquivo(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    this.arquivo.set(campo.files?.[0] ?? null);
    this.lerPdfDaAgua();
  }

  mudouTipo(): void {
    if (this.ehEnergia()) {
      this.leituraAgua.set(null);
      this.erroLeitura.set(null);
    } else {
      this.lerPdfDaAgua();
    }
  }

  /** Na água: lê o PDF escolhido e preenche total, taxa, vencimento e mês. Nada é gravado aqui. */
  private lerPdfDaAgua(): void {
    const arquivo = this.arquivo();
    this.leituraAgua.set(null);
    this.erroLeitura.set(null);
    if (this.ehEnergia() || !arquivo) return;

    this.lendoAgua.set(true);
    this.api.lerAgua(arquivo).subscribe({
      next: (leitura) => {
        const reais = (valor: number | null) =>
          valor === null ? '' : valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        this.form.patchValue({
          valor: reais(leitura.total) || this.form.controls.valor.value,
          taxa_servico: reais(leitura.taxa) || this.form.controls.taxa_servico.value,
          vencimento: leitura.vencimento ?? this.form.controls.vencimento.value,
          referencia: leitura.referencia_sugerida ?? this.form.controls.referencia.value,
        });
        this.leituraAgua.set(leitura);
        this.lendoAgua.set(false);
      },
      error: (erro) => {
        this.erroLeitura.set(mensagemDeErro(erro));
        this.lendoAgua.set(false);
      },
    });
  }

  lancar(campoArquivo: HTMLInputElement): void {
    const dados = this.form.getRawValue();
    const arquivo = this.arquivo();

    const faltaApartamento = dados.tipo === 'energia' && dados.apartamento_id === null;
    const faltaTaxa = dados.tipo === 'agua' && !dados.taxa_servico.trim(); // a água sempre tem taxa
    const faltaValor = dados.tipo === 'agua' && !dados.valor.trim();

    if (this.form.invalid || !arquivo || faltaApartamento || faltaTaxa || faltaValor) {
      this.form.markAllAsTouched();
      this.erroFormulario.set('Preencha todos os campos e escolha o PDF da conta.');
      return;
    }

    this.erroFormulario.set(null);
    this.salvando.set(true);

    this.api
      .lancarConta({
        ...dados,
        apartamento_id: dados.tipo === 'energia' ? dados.apartamento_id : null,
        taxa_servico: dados.tipo === 'agua' ? dados.taxa_servico : '',
        valor: dados.tipo === 'agua' ? dados.valor : '',
        arquivo,
      })
      .subscribe({
        next: (conta) => {
          // Coloca a conta nova na lista, mantendo os meses mais recentes no topo
          this.contas.update((lista) =>
            [conta, ...lista].sort((a, b) => b.referencia.localeCompare(a.referencia) || b.id - a.id),
          );
          // Limpa o valor e o arquivo, mas mantém tipo e mês: facilita lançar várias seguidas
          this.form.patchValue({ valor: '', taxa_servico: '', vencimento: '', apartamento_id: null });
          this.form.markAsUntouched();
          this.arquivo.set(null);
          this.leituraAgua.set(null);
          campoArquivo.value = '';
          this.salvando.set(false);
          this.lancada.set(true);
          setTimeout(() => this.lancada.set(false), 3000);
        },
        error: (erro) => {
          this.erroFormulario.set(mensagemDeErro(erro));
          this.salvando.set(false);
        },
      });
  }

  gerarMes(): void {
    if (this.formMes.invalid) {
      this.formMes.markAllAsTouched();
      return;
    }
    const { referencia, vencimento } = this.formMes.getRawValue();
    this.erroGerar.set(null);
    this.resultadoGerar.set(null);
    this.gerando.set(true);

    this.api.gerarCobrancasDoMes(referencia, vencimento).subscribe({
      next: ({ contas, mensagem }) => {
        this.contas.update((lista) =>
          [...contas, ...lista].sort((a, b) => b.referencia.localeCompare(a.referencia) || b.id - a.id),
        );
        this.resultadoGerar.set(mensagem);
        this.gerando.set(false);
      },
      error: (erro) => {
        this.erroGerar.set(mensagemDeErro(erro));
        this.gerando.set(false);
      },
    });
  }

  marcar(cobranca: Cobranca): void {
    this.api.marcarCobranca(cobranca.id, !cobranca.paga).subscribe({
      next: (atualizada) => this.contas.update((lista) => lista.map((c) => (c.id === atualizada.id ? atualizada : c))),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }

  excluir(conta: Conta): void {
    const algumaPaga = conta.cobrancas.some((c) => c.paga);
    const pdf = conta.tem_pdf ? ' O PDF também será apagado.' : '';
    const aviso = algumaPaga
      ? `Esta conta tem pagamentos marcados. Excluir mesmo assim?${pdf}`
      : `Excluir esta conta?${pdf}`;
    if (!confirm(aviso)) return;

    this.api.excluirConta(conta.id).subscribe({
      next: () => this.contas.update((lista) => lista.filter((c) => c.id !== conta.id)),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }
}
