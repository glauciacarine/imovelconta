"""Formato dos dados que entram e saem da API (validados pelo Pydantic).

Os nomes dos campos são os mesmos usados nas interfaces TypeScript do Angular
(frontend/src/app/core/modelos.ts).
"""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class Esquema(BaseModel):
    # Permite montar a resposta direto a partir dos objetos do SQLAlchemy
    model_config = ConfigDict(from_attributes=True)


# ---------- Login ----------

class LoginEntrada(BaseModel):
    identificador: str  # e-mail ou nome de usuário
    senha: str


class TrocaDeSenha(BaseModel):
    senha_atual: str
    nova_senha: str


class UsuarioSessao(Esquema):
    id: int
    nome: str
    administrador: bool
    trocar_senha: bool  # True = entrou com senha provisória e precisa criar a sua


class PedidoDeSenhaEntrada(BaseModel):
    identificador: str  # e-mail ou nome de usuário


class PedidoDeSenha(BaseModel):
    id: int
    usuario_id: int
    nome: str
    apartamento_numero: str | None
    criado_em: datetime


class SenhaProvisoria(BaseModel):
    senha: str  # mostrada uma vez só, para a administração passar à pessoa


# ---------- Itens emprestados ----------

class Item(Esquema):
    id: int
    nome: str
    tipo: str
    tipo_nome: str
    descricao: str | None
    numero_serie: str | None
    data_entrega: date | None
    quantidade: int


class ItemEntrada(BaseModel):
    nome: str
    tipo: str = "outro"
    descricao: str | None = None
    numero_serie: str | None = None
    data_entrega: str | None = None  # "AAAA-MM-DD" ou vazio
    quantidade: int | str | None = 1


class TipoItem(BaseModel):
    codigo: str
    nome: str


# ---------- Apartamentos ----------

class Apartamento(Esquema):
    id: int
    numero: str
    descricao: str | None
    qtd_moradores: float | None
    instalacao_rge: str | None
    ativo: bool
    divide_taxa_agua: bool
    valor_aluguel: float | None
    aluguel_desde: date | None
    valor_condominio: float | None
    valor_iptu: float | None  # parcela mensal
    valor_internet: float | None


class ApartamentoDetalhe(Apartamento):
    itens: list[Item]


class ApartamentoEntrada(BaseModel):
    numero: str
    descricao: str | None = None
    instalacao_rge: str | None = None
    qtd_moradores: float | str | None = None  # aceita 1,5
    ativo: bool = True
    divide_taxa_agua: bool | None = None  # não enviado = mantém o atual
    # Valores mensais. Não enviado (None) = mantém o atual; texto vazio = não cobra.
    valor_aluguel: str | None = None
    aluguel_desde: str | None = None  # "AAAA-MM-DD"; não enviado = mantém; vazio = sem data
    valor_condominio: str | None = None
    valor_iptu: str | None = None
    valor_internet: str | None = None


# ---------- Moradores(as) ----------

class Morador(Esquema):
    id: int
    nome: str
    email: str | None
    login: str | None
    ativo: bool
    administrador: bool
    principal: bool
    trocar_senha: bool
    apartamento_id: int | None = None
    apartamento_numero: str | None = None


class MoradorDetalhe(Morador):
    qtd_moradores: float | None = None  # do apartamento da pessoa


class MoradorEntrada(BaseModel):
    nome: str
    email: str | None = None
    login: str | None = None
    senha: str | None = None  # obrigatória no cadastro; na edição, vazia = mantém a atual
    apartamento_id: int | None = None
    principal: bool = False
    qtd_moradores: float | str | None = None
    ativo: bool = True


# ---------- Prédio ----------

class Predio(Esquema):
    nome: str | None
    logradouro: str | None
    numero: str | None
    bairro: str | None
    cidade: str | None
    uf: str | None
    cep: str | None
    cep_formatado: str
    preenchido: bool


class PredioEntrada(BaseModel):
    nome: str | None = None
    logradouro: str | None = None
    numero: str | None = None
    bairro: str | None = None
    cidade: str | None = None
    uf: str | None = None
    cep: str | None = None


# ---------- Avisos ----------

class Aviso(Esquema):
    id: int
    titulo: str
    texto: str
    apartamento_id: int | None
    apartamento_numero: str | None = None
    visivel: bool
    criado_em: date
    posicao: int


class AvisoEntrada(BaseModel):
    titulo: str
    texto: str
    apartamento_id: int | None = None  # vazio = para todos


class OrdemAvisos(BaseModel):
    ids: list[int]


class MoverAviso(BaseModel):
    direcao: str  # "cima" ou "baixo"


# ---------- Administradoras ----------

class Administradora(BaseModel):
    id: int
    nome: str
    email: str | None
    login: str | None
    ativo: bool
    trocar_senha: bool
    e_voce: bool  # é a pessoa que está logada (não pode desativar a si mesma)


class AdministradoraEntrada(BaseModel):
    nome: str
    email: str | None = None
    login: str | None = None


class AdministradoraCriada(BaseModel):
    administradora: Administradora
    senha: str  # provisória, mostrada uma vez só


# ---------- Wi-Fi ----------

class ApartamentoDaRede(Esquema):
    id: int
    numero: str


class RedeWifi(Esquema):
    id: int
    nome: str
    senha: str | None
    apartamentos: list[ApartamentoDaRede]


class RedeWifiEntrada(BaseModel):
    nome: str
    senha: str | None = None
    apartamento_ids: list[int] = []


# ---------- Contas ----------

class Cobranca(BaseModel):
    id: int
    apartamento_id: int
    apartamento_numero: str
    valor: float
    taxa: float  # água: parte da taxa de serviço
    consumo: float  # água: parte do consumo
    qtd_moradores: float | None  # só na água
    paga: bool
    paga_em: date | None


class Conta(BaseModel):
    id: int
    tipo: str
    tipo_nome: str
    referencia: str  # "AAAA-MM"
    vencimento: date | None
    valor_total: float
    taxa_servico: float  # água: quanto do total é taxa de serviço
    tem_pdf: bool
    apartamento_numero: str | None  # luz: o apartamento da conta
    nome_original: str | None
    criado_em: datetime
    cobrancas: list[Cobranca]


class MarcarPaga(BaseModel):
    paga: bool


class MarcarMesPago(BaseModel):
    """Marca (ou desmarca) a cobrança do mês inteira de um apartamento."""
    referencia: str  # "AAAA-MM"
    apartamento_id: int
    paga: bool


class ParteAgua(BaseModel):
    apartamento_numero: str
    qtd_moradores: float | None
    taxa: float
    consumo: float
    valor: float


class LeituraAgua(BaseModel):
    """O que foi lido do PDF da água, com a divisão para conferir antes de lançar."""
    agua: float | None
    esgoto: float | None
    taxa: float | None  # serviço básico
    total: float | None
    referencia_fatura: str | None  # mês impresso na fatura ("AAAA-MM")
    referencia_sugerida: str | None  # mês em que a água entra na cobrança (o da fatura)
    vencimento: date | None
    apartamentos_taxa: int  # entre quantos apartamentos a taxa é dividida
    total_moradores: float
    divisao: list[ParteAgua]
    soma: float
    avisos: list[str]


class LuzAutomatica(BaseModel):
    """Resultado de uma conta de luz enviada no lote."""
    conta: Conta
    apartamento_numero: str
    vencimento_lido: bool  # o vencimento veio do PDF (e não do campo padrão)


class GerarMes(BaseModel):
    referencia: str  # "AAAA-MM"
    vencimento: str | None = None


class GerarMesResultado(BaseModel):
    contas: list[Conta]
    mensagem: str


# ---------- Painel do(a) morador(a) ----------
# Repare: aqui não aparece o número de moradores (qtd_moradores),
# que é uma informação só da administração.

class ItemDoMorador(Esquema):
    nome: str
    tipo_nome: str
    descricao: str | None
    numero_serie: str | None
    quantidade: int


class RedeDoMorador(Esquema):
    nome: str
    senha: str | None


class ApartamentoDoMorador(Esquema):
    id: int
    numero: str
    itens: list[ItemDoMorador]
    # Valores mensais, para a moradora saber quanto vem antes de a cobrança ser gerada
    valor_aluguel: float | None
    valor_internet: float | None
    # Wi-Fi: só os apartamentos da própria pessoa chegam aqui
    redes_wifi: list["RedeDoMorador"]


class AvisoDoMorador(Esquema):
    id: int
    titulo: str
    texto: str
    criado_em: date


class Endereco(Esquema):
    nome: str | None
    logradouro: str | None
    numero: str | None
    bairro: str | None
    cidade: str | None
    uf: str | None
    cep_formatado: str


class ContaDoMorador(BaseModel):
    """Uma conta vista pela moradora: o valor é só a parte do apartamento dela."""
    id: int  # id da cobrança
    conta_id: int  # usado para baixar o PDF
    tipo: str
    tipo_nome: str
    referencia: str
    vencimento: date | None
    apartamento_numero: str
    valor: float  # a parte do apartamento
    taxa: float  # água: quanto dessa parte é taxa de serviço
    consumo: float  # água: quanto dessa parte é consumo
    valor_total: float  # o total da conta (na água, do prédio todo)
    tem_pdf: bool
    paga: bool


class ContaDeLuz(BaseModel):
    """Conta de luz enviada para a moradora: só para ver e baixar o PDF."""
    conta_id: int
    referencia: str
    vencimento: date | None
    apartamento_numero: str


class Painel(BaseModel):
    usuario: UsuarioSessao
    apartamentos: list[ApartamentoDoMorador]
    endereco: Endereco | None
    avisos: list[AvisoDoMorador]
    contas: list[ContaDoMorador]
    contas_de_luz: list[ContaDeLuz]


class Ok(BaseModel):
    ok: bool = True
