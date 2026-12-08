import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ColunaOrdenavel } from '../../../compartilhado/coluna-ordenavel';
import { Icone } from '../../../compartilhado/icone';
import { ApiService } from '../../../core/api.service';
import { mensagemDeErro } from '../../../core/erros';
import { NumeroBrPipe } from '../../../core/formatos';
import { Apartamento } from '../../../core/modelos';
import { Ordenacao, Valor } from '../../../core/ordenacao';

type Coluna = 'numero' | 'descricao' | 'moradores' | 'instalacao' | 'situacao';

@Component({
  selector: 'app-apartamentos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ColunaOrdenavel, Icone, NumeroBrPipe],
  templateUrl: './apartamentos.html',
})
export class Apartamentos implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly apartamentos = signal<Apartamento[]>([]);
  protected readonly carregando = signal(true);
  protected readonly erroLista = signal<string | null>(null);
  protected readonly erroFormulario = signal<string | null>(null);
  protected readonly salvando = signal(false);

  // ---- Ordenação das colunas (fica guardada no navegador) ----
  protected readonly ordem = new Ordenacao<Coluna>(
    'apartamentos',
    ['numero', 'descricao', 'moradores', 'instalacao', 'situacao'],
    'numero',
  );
  private readonly colunas: Record<Coluna, (a: Apartamento) => Valor> = {
    numero: (a) => a.numero,
    descricao: (a) => a.descricao,
    moradores: (a) => a.qtd_moradores,
    instalacao: (a) => a.instalacao_rge,
    situacao: (a) => (a.ativo ? 0 : 1), // ativos primeiro
  };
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

  excluir(apartamento: Apartamento): void {
    if (!confirm(`Excluir o apartamento ${apartamento.numero}? Esta ação não pode ser desfeita.`)) {
      return;
    }
    this.erroLista.set(null);
    this.api.excluirApartamento(apartamento.id).subscribe({
      next: () => this.apartamentos.update((lista) => lista.filter((a) => a.id !== apartamento.id)),
      error: (erro) => this.erroLista.set(mensagemDeErro(erro)),
    });
  }
}
