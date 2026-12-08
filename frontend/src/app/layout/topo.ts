import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { Logotipo } from '../compartilhado/logotipo';
import { AuthService } from '../core/auth.service';
import { PedidosSenhaService } from '../core/pedidos-senha.service';

/** Barra do topo: logotipo e menu, que muda conforme quem está logado. */
@Component({
  selector: 'app-topo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, Logotipo],
  templateUrl: './topo.html',
})
export class Topo {
  protected readonly auth = inject(AuthService);
  protected readonly pedidos = inject(PedidosSenhaService);
  private readonly router = inject(Router);

  constructor() {
    // Quando a administradora entra, busca os pedidos de senha para mostrar no menu
    effect(() => {
      if (this.auth.administradora() && !this.auth.precisaTrocarSenha()) {
        untracked(() => this.pedidos.carregar());
      }
    });
  }

  sair(): void {
    this.pedidos.limpar();
    this.auth.sair().subscribe({
      complete: () => this.router.navigate(['/login']),
      error: () => this.router.navigate(['/login']),
    });
  }
}
