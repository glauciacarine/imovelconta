import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ColunaOrdenavel } from '../../../compartilhado/coluna-ordenavel';
import { Icone } from '../../../compartilhado/icone';
import { ApiService } from '../../../core/api.service';
import { Dialogo } from '../../../core/dialogo.service';
import { mensagemDeErro } from '../../../core/erros';
import { DataBrPipe, NumeroBrPipe, ReaisPipe } from '../../../core/formatos';
import { Apartamento } from '../../../core/modelos';
import { Ordenacao, Valor } from '../../../core/ordenacao';

type Coluna =
  | 'numero'
  | 'descricao'
  | 'moradores'
  | 'instalacao'
  | 'aluguel'
  | 'aluguelDesde'
  | 'condominio'
  | 'iptu'
  | 'internet'
  | 'total'
  | 'situacao';

/** Soma dos valores mensais do apartamento (aluguel + condomínio + IPTU + internet). */
function totalMensal(a: Apartamento): number | null {
  const valores = [a.valor_aluguel, a.valor_condominio, a.valor_iptu, a.valor_internet].filter(
    (v): v is number => v !== null,
  );
  return valores.length ? valores.reduce((soma, v) => soma + v, 0) : null;
}

@Component({
  selector: 'app-apartamentos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ColunaOrdenavel, Icone, DataBrPipe, NumeroBrPipe, ReaisPipe],
  templateUrl: './apartamentos.html',
})
export class Apartamentos implements OnInit {
  private readonly api = inject(ApiService);
  protected readonly dialogo = inject(Dialogo);

  protected readonly apartamentos = signal<Apartamento[]>([]);
  protected readonly carregando = signal(true);
  protected readonly erroLista = signal<string | null>(null);
  protected readonly erroFormulario = signal<string | null>(null);
  protected readonly salvando = signal(false);

  // ---- Ordenação das colunas (fica guardada no navegador) ----
  protected readonly ordem = new Ordenacao<Coluna>(
    'apartamentos',
    ['numero', 'descricao', 'moradores', 'instalacao', 'aluguel', 'aluguelDesde', 'condominio', 'iptu', 'internet', 'total', 'situacao'],
    'numero',
  );
  private readonly colunas: Record<Coluna, (a: Apartamento) => Valor> = {
    numero: (a) => a.numero,
    descricao: (a) => a.descricao,
    moradores: (a) => a.qtd_moradores,
    instalacao: (a) => a.instalacao_rge,
    aluguel: (a) => a.valor_aluguel,
    aluguelDesde: (a) => a.aluguel_desde, // "AAAA-MM-DD" já ordena certo como texto
    condominio: (a) => a.valor_condominio,
    iptu: (a) => a.valor_iptu,
    internet: (a) => a.valor_internet,
    total: (a) => totalMensal(a),
    situacao: (a) => (a.ativo ? 0 : 1), // ativos primeiro
  };
  protected readonly totalMensal = totalMensal;

  /** Soma de cada coluna de valor, para a linha de totais. */
  protected readonly totais = computed(() => {
    const ativos = this.apartamentos().filter((a) => a.ativo);
    const somar = (valor: (a: Apartamento) => number | null) =>
      ativos.reduce((soma, a) => soma + (valor(a) ?? 0), 0);
    return {
      aluguel: somar((a) => a.valor_aluguel),
      condominio: somar((a) => a.valor_condominio),
      iptu: somar((a) => a.valor_iptu),
      internet: somar((a) => a.valor_internet),
      total: somar(totalMensal),
    };
  });

  protected readonly apartamentosOrdenados = computed(() =>
    this.ordem.ordenar(this.apartamentos(), this.colunas),
  );

  // ---- Formulário de novo apartamento ----
  protected readonly form = inject(NonNullableFormBuilder).group({
    numero: ['', Validators.required],
    descricao: [''],
    qtd_moradores: [''],
    instalacao_rge: [''],
  });

  ngOnInit(): void {
    this.carregar();
  }

  carregar(): void {
    this.api.listarApartamentos().subscribe({
      next: (lista) => {
        this.apartamentos.set(lista);
        this.carregando.set(false);
      },
      error: (erro) => {
        this.erroLista.set(mensagemDeErro(erro));
        this.carregando.set(false);
      },
    });
  }

  cadastrar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.erroFormulario.set(null);
    this.salvando.set(true);

    this.api.criarApartamento({ ...this.form.getRawValue(), ativo: true }).subscribe({
      next: (novo) => {
        this.apartamentos.update((lista) => [...lista, novo]);
        this.form.reset();
        this.salvando.set(false);
      },
      error: (erro) => {
        this.erroFormulario.set(mensagemDeErro(erro));
        this.salvando.set(false);
      },
    });
  }

  async excluir(apartamento: Apartamento): Promise<void> {
    if (!(await this.dialogo.confirmar(`Excluir o apartamento ${apartamento.numero}? Esta ação não pode ser desfeita.`))) {
      return;
    }
    this.erroLista.set(null);
    this.api.excluirApartamento(apartamento.id).subscribe({
      next: () => {
        this.apartamentos.update((lista) => lista.filter((a) => a.id !== apartamento.id));
        this.dialogo.sucesso(`Apartamento ${apartamento.numero} excluído`);
      },
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }
}
