import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  Administradora,
  AdministradoraCriada,
  AdministradoraEntrada,
  Apartamento,
  ApartamentoDetalhe,
  ApartamentoEntrada,
  Aviso,
  AvisoEntrada,
  Conta,
  ContaEntrada,
  GerarMesResultado,
  LeituraAgua,
  LuzAutomatica,
  Item,
  ItemEntrada,
  Morador,
  MoradorDetalhe,
  MoradorEntrada,
  Painel,
  RedeWifi,
  RedeWifiEntrada,
  PedidoDeSenha,
  Predio,
  PredioEntrada,
  SenhaProvisoria,
  TipoItem,
} from './modelos';

/**
 * Todas as chamadas à API do ImovelConta num lugar só.
 * Cada método devolve um Observable; quem chama faz o subscribe.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // ---------- Painel do(a) morador(a) ----------

  painel(): Observable<Painel> {
    return this.http.get<Painel>('/api/painel');
  }

  /** Painel de uma moradora, para a administração ver como ela vê. */
  painelDe(usuarioId: number): Observable<Painel> {
    return this.http.get<Painel>(`/api/admin/moradores/${usuarioId}/painel`);
  }

  // ---------- Apartamentos ----------

  private readonly apartamentos = '/api/admin/apartamentos';

  listarApartamentos(): Observable<Apartamento[]> {
    return this.http.get<Apartamento[]>(this.apartamentos);
  }

  buscarApartamento(id: number): Observable<ApartamentoDetalhe> {
    return this.http.get<ApartamentoDetalhe>(`${this.apartamentos}/${id}`);
  }

  criarApartamento(dados: ApartamentoEntrada): Observable<Apartamento> {
    return this.http.post<Apartamento>(this.apartamentos, dados);
  }

  atualizarApartamento(id: number, dados: ApartamentoEntrada): Observable<Apartamento> {
    return this.http.put<Apartamento>(`${this.apartamentos}/${id}`, dados);
  }

  excluirApartamento(id: number): Observable<unknown> {
    return this.http.delete(`${this.apartamentos}/${id}`);
  }

  tiposDeItem(): Observable<TipoItem[]> {
    return this.http.get<TipoItem[]>(`${this.apartamentos}/tipos-item`);
  }

  adicionarItem(apartamentoId: number, dados: ItemEntrada): Observable<Item> {
    return this.http.post<Item>(`${this.apartamentos}/${apartamentoId}/itens`, dados);
  }

  excluirItem(apartamentoId: number, itemId: number): Observable<unknown> {
    return this.http.delete(`${this.apartamentos}/${apartamentoId}/itens/${itemId}`);
  }

  // ---------- Moradores(as) ----------

  private readonly moradores = '/api/admin/moradores';

  listarMoradores(): Observable<Morador[]> {
    return this.http.get<Morador[]>(this.moradores);
  }

  buscarMorador(id: number): Observable<MoradorDetalhe> {
    return this.http.get<MoradorDetalhe>(`${this.moradores}/${id}`);
  }

  criarMorador(dados: MoradorEntrada): Observable<Morador> {
    return this.http.post<Morador>(this.moradores, dados);
  }

  atualizarMorador(id: number, dados: MoradorEntrada): Observable<Morador> {
    return this.http.put<Morador>(`${this.moradores}/${id}`, dados);
  }

  alternarMorador(id: number): Observable<Morador> {
    return this.http.post<Morador>(`${this.moradores}/${id}/alternar`, {});
  }

  excluirMorador(id: number): Observable<unknown> {
    return this.http.delete(`${this.moradores}/${id}`);
  }

  gerarSenhaProvisoria(id: number): Observable<SenhaProvisoria> {
    return this.http.post<SenhaProvisoria>(`${this.moradores}/${id}/senha-provisoria`, {});
  }

  // ---------- Pedidos de nova senha ----------

  listarPedidosDeSenha(): Observable<PedidoDeSenha[]> {
    return this.http.get<PedidoDeSenha[]>('/api/admin/pedidos-senha');
  }

  descartarPedidoDeSenha(id: number): Observable<unknown> {
    return this.http.post(`/api/admin/pedidos-senha/${id}/descartar`, {});
  }

  // ---------- Prédio ----------

  predio(): Observable<Predio> {
    return this.http.get<Predio>('/api/admin/predio');
  }

  salvarPredio(dados: PredioEntrada): Observable<Predio> {
    return this.http.put<Predio>('/api/admin/predio', dados);
  }

  // ---------- Avisos ----------

  private readonly avisos = '/api/admin/avisos';

  listarAvisos(): Observable<Aviso[]> {
    return this.http.get<Aviso[]>(this.avisos);
  }

  criarAviso(dados: AvisoEntrada): Observable<Aviso> {
    return this.http.post<Aviso>(this.avisos, dados);
  }

  atualizarAviso(id: number, dados: AvisoEntrada): Observable<Aviso> {
    return this.http.put<Aviso>(`${this.avisos}/${id}`, dados);
  }

  alternarAviso(id: number): Observable<Aviso> {
    return this.http.post<Aviso>(`${this.avisos}/${id}/alternar`, {});
  }

  moverAviso(id: number, direcao: 'cima' | 'baixo'): Observable<Aviso[]> {
    return this.http.post<Aviso[]>(`${this.avisos}/${id}/mover`, { direcao });
  }

  salvarOrdemDosAvisos(ids: number[]): Observable<Aviso[]> {
    return this.http.put<Aviso[]>(`${this.avisos}/ordem`, { ids });
  }

  excluirAviso(id: number): Observable<unknown> {
    return this.http.delete(`${this.avisos}/${id}`);
  }

  // ---------- Contas ----------

  private readonly contas = '/api/admin/contas';

  listarContas(): Observable<Conta[]> {
    return this.http.get<Conta[]>(this.contas);
  }

  /** Envia a conta com o PDF. Arquivo vai como formulário (multipart), e não como JSON. */
  lancarConta(dados: ContaEntrada): Observable<Conta> {
    const form = new FormData();
    form.append('tipo', dados.tipo);
    form.append('referencia', dados.referencia);
    form.append('valor', dados.valor);
    form.append('vencimento', dados.vencimento);
    form.append('taxa_servico', dados.taxa_servico);
    if (dados.apartamento_id !== null) {
      form.append('apartamento_id', String(dados.apartamento_id));
    }
    form.append('arquivo', dados.arquivo);
    return this.http.post<Conta>(this.contas, form);
  }

  /** Lê o PDF da água e devolve os valores e a divisão. Não grava nada. */
  lerAgua(arquivo: File): Observable<LeituraAgua> {
    const form = new FormData();
    form.append('arquivo', arquivo);
    return this.http.post<LeituraAgua>(`${this.contas}/agua/ler`, form);
  }

  /** Envia uma conta de luz; o sistema descobre o apartamento pelo número da instalação. */
  luzAutomatica(referencia: string, vencimento: string, arquivo: File): Observable<LuzAutomatica> {
    const form = new FormData();
    form.append('referencia', referencia);
    form.append('vencimento', vencimento);
    form.append('arquivo', arquivo);
    return this.http.post<LuzAutomatica>(`${this.contas}/luz-automatica`, form);
  }

  /** Cria as cobranças de aluguel, condomínio, IPTU e internet do mês. */
  gerarCobrancasDoMes(referencia: string, vencimento: string): Observable<GerarMesResultado> {
    return this.http.post<GerarMesResultado>(`${this.contas}/gerar-mes`, { referencia, vencimento });
  }

  /** Cobrança única do mês (aluguel, água, condomínio e IPTU): marca tudo de uma vez. */
  marcarMesPago(referencia: string, apartamentoId: number, paga: boolean): Observable<Conta[]> {
    return this.http.post<Conta[]>(`${this.contas}/mes/paga`, { referencia, apartamento_id: apartamentoId, paga });
  }

  marcarCobranca(cobrancaId: number, paga: boolean): Observable<Conta> {
    return this.http.post<Conta>(`${this.contas}/cobrancas/${cobrancaId}/paga`, { paga });
  }

  excluirConta(id: number): Observable<unknown> {
    return this.http.delete(`${this.contas}/${id}`);
  }

  /** Endereço do PDF (serve para a administração e para a moradora). */
  /** Endereço do PDF. Com baixar=true, o navegador salva o arquivo em vez de abrir. */
  enderecoDoPdf(contaId: number, baixar = false): string {
    return `/api/contas/${contaId}/pdf${baixar ? '?baixar=true' : ''}`;
  }

  // ---------- Administradoras ----------

  private readonly administradoras = '/api/admin/administradoras';

  listarAdministradoras(): Observable<Administradora[]> {
    return this.http.get<Administradora[]>(this.administradoras);
  }

  criarAdministradora(dados: AdministradoraEntrada): Observable<AdministradoraCriada> {
    return this.http.post<AdministradoraCriada>(this.administradoras, dados);
  }

  atualizarAdministradora(id: number, dados: AdministradoraEntrada): Observable<Administradora> {
    return this.http.put<Administradora>(`${this.administradoras}/${id}`, dados);
  }

  alternarAdministradora(id: number): Observable<Administradora> {
    return this.http.post<Administradora>(`${this.administradoras}/${id}/alternar`, {});
  }

  senhaProvisoriaDeAdministradora(id: number): Observable<SenhaProvisoria> {
    return this.http.post<SenhaProvisoria>(`${this.administradoras}/${id}/senha-provisoria`, {});
  }

  // ---------- Wi-Fi ----------

  private readonly wifi = '/api/admin/wifi';

  listarRedes(): Observable<RedeWifi[]> {
    return this.http.get<RedeWifi[]>(this.wifi);
  }

  criarRede(dados: RedeWifiEntrada): Observable<RedeWifi> {
    return this.http.post<RedeWifi>(this.wifi, dados);
  }

  atualizarRede(id: number, dados: RedeWifiEntrada): Observable<RedeWifi> {
    return this.http.put<RedeWifi>(`${this.wifi}/${id}`, dados);
  }

  excluirRede(id: number): Observable<unknown> {
    return this.http.delete(`${this.wifi}/${id}`);
  }
}
