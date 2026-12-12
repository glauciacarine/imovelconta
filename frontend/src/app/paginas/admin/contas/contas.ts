import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { Icone } from '../../../compartilhado/icone';
import { ApiService } from '../../../core/api.service';
import { Dialogo } from '../../../core/dialogo.service';
import { faltaPagar, mesAnterior, semCentavos, vencimentoDoMes } from '../../../core/cobranca';
import { mensagemDeErro } from '../../../core/erros';
import { DataBrPipe, MesBrPipe, NumeroBrPipe, ReaisPipe } from '../../../core/formatos';
import { Apartamento, Cobranca, Conta, LeituraAgua, TIPOS_COBRANCA_DO_MES } from '../../../core/modelos';
import { ordenarLista } from '../../../core/ordenacao';

/** Colunas da cobrança única do mês, na ordem da planilha de controle. */
const COLUNAS_MES = ['aluguel', 'agua', 'condominio', 'iptu'] as const;
type ColunaMes = (typeof COLUNAS_MES)[number];

interface ResultadoLote {
  arquivo: string;
  ok: boolean;
  mensagem: string;
}

/** Uma linha do resumo: um apartamento no mês escolhido. */
interface LinhaResumo {
  apartamentoId: number;
  numero: string;
  descricao: string | null;
  ativo: boolean;
  pessoas: number | null;
  valores: Partial<Record<ColunaMes, number>>;
  somaMes: number; // aluguel + água + condomínio + IPTU, com centavos
  totalMes: number; // a cobrança única: a soma sem os centavos (arredondada para baixo)
  pagoMes: number;
  abertoMes: number; // quanto da cobrança do mês falta pagar
  pagoEm: string | null; // quando a cobrança do mês foi paga
  internet: Cobranca | null; // cobrada separada
}

/**
 * O mês da cobrança é o mês de consumo (1 a 30), que vence no dia 5 do mês seguinte.
 * Por isso as telas já abrem no mês anterior: em dezembro, faz-se a cobrança de novembro.
 */
const mesAtual = mesAnterior;

function ordenarContas(lista: Conta[]): Conta[] {
  return lista.sort((a, b) => b.referencia.localeCompare(a.referencia) || b.id - a.id);
}

function somar(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}

@Component({
  selector: 'app-contas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icone, DataBrPipe, MesBrPipe, NumeroBrPipe, ReaisPipe],
  templateUrl: './contas.html',
})
export class Contas implements OnInit {
  protected readonly api = inject(ApiService);
  protected readonly dialogo = inject(Dialogo);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly contas = signal<Conta[]>([]);
  protected readonly apartamentos = signal<Apartamento[]>([]);
  protected readonly erroLista = signal<string | null>(null);

  /** Para a conta de luz: todos, até os inativos (apartamento vazio também recebe conta). */
  protected readonly todosApartamentos = computed(() => ordenarLista(this.apartamentos(), (a) => a.numero, 'asc'));

  ngOnInit(): void {
    this.api.listarApartamentos().subscribe((lista) => this.apartamentos.set(lista));
    this.api.listarContas().subscribe({
      next: (lista) => this.contas.set(lista),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }

  private incluirContas(novas: Conta[]): void {
    const ids = new Set(novas.map((c) => c.id));
    this.contas.update((lista) => ordenarContas([...novas, ...lista.filter((c) => !ids.has(c.id))]));
  }

  // ---------- Resumo do mês: a cobrança única de cada apartamento ----------

  protected readonly colunasMes = COLUNAS_MES;
  protected readonly rotuloColuna: Record<ColunaMes, string> = { aluguel: 'Aluguel', agua: 'Água', condominio: 'Cond.', iptu: 'IPTU' };
  protected readonly vencimentoPadrao = vencimentoDoMes;
  protected readonly mesResumo = signal(mesAtual());

  protected readonly contasDoMes = computed(() => this.contas().filter((c) => c.referencia === this.mesResumo()));
  protected readonly mesTemAgua = computed(() => this.contasDoMes().some((c) => c.tipo === 'agua'));
  protected readonly mesTemCobranca = computed(() => this.contasDoMes().some((c) => c.tipo !== 'energia'));

  protected readonly resumo = computed(() => {
    const porApartamento = new Map(this.apartamentos().map((a) => [a.id, a]));
    const linhas = new Map<number, LinhaResumo>();

    for (const conta of this.contasDoMes()) {
      if (conta.tipo === 'energia') continue; // a luz é paga direto à RGE
      for (const cobranca of conta.cobrancas) {
        const apto = porApartamento.get(cobranca.apartamento_id);
        let linha = linhas.get(cobranca.apartamento_id);
        if (!linha) {
          linha = {
            apartamentoId: cobranca.apartamento_id,
            numero: cobranca.apartamento_numero,
            descricao: apto?.descricao ?? null,
            ativo: apto?.ativo ?? true,
            pessoas: apto?.qtd_moradores ?? null,
            valores: {},
            somaMes: 0,
            totalMes: 0,
            pagoMes: 0,
            abertoMes: 0,
            pagoEm: null,
            internet: null,
          };
          linhas.set(cobranca.apartamento_id, linha);
        }

        if (conta.tipo === 'internet') {
          linha.internet = cobranca;
        } else if (TIPOS_COBRANCA_DO_MES.includes(conta.tipo)) {
          const coluna = conta.tipo as ColunaMes;
          linha.valores[coluna] = somar(linha.valores[coluna] ?? 0, cobranca.valor);
          linha.somaMes = somar(linha.somaMes, cobranca.valor);
          if (cobranca.paga) linha.pagoMes = somar(linha.pagoMes, cobranca.valor);
          if (cobranca.paga_em && (!linha.pagoEm || cobranca.paga_em > linha.pagoEm)) linha.pagoEm = cobranca.paga_em;
          if (conta.tipo === 'agua') linha.pessoas = cobranca.qtd_moradores; // o número usado na divisão
        }
      }
    }

    for (const linha of linhas.values()) {
      linha.totalMes = semCentavos(linha.somaMes);
      linha.abertoMes = faltaPagar(linha.totalMes, linha.pagoMes);
    }
    const ordenadas = ordenarLista([...linhas.values()], (l) => l.numero, 'asc');
    const totais: Partial<Record<ColunaMes, number>> = {};
    for (const linha of ordenadas) {
      for (const coluna of COLUNAS_MES) {
        const valor = linha.valores[coluna];
        if (valor !== undefined) totais[coluna] = somar(totais[coluna] ?? 0, valor);
      }
    }
    return {
      linhas: ordenadas,
      totais,
      totalMes: ordenadas.reduce((s, l) => somar(s, l.totalMes), 0),
      abertoMes: ordenadas.reduce((s, l) => somar(s, l.abertoMes), 0),
      internet: ordenadas.reduce((s, l) => somar(s, l.internet?.valor ?? 0), 0),
      abertoInternet: ordenadas.reduce((s, l) => somar(s, l.internet && !l.internet.paga ? l.internet.valor : 0), 0),
      pessoas: ordenadas.reduce((s, l) => s + (l.pessoas ?? 0), 0),
    };
  });

  /** Vencimento da cobrança do mês: o das cobranças geradas, ou o dia 5 do mês seguinte. */
  protected readonly vencimentoDoMes = computed(() => {
    const gerada = this.contasDoMes().find((c) => TIPOS_COBRANCA_DO_MES.includes(c.tipo) && c.tipo !== 'agua' && c.vencimento);
    return gerada?.vencimento ?? vencimentoDoMes(this.mesResumo());
  });

  escolherMesResumo(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    if (valor) this.mesResumo.set(valor);
  }

  /** Um clique marca (ou desmarca) aluguel, água, condomínio e IPTU juntos. */
  async marcarMes(linha: LinhaResumo): Promise<void> {
    const pagar = linha.abertoMes > 0;
    if (!pagar && !(await this.dialogo.confirmar(`Desfazer o pagamento da cobrança do mês do apartamento ${linha.numero}?`))) return;
    this.api.marcarMesPago(this.mesResumo(), linha.apartamentoId, pagar).subscribe({
      next: (atualizadas) => {
        this.incluirContas(atualizadas);
        this.dialogo.sucesso(pagar ? `Apto ${linha.numero}: cobrança do mês paga` : `Apto ${linha.numero}: pagamento desfeito`);
      },
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }

  /** A internet tem o próprio pagamento. */
  marcarInternet(cobranca: Cobranca): void {
    this.api.marcarCobranca(cobranca.id, !cobranca.paga).subscribe({
      next: (atualizada) => {
        this.incluirContas([atualizada]);
        this.dialogo.sucesso(`Apto ${cobranca.apartamento_numero}: internet ${cobranca.paga ? 'em aberto de novo' : 'paga'}`);
      },
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }

  // ---------- Gerar cobranças do mês ----------

  protected readonly formMes = this.fb.group({
    referencia: [mesAtual(), Validators.required],
    vencimento: [vencimentoDoMes(mesAtual())], // dia 5 do mês seguinte
  });

  constructor() {
    // Mudou o mês: o vencimento acompanha (dia 5 do mês seguinte)
    this.formMes.controls.referencia.valueChanges.subscribe((referencia) => {
      if (referencia) this.formMes.controls.vencimento.setValue(vencimentoDoMes(referencia));
    });
  }
  protected readonly gerando = signal(false);
  protected readonly resultadoGerar = signal<string | null>(null);
  protected readonly erroGerar = signal<string | null>(null);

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
        this.incluirContas(contas);
        this.mesResumo.set(referencia); // mostra no resumo o mês que acabou de gerar
        this.resultadoGerar.set(mensagem);
        this.gerando.set(false);
      },
      error: (erro) => {
        this.erroGerar.set(mensagemDeErro(erro));
        this.gerando.set(false);
      },
    });
  }

  // ---------- Conta de água: uma só, do prédio, dividida entre os apartamentos ----------

  protected readonly formAgua = this.fb.group({
    referencia: [mesAtual(), Validators.required],
    vencimento: [''],
    valor: ['', Validators.required],
    taxa_servico: ['', Validators.required], // a água sempre tem taxa (o "serviço básico")
  });
  protected readonly arquivoAgua = signal<File | null>(null);
  protected readonly leituraAgua = signal<LeituraAgua | null>(null);
  protected readonly lendoAgua = signal(false);
  protected readonly erroLeitura = signal<string | null>(null);
  protected readonly erroAgua = signal<string | null>(null);
  protected readonly salvandoAgua = signal(false);
  protected readonly aguaLancada = signal<string | null>(null);

  /** Lê o PDF assim que é escolhido e preenche os campos. Nada é gravado aqui. */
  escolherArquivoAgua(evento: Event): void {
    const arquivo = (evento.target as HTMLInputElement).files?.[0] ?? null;
    this.arquivoAgua.set(arquivo);
    this.leituraAgua.set(null);
    this.erroLeitura.set(null);
    this.aguaLancada.set(null);
    if (!arquivo) return;

    this.lendoAgua.set(true);
    this.api.lerAgua(arquivo).subscribe({
      next: (leitura) => {
        const reais = (valor: number | null) =>
          valor === null ? '' : valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const atual = this.formAgua.getRawValue();
        this.formAgua.patchValue({
          valor: reais(leitura.total) || atual.valor,
          taxa_servico: reais(leitura.taxa) || atual.taxa_servico,
          vencimento: leitura.vencimento ?? atual.vencimento,
          referencia: leitura.referencia_sugerida ?? atual.referencia,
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

  lancarAgua(campoArquivo: HTMLInputElement): void {
    const arquivo = this.arquivoAgua();
    if (this.formAgua.invalid || !arquivo) {
      this.formAgua.markAllAsTouched();
      this.erroAgua.set('Escolha o PDF da conta de água e confira o total e a taxa de serviço.');
      return;
    }
    const dados = this.formAgua.getRawValue();
    this.erroAgua.set(null);
    this.salvandoAgua.set(true);

    this.api.lancarConta({ tipo: 'agua', apartamento_id: null, arquivo, ...dados }).subscribe({
      next: (conta) => {
        this.incluirContas([conta]);
        this.mesResumo.set(conta.referencia); // a coluna Água aparece preenchida no resumo
        this.aguaLancada.set(conta.referencia);
        this.formAgua.patchValue({ valor: '', taxa_servico: '', vencimento: '' });
        this.formAgua.markAsUntouched();
        this.arquivoAgua.set(null);
        this.leituraAgua.set(null);
        campoArquivo.value = '';
        this.salvandoAgua.set(false);
      },
      error: (erro) => {
        this.erroAgua.set(mensagemDeErro(erro));
        this.salvandoAgua.set(false);
      },
    });
  }

  // ---------- Contas de luz: várias de uma vez ----------

  protected readonly formLote = this.fb.group({
    referencia: [mesAtual(), Validators.required],
    vencimento: [''],
  });
  protected readonly arquivosLote = signal<File[]>([]);
  protected readonly resultadosLote = signal<ResultadoLote[]>([]);
  protected readonly enviandoLote = signal(false);
  protected readonly progressoLote = signal(0);
  protected readonly falhasLote = computed(() => this.resultadosLote().filter((r) => !r.ok).length);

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
        this.incluirContas([resposta.conta]);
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

  // ---------- Conta de luz: uma, escolhendo o apartamento ----------

  protected readonly formLuz = this.fb.group({
    apartamento_id: [null as number | null, Validators.required],
    referencia: [mesAtual(), Validators.required],
    vencimento: [''],
  });
  protected readonly arquivoLuz = signal<File | null>(null);
  protected readonly erroLuz = signal<string | null>(null);
  protected readonly salvandoLuz = signal(false);
  protected readonly luzEnviada = signal(false);

  escolherArquivoLuz(evento: Event): void {
    this.arquivoLuz.set((evento.target as HTMLInputElement).files?.[0] ?? null);
  }

  lancarLuz(campoArquivo: HTMLInputElement): void {
    const arquivo = this.arquivoLuz();
    if (this.formLuz.invalid || !arquivo) {
      this.formLuz.markAllAsTouched();
      this.erroLuz.set('Escolha o apartamento e o PDF da conta de luz.');
      return;
    }
    const dados = this.formLuz.getRawValue();
    this.erroLuz.set(null);
    this.salvandoLuz.set(true);

    this.api.lancarConta({ tipo: 'energia', valor: '', taxa_servico: '', arquivo, ...dados }).subscribe({
      next: (conta) => {
        this.incluirContas([conta]);
        this.formLuz.patchValue({ apartamento_id: null, vencimento: '' });
        this.formLuz.markAsUntouched();
        this.arquivoLuz.set(null);
        campoArquivo.value = '';
        this.salvandoLuz.set(false);
        this.luzEnviada.set(true);
        setTimeout(() => this.luzEnviada.set(false), 3000);
      },
      error: (erro) => {
        this.erroLuz.set(mensagemDeErro(erro));
        this.salvandoLuz.set(false);
      },
    });
  }

  // ---------- Contas lançadas ----------

  async excluir(conta: Conta): Promise<void> {
    const algumaPaga = conta.cobrancas.some((c) => c.paga);
    const pdf = conta.tem_pdf ? ' O PDF também será apagado.' : '';
    const aviso = algumaPaga
      ? `Esta conta tem pagamentos marcados. Excluir mesmo assim?${pdf}`
      : `Excluir esta conta?${pdf}`;
    if (!(await this.dialogo.confirmar(aviso, { botao: 'Excluir' }))) return;

    this.api.excluirConta(conta.id).subscribe({
      next: () => {
        this.contas.update((lista) => lista.filter((c) => c.id !== conta.id));
        this.dialogo.sucesso('Conta excluída');
      },
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }
}
