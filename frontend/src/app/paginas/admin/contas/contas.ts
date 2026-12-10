import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { Icone } from '../../../compartilhado/icone';
import { ApiService } from '../../../core/api.service';
import { mensagemDeErro } from '../../../core/erros';
import { DataBrPipe, MesBrPipe, NumeroBrPipe, ReaisPipe } from '../../../core/formatos';
import { Apartamento, Cobranca, Conta, TipoConta } from '../../../core/modelos';
import { ordenarLista } from '../../../core/ordenacao';

/** Mês passado no formato "AAAA-MM": a conta que chega agora costuma ser do mês anterior. */
function mesPassado(): string {
  const hoje = new Date();
  const data = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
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

  protected readonly apartamentosAtivos = computed(() =>
    ordenarLista(
      this.apartamentos().filter((a) => a.ativo),
      (a) => a.numero,
      'asc',
    ),
  );

  /** Soma do que ainda falta receber, para mostrar no topo. */
  protected readonly emAberto = computed(() =>
    this.contas()
      .flatMap((c) => c.cobrancas)
      .filter((c) => !c.paga)
      .reduce((soma, c) => soma + c.valor, 0),
  );

  protected readonly form = inject(NonNullableFormBuilder).group({
    tipo: ['energia' as TipoConta, Validators.required],
    apartamento_id: [null as number | null],
    referencia: [mesPassado(), Validators.required],
    vencimento: [''],
    valor: ['', Validators.required],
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

  escolherArquivo(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    this.arquivo.set(campo.files?.[0] ?? null);
  }

  lancar(campoArquivo: HTMLInputElement): void {
    const dados = this.form.getRawValue();
    const arquivo = this.arquivo();

    if (this.form.invalid || !arquivo || (dados.tipo === 'energia' && dados.apartamento_id === null)) {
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
        arquivo,
      })
      .subscribe({
        next: (conta) => {
          // Coloca a conta nova na lista, mantendo os meses mais recentes no topo
          this.contas.update((lista) =>
            [conta, ...lista].sort((a, b) => b.referencia.localeCompare(a.referencia) || b.id - a.id),
          );
          // Limpa o valor e o arquivo, mas mantém tipo e mês: facilita lançar várias seguidas
          this.form.patchValue({ valor: '', vencimento: '', apartamento_id: null });
          this.form.markAsUntouched();
          this.arquivo.set(null);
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

  marcar(cobranca: Cobranca): void {
    this.api.marcarCobranca(cobranca.id, !cobranca.paga).subscribe({
      next: (atualizada) => this.contas.update((lista) => lista.map((c) => (c.id === atualizada.id ? atualizada : c))),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }

  excluir(conta: Conta): void {
    const algumaPaga = conta.cobrancas.some((c) => c.paga);
    const aviso = algumaPaga
      ? 'Esta conta tem pagamentos marcados. Excluir mesmo assim? O PDF também será apagado.'
      : 'Excluir esta conta? O PDF também será apagado.';
    if (!confirm(aviso)) return;

    this.api.excluirConta(conta.id).subscribe({
      next: () => this.contas.update((lista) => lista.filter((c) => c.id !== conta.id)),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }
}
