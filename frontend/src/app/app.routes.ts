import { Routes } from '@angular/router';

import { administradoraGuard, logadoGuard, trocaDeSenhaGuard, visitanteGuard } from './core/guards';

const sufixo = ' | ImovelConta';

/**
 * Rotas do sistema. Cada página é carregada só quando é aberta (loadComponent = lazy loading),
 * então o carregamento inicial fica menor.
 */
export const routes: Routes = [
  {
    path: '',
    title: 'ImovelConta',
    loadComponent: () => import('./paginas/inicio/inicio').then((m) => m.Inicio),
  },
  {
    path: 'privacidade',
    title: 'Privacidade' + sufixo,
    loadComponent: () => import('./paginas/privacidade/privacidade').then((m) => m.Privacidade),
  },
  {
    path: 'login',
    title: 'Entrar' + sufixo,
    canActivate: [visitanteGuard],
    loadComponent: () => import('./paginas/login/login').then((m) => m.Login),
  },
  {
    path: 'painel',
    title: 'Painel' + sufixo,
    canActivate: [logadoGuard],
    loadComponent: () => import('./paginas/painel/painel').then((m) => m.PainelMorador),
  },
  {
    path: 'itens',
    title: 'Itens emprestados' + sufixo,
    canActivate: [logadoGuard],
    loadComponent: () => import('./paginas/itens/itens').then((m) => m.ItensEmprestados),
  },
  {
    path: 'trocar-senha',
    title: 'Trocar senha' + sufixo,
    canActivate: [trocaDeSenhaGuard],
    loadComponent: () => import('./paginas/trocar-senha/trocar-senha').then((m) => m.TrocarSenha),
  },
  {
    path: 'admin',
    canActivate: [administradoraGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'apartamentos' },
      {
        path: 'apartamentos',
        title: 'Apartamentos' + sufixo,
        loadComponent: () => import('./paginas/admin/apartamentos/apartamentos').then((m) => m.Apartamentos),
      },
      {
        path: 'apartamentos/:id',
        title: 'Editar apartamento' + sufixo,
        loadComponent: () =>
          import('./paginas/admin/apartamento-editar/apartamento-editar').then((m) => m.ApartamentoEditar),
      },
      {
        path: 'moradores',
        title: 'Moradores(as)' + sufixo,
        loadComponent: () => import('./paginas/admin/moradores/moradores').then((m) => m.Moradores),
      },
      {
        path: 'moradores/:id/painel',
        title: 'Painel do(a) morador(a)' + sufixo,
        loadComponent: () => import('./paginas/painel/painel').then((m) => m.PainelMorador),
      },
      {
        path: 'moradores/:id/itens',
        title: 'Itens emprestados' + sufixo,
        loadComponent: () => import('./paginas/itens/itens').then((m) => m.ItensEmprestados),
      },
      {
        path: 'moradores/:id',
        title: 'Editar morador(a)' + sufixo,
        loadComponent: () => import('./paginas/admin/morador-editar/morador-editar').then((m) => m.MoradorEditar),
      },
      {
        path: 'contas',
        title: 'Contas do mês' + sufixo,
        loadComponent: () => import('./paginas/admin/contas/contas').then((m) => m.Contas),
      },
      {
        path: 'historico',
        title: 'Histórico' + sufixo,
        loadComponent: () => import('./paginas/admin/historico/historico').then((m) => m.Historico),
      },
      {
        path: 'wifi',
        title: 'Wi-Fi' + sufixo,
        loadComponent: () => import('./paginas/admin/wifi/wifi').then((m) => m.Wifi),
      },
      {
        path: 'avisos',
        title: 'Avisos' + sufixo,
        loadComponent: () => import('./paginas/admin/avisos/avisos').then((m) => m.Avisos),
      },
      {
        path: 'administradores',
        title: 'Administradores' + sufixo,
        loadComponent: () => import('./paginas/admin/administradoras/administradoras').then((m) => m.Administradoras),
      },
      {
        path: 'predio',
        title: 'Prédio' + sufixo,
        loadComponent: () => import('./paginas/admin/predio/predio').then((m) => m.PredioPagina),
      },
    ],
  },
  {
    path: '**',
    title: 'Página não encontrada' + sufixo,
    loadComponent: () => import('./paginas/nao-encontrada/nao-encontrada').then((m) => m.NaoEncontrada),
  },
];
