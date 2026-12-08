import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Topo } from './layout/topo';

/** Componente raiz: topo, a página da rota atual e o rodapé. */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Topo],
  templateUrl: './app.html',
})
export class App {}
