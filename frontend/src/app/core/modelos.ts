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
  divide_taxa_agua: boolean; // entra na divisão da taxa de serviço da água
  valor_aluguel: number | null;
  aluguel_desde: string | null; // "AAAA-MM-DD"
  valor_condominio: number | null;
  valor_iptu: number | null; // parcela mensal
  valor_internet: number | null;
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
  divide_taxa_agua?: boolean; // não enviado = mantém
  // Valores mensais (texto, para aceitar "1.200,00"). Não enviado = mantém; vazio = não cobra.
  valor_aluguel?: string;
  aluguel_desde?: string; // "AAAA-MM-DD" ou vazio
  valor_condominio?: string;
  valor_iptu?: string;
  valor_internet?: string;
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

// ---------- Wi-Fi ----------

export interface RedeWifi {
  id: number;
  nome: string;
  senha: string | null;
  apartamentos: { id: number; numero: string }[];
}

export interface RedeWifiEntrada {
  nome: string;
  senha: string;
  apartamento_ids: number[];
}

// ---------- Contas ----------

export type TipoConta = 'energia' | 'agua' | 'aluguel' | 'condominio' | 'iptu' | 'internet';

export interface Cobranca {
  id: number;
  apartamento_id: number;
  apartamento_numero: string;
  valor: number;
  taxa: number; // água: parte da taxa de serviço
  consumo: number; // água: parte do consumo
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
  taxa_servico: number; // água: quanto do total é taxa de serviço
  tem_pdf: boolean; // aluguel, condomínio, IPTU e internet não têm PDF
  apartamento_numero: string | null; // luz: o apartamento da conta
  nome_original: string | null;
  criado_em: string;
  cobrancas: Cobranca[];
}

/** Resposta de uma conta de luz enviada no lote. */
/** Itens que formam a cobrança única do mês. A internet é separada; a luz é paga à RGE. */
export const TIPOS_COBRANCA_DO_MES: readonly string[] = ['aluguel', 'agua', 'condominio', 'iptu'];

/** Uma linha da divisão da água, para conferir antes de lançar. */
export interface ParteAgua {
  apartamento_numero: string;
  qtd_moradores: number | null;
  taxa: number;
  consumo: number;
  valor: number;
}

/** O que o sistema leu do PDF da água (nada é gravado ao ler). */
export interface LeituraAgua {
  agua: number | null;
  esgoto: number | null;
  taxa: number | null; // serviço básico
  total: number | null;
  referencia_fatura: string | null; // mês impresso na fatura
  referencia_sugerida: string | null; // mês do vencimento
  vencimento: string | null;
  apartamentos_taxa: number;
  total_moradores: number;
  divisao: ParteAgua[];
  soma: number;
  avisos: string[];
}

export interface LuzAutomatica {
  conta: Conta;
  apartamento_numero: string;
  vencimento_lido: boolean; // o vencimento veio do PDF
}

export interface GerarMesResultado {
  contas: Conta[];
  mensagem: string;
}

export interface ContaEntrada {
  tipo: 'energia' | 'agua';
  referencia: string;
  valor: string; // só na água; texto, para aceitar "87,40"
  vencimento: string;
  taxa_servico: string; // só na água; texto, para aceitar "45,00"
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
  taxa: number;
  consumo: number;
  valor_total: number;
  tem_pdf: boolean;
  paga: boolean;
}

/** Conta de luz enviada para a moradora: só o PDF, sem valor nem situação. */
export interface ContaDeLuz {
  conta_id: number;
  referencia: string;
  vencimento: string | null;
  apartamento_numero: string;
}

// ---------- Painel do(a) morador(a) ----------

export interface Painel {
  usuario: UsuarioSessao;
  apartamentos: {
    id: number;
    numero: string;
    itens: Pick<Item, 'nome' | 'tipo_nome' | 'descricao' | 'numero_serie' | 'quantidade'>[];
    valor_aluguel: number | null;
    valor_internet: number | null;
    redes_wifi: { nome: string; senha: string | null }[];
  }[];
  endereco: Omit<Predio, 'cep' | 'preenchido'> | null;
  avisos: Pick<Aviso, 'id' | 'titulo' | 'texto' | 'criado_em'>[];
  contas: ContaDoMorador[];
  contas_de_luz: ContaDeLuz[];
}
