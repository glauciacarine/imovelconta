/**
 * Formato dos dados que chegam e saem da API.
 * Os nomes são os mesmos dos esquemas Pydantic do back-end (app/api/esquemas.py).
 */

export interface UsuarioSessao {
  id: number;
  nome: string;
  administrador: boolean;
  trocar_senha: boolean; // entrou com senha provisória: precisa criar a própria
}

// ---------- Pedidos de nova senha ("Esqueci minha senha") ----------

export interface PedidoDeSenha {
  id: number;
  usuario_id: number;
  nome: string;
  apartamento_numero: string | null;
  criado_em: string;
}

export interface SenhaProvisoria {
  senha: string;
}

// ---------- Itens emprestados ----------

export interface Item {
  id: number;
  nome: string;
  tipo: string;
  tipo_nome: string;
  descricao: string | null;
  numero_serie: string | null;
  data_entrega: string | null; // "AAAA-MM-DD"
  quantidade: number;
}

export interface ItemEntrada {
  nome: string;
  tipo: string;
  descricao: string;
  numero_serie: string;
  data_entrega: string;
  quantidade: number;
}

export interface TipoItem {
  codigo: string;
  nome: string;
}

// ---------- Apartamentos ----------

export interface Apartamento {
  id: number;
  numero: string;
  descricao: string | null;
  qtd_moradores: number | null;
  instalacao_rge: string | null;
  ativo: boolean;
}

export interface ApartamentoDetalhe extends Apartamento {
  itens: Item[];
}

export interface ApartamentoEntrada {
  numero: string;
  descricao: string;
  instalacao_rge: string;
  qtd_moradores: string; // texto, para aceitar "1,5"
  ativo: boolean;
}

// ---------- Moradores(as) ----------

export interface Morador {
  id: number;
  nome: string;
  email: string | null;
  login: string | null;
  ativo: boolean;
  administrador: boolean;
  principal: boolean;
  trocar_senha: boolean;
  apartamento_id: number | null;
  apartamento_numero: string | null;
}

export interface MoradorDetalhe extends Morador {
  qtd_moradores: number | null;
}

export interface MoradorEntrada {
  nome: string;
  email: string;
  login: string;
  senha: string;
  apartamento_id: number | null;
  principal: boolean;
  qtd_moradores: string;
  ativo: boolean;
}

// ---------- Prédio ----------

export interface Predio {
  nome: string | null;
  logradouro: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
  cep_formatado: string;
  preenchido: boolean;
}

export type PredioEntrada = Pick<Predio, 'nome' | 'logradouro' | 'numero' | 'bairro' | 'cidade' | 'uf' | 'cep'>;

// ---------- Avisos ----------

export interface Aviso {
  id: number;
  titulo: string;
  texto: string;
  apartamento_id: number | null;
  apartamento_numero: string | null;
  visivel: boolean;
  criado_em: string;
  posicao: number;
}

export interface AvisoEntrada {
  titulo: string;
  texto: string;
  apartamento_id: number | null; // null = para todos
}

// ---------- Administradoras ----------

export interface Administradora {
  id: number;
  nome: string;
  email: string | null;
  login: string | null;
  ativo: boolean;
  trocar_senha: boolean;
  e_voce: boolean; // é quem está logada
}

export interface AdministradoraEntrada {
  nome: string;
  email: string;
  login: string;
}

export interface AdministradoraCriada {
  administradora: Administradora;
  senha: string; // provisória, aparece uma vez só
}

// ---------- Contas ----------

export type TipoConta = 'energia' | 'agua';

export interface Cobranca {
  id: number;
  apartamento_id: number;
  apartamento_numero: string;
  valor: number;
  qtd_moradores: number | null; // só na água
  paga: boolean;
  paga_em: string | null;
}

export interface Conta {
  id: number;
  tipo: TipoConta;
  tipo_nome: string;
  referencia: string; // "AAAA-MM"
  vencimento: string | null;
  valor_total: number;
  nome_original: string | null;
  criado_em: string;
  cobrancas: Cobranca[];
}

export interface ContaEntrada {
  tipo: TipoConta;
  referencia: string;
  valor: string; // texto, para aceitar "87,40"
  vencimento: string;
  apartamento_id: number | null; // só na energia
  arquivo: File;
}

/** Conta vista pela moradora: o valor é a parte do apartamento dela. */
export interface ContaDoMorador {
  id: number;
  conta_id: number;
  tipo: TipoConta;
  tipo_nome: string;
  referencia: string;
  vencimento: string | null;
  apartamento_numero: string;
  valor: number;
  valor_total: number;
  paga: boolean;
}

// ---------- Painel do(a) morador(a) ----------

export interface Painel {
  usuario: UsuarioSessao;
  apartamentos: {
    id: number;
    numero: string;
    itens: Pick<Item, 'nome' | 'tipo_nome' | 'descricao' | 'numero_serie' | 'quantidade'>[];
  }[];
  endereco: Omit<Predio, 'cep' | 'preenchido'> | null;
  avisos: Pick<Aviso, 'id' | 'titulo' | 'texto' | 'criado_em'>[];
  contas: ContaDoMorador[];
}
