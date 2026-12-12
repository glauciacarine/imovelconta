import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { ColunaOrdenavel } from '../../../compartilhado/coluna-ordenavel';
import { Icone } from '../../../compartilhado/icone';
import { ApiService } from '../../../core/api.service';
import { Dialogo } from '../../../core/dialogo.service';
import { mensagemDeErro } from '../../../core/erros';
import { DataBrPipe, numeroBr } from '../../../core/formatos';
import { ApartamentoDetalhe, Item, TipoItem } from '../../../core/modelos';
import { Ordenacao, Valor } from '../../../core/ordenacao';

type ColunaItem = 'quantidade' | 'item' | 'tipo' | 'detalhes' | 'entrega';

/** 1200 → "1.200,00" (para mostrar no campo); vazio → "". */
function valorBr(valor: number | null): string {
  return valor === null ? '' : valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

@Component({
  selector: 'app-apartamento-editar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ColunaOrdenavel, Icone, DataBrPipe],
  templateUrl: './apartamento-editar.html',
})
export class ApartamentoEditar implements OnInit {
  private readonly api = inject(ApiService);
  protected readonly dialogo = inject(Dialogo);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Vem do endereço /admin/apartamentos/:id (graças ao withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly apartamento = signal<ApartamentoDetalhe | null>(null);
  protected readonly tipos = signal<TipoItem[]>([]);
  protected readonly erro = signal<string | null>(null);
  protected readonly erroItem = signal<string | null>(null);
  protected readonly salvando = signal(false);

  protected readonly form = this.fb.group({
    numero: ['', Validators.required],
    descricao: [''],
    qtd_moradores: [''],
    instalacao_rge: [''],
    ativo: [true],
    divide_taxa_agua: [true],
    valor_aluguel: [''],
    aluguel_desde: [''],
    valor_condominio: [''],
    valor_iptu: [''],
    valor_internet: [''],
  });

  protected readonly formItem = this.fb.group({
    quantidade: [1, [Validators.required, Validators.min(1), Validators.max(999)]],
    nome: ['', Validators.required],
    tipo: ['movel'],
    descricao: [''],
    numero_serie: [''],
    data_entrega: [''],
  });

  // ---- Ordenação da tabela de itens ----
  protected readonly ordem = new Ordenacao<ColunaItem>(
    'itens',
    ['quantidade', 'item', 'tipo', 'detalhes', 'entrega'],
    'item',
  );
  private readonly colunas: Record<ColunaItem, (i: Item) => Valor> = {
    quantidade: (i) => i.quantidade,
    item: (i) => i.nome,
    tipo: (i) => i.tipo_nome,
    detalhes: (i) => i.descricao,
    entrega: (i) => i.data_entrega, // "AAAA-MM-DD" já ordena certo como texto
  };
  protected readonly itensOrdenados = computed(() =>
    this.ordem.ordenar(this.apartamento()?.itens ?? [], this.colunas),
  );

  ngOnInit(): void {
    this.api.tiposDeItem().subscribe((tipos) => this.tipos.set(tipos));

    this.api.buscarApartamento(Number(this.id())).subscribe({
      next: (apartamento) => {
        this.apartamento.set(apartamento);
        this.form.setValue({
          numero: apartamento.numero,
          descricao: apartamento.descricao ?? '',
          qtd_moradores: numeroBr(apartamento.qtd_moradores),
          instalacao_rge: apartamento.instalacao_rge ?? '',
          ativo: apartamento.ativo,
          divide_taxa_agua: apartamento.divide_taxa_agua,
          valor_aluguel: valorBr(apartamento.valor_aluguel),
          aluguel_desde: apartamento.aluguel_desde ?? '',
          valor_condominio: valorBr(apartamento.valor_condominio),
          valor_iptu: valorBr(apartamento.valor_iptu),
          valor_internet: valorBr(apartamento.valor_internet),
        });
      },
      error: (erro) => this.erro.set(mensagemDeErro(erro)),
    });
  }

  salvar(): void {
    const apartamento = this.apartamento();
    if (!apartamento) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.erro.set(null);
    this.salvando.set(true);

    this.api.atualizarApartamento(apartamento.id, this.form.getRawValue()).subscribe({
      next: () => this.router.navigate(['/admin/apartamentos']),
      error: (erro) => {
        this.erro.set(mensagemDeErro(erro));
        this.salvando.set(false);
      },
    });
  }

  adicionarItem(): void {
    const apartamento = this.apartamento();
    if (!apartamento) return;
    if (this.formItem.invalid) {
      this.formItem.markAllAsTouched();
      return;
    }
    this.erroItem.set(null);

    this.api.adicionarItem(apartamento.id, this.formItem.getRawValue()).subscribe({
      next: (item) => {
        // Atualiza a lista na tela sem recarregar a página
        this.apartamento.update((a) => (a ? { ...a, itens: [...a.itens, item] } : a));
        this.formItem.reset();
      },
      error: (erro) => this.erroItem.set(mensagemDeErro(erro)),
    });
  }

  async excluirItem(item: Item): Promise<void> {
    const apartamento = this.apartamento();
    if (!apartamento || !(await this.dialogo.confirmar(`Excluir o item ${item.nome}?`))) return;

    this.api.excluirItem(apartamento.id, item.id).subscribe({
      next: () => {
        this.apartamento.update((a) => (a ? { ...a, itens: a.itens.filter((i) => i.id !== item.id) } : a));
        this.dialogo.sucesso('Item excluído');
      },
      error: (erro) => this.erroItem.set(mensagemDeErro(erro)),
    });
  }
}
