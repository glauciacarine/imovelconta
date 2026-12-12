import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ApiService } from '../../core/api.service';
import { Dialogo } from '../../core/dialogo.service';
import { faltaPagar, mesAnterior, semCentavos, vencimentoDoMes } from '../../core/cobranca';
import { mensagemDeErro } from '../../core/erros';
import { DataBrPipe, MesBrPipe, ReaisPipe } from '../../core/formatos';
import { Apartamento, Cobranca, Conta, TIPOS_COBRANCA_DO_MES } from '../../core/modelos';
import { compararValores as ordem } from '../../core/ordenacao';
import { PedidosSenhaService } from '../../core/pedidos-senha.service';

/** Cobrança do mês (aluguel + água + condomínio + IPTU) que ainda não foi paga inteira. */
interface MesEmAberto {
  referencia: string;
  apartamentoId: number;
  apartamento: string;
  total: number; // sem os centavos
  falta: number;
  vencimento: string;
  vencida: boolean;
}

interface InternetEmAberto {
  cobranca: Cobranca;
  referencia: string;
  vencimento: string | null;
  vencida: boolean;
}

function hojeIso(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
}

function somar(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}

/**
 * Pendências do painel do administrador: o que falta receber e o que falta fazer.
 * Das mais antigas para as mais novas.
 */
@Component({
  selector: 'app-pendencias',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DataBrPipe, MesBrPipe, ReaisPipe],
  templateUrl: './pendencias.html',
})
export class Pendencias implements OnInit {
  private readonly api = inject(ApiService);
  protected readonly dialogo = inject(Dialogo);
  protected readonly pedidos = inject(PedidosSenhaService);

  protected readonly contas = signal<Conta[]>([]);
  protected readonly apartamentos = signal<Apartamento[]>([]);
  protected readonly carregando = signal(true);
  protected readonly erro = signal<string | null>(null);

  /** O mês que deveria estar fechado agora: em dezembro, novembro (vence 05/12). */
  protected readonly mesDaVez = mesAnterior();
  private readonly hoje = hojeIso();

  ngOnInit(): void {
    this.pedidos.carregar();
    this.api.listarApartamentos().subscribe((lista) => this.apartamentos.set(lista));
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

  /** Cobranças do mês com algo em aberto (a regra dos centavos vale aqui também). */
  protected readonly mesesEmAberto = computed<MesEmAberto[]>(() => {
    const grupos = new Map<string, { item: MesEmAberto; soma: number; pago: number; vencGerado: string | null }>();
    for (const conta of this.contas()) {
      if (!TIPOS_COBRANCA_DO_MES.includes(conta.tipo)) continue;
      for (const cobranca of conta.cobrancas) {
        const chave = `${conta.referencia}|${cobranca.apartamento_id}`;
        let grupo = grupos.get(chave);
        if (!grupo) {
          grupo = {
            item: {
              referencia: conta.referencia,
              apartamentoId: cobranca.apartamento_id,
              apartamento: cobranca.apartamento_numero,
              total: 0,
              falta: 0,
              vencimento: '',
              vencida: false,
            },
            soma: 0,
            pago: 0,
            vencGerado: null,
          };
          grupos.set(chave, grupo);
        }
        grupo.soma = somar(grupo.soma, cobranca.valor);
        if (cobranca.paga) grupo.pago = somar(grupo.pago, cobranca.valor);
        if (conta.tipo !== 'agua' && conta.vencimento) grupo.vencGerado = conta.vencimento;
      }
    }

    const lista: MesEmAberto[] = [];
    for (const { item, soma, pago, vencGerado } of grupos.values()) {
      item.total = semCentavos(soma);
      item.falta = faltaPagar(item.total, pago);
      if (!item.falta) continue;
      item.vencimento = vencGerado ?? vencimentoDoMes(item.referencia);
      item.vencida = item.vencimento < this.hoje;
      lista.push(item);
    }
    return lista.sort((a, b) => a.referencia.localeCompare(b.referencia) || ordem(a.apartamento, b.apartamento));
  });

  protected readonly internetEmAberto = computed<InternetEmAberto[]>(() => {
    const lista: InternetEmAberto[] = [];
    for (const conta of this.contas()) {
      if (conta.tipo !== 'internet') continue;
      for (const cobranca of conta.cobrancas) {
        if (cobranca.paga) continue;
        lista.push({
          cobranca,
          referencia: conta.referencia,
          vencimento: conta.vencimento,
          vencida: !!conta.vencimento && conta.vencimento < this.hoje,
        });
      }
    }
    return lista.sort(
      (a, b) => a.referencia.localeCompare(b.referencia) || ordem(a.cobranca.apartamento_numero, b.cobranca.apartamento_numero),
    );
  });

  protected readonly faltaMes = computed(() => this.mesesEmAberto().reduce((s, m) => somar(s, m.falta), 0));
  protected readonly faltaInternet = computed(() =>
    this.internetEmAberto().reduce((s, i) => somar(s, i.cobranca.valor), 0),
  );

  /** O que falta fazer no mês da vez: gerar cobranças, lançar a água, enviar contas de luz. */
  protected readonly tarefas = computed(() => {
    const doMes = this.contas().filter((c) => c.referencia === this.mesDaVez);
    const tarefas: string[] = [];
    if (!doMes.some((c) => TIPOS_COBRANCA_DO_MES.includes(c.tipo) && c.tipo !== 'agua')) {
      tarefas.push('As cobranças do mês ainda não foram geradas.');
    }
    if (!doMes.some((c) => c.tipo === 'agua')) {
      tarefas.push('A conta de água ainda não foi lançada.');
    }
    const comLuz = new Set(doMes.filter((c) => c.tipo === 'energia').map((c) => c.apartamento_numero));
    const semLuz = this.apartamentos()
      .filter((a) => a.ativo && a.instalacao_rge && !comLuz.has(a.numero))
      .map((a) => a.numero)
      .sort(ordem);
    if (semLuz.length) {
      tarefas.push(`Falta enviar a conta de luz: ${semLuz.join(', ')}.`);
    }
    return tarefas;
  });

  protected readonly nada = computed(
    () =>
      !this.carregando() &&
      !this.mesesEmAberto().length &&
      !this.internetEmAberto().length &&
      !this.tarefas().length &&
      !this.pedidos.quantidade(),
  );

  async marcarMes(item: MesEmAberto): Promise<void> {
    if (!(await this.dialogo.confirmar(`Marcar como paga a cobrança de ${item.referencia.split('-').reverse().join('/')} do apartamento ${item.apartamento}?`))) return;
    this.api.marcarMesPago(item.referencia, item.apartamentoId, true).subscribe({
      next: (atualizadas) => {
        this.atualizar(atualizadas);
        this.dialogo.sucesso(`Apto ${item.apartamento}: cobrança paga`);
      },
      error: (erro) => this.erro.set(mensagemDeErro(erro)),
    });
  }

  marcarInternet(item: InternetEmAberto): void {
    this.api.marcarCobranca(item.cobranca.id, true).subscribe({
      next: (atualizada) => {
        this.atualizar([atualizada]);
        this.dialogo.sucesso(`Apto ${item.cobranca.apartamento_numero}: internet paga`);
      },
      error: (erro) => this.erro.set(mensagemDeErro(erro)),
    });
  }

  private atualizar(novas: Conta[]): void {
    const porId = new Map(novas.map((c) => [c.id, c]));
    this.contas.update((lista) => lista.map((c) => porId.get(c.id) ?? c));
  }
}
