import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  Apartamento,
  ApartamentoDetalhe,
  ApartamentoEntrada,
  Aviso,
  AvisoEntrada,
  Item,
  ItemEntrada,
  Morador,
  MoradorDetalhe,
  MoradorEntrada,
  Painel,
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
}
