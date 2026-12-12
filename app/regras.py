"""Regras de negócio do ImovelConta.

Ficam separadas das rotas da API (app/api) para o código ficar organizado:
as rotas recebem e devolvem os dados, e as regras ficam aqui.
"""
import unicodedata
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.models import TIPOS_CONSUMO, Apartamento, Aviso, Cobranca, Morador, Predio, Usuario, UsuarioApartamento
from app.security import login_valido


# ---------- Conversões e conferências de campos ----------

def ler_instalacao(texto: str | None) -> tuple[str | None, str | None]:
    """Limpa o número da instalação RGE. Devolve (numero, erro)."""
    texto = (texto or "").strip().replace(" ", "").replace(".", "").replace("-", "")
    if not texto:
        return None, None
    if not texto.isdigit() or len(texto) > 30:
        return None, "A instalação RGE deve ter só números."
    return texto, None


def ler_qtd_moradores(texto) -> tuple[float | None, str | None]:
    """Converte o número de moradores (aceita 1,5). Devolve (quantidade, erro)."""
    texto = "" if texto is None else str(texto).strip().replace(",", ".")
    if not texto:
        return None, None
    try:
        quantidade = round(float(texto), 2)
    except ValueError:
        return None, "Número de moradores inválido. Use, por exemplo, 2 ou 1,5."
    if not 0 <= quantidade <= 50:
        return None, "O número de moradores deve ficar entre 0 e 50."
    return quantidade, None


def ler_quantidade_item(texto) -> tuple[int | None, str | None]:
    texto = "" if texto is None else str(texto).strip()
    texto = texto or "1"
    if not texto.isdigit() or not 1 <= int(texto) <= 999:
        return None, "A quantidade deve ser um número inteiro (de 1 a 999)."
    return int(texto), None


def ler_data(texto: str | None) -> tuple[date | None, str | None]:
    texto = (texto or "").strip()
    if not texto:
        return None, None
    try:
        return date.fromisoformat(texto), None
    except ValueError:
        return None, "Data de entrega inválida."


def instalacao_em_uso(db: Session, instalacao: str, ignorar_id: int | None = None) -> Apartamento | None:
    consulta = db.query(Apartamento).filter(Apartamento.instalacao_rge == instalacao)
    if ignorar_id is not None:
        consulta = consulta.filter(Apartamento.id != ignorar_id)
    return consulta.first()


# ---------- Ordenação ----------

def chave_numero(numero: str):
    """Ordena "101" < "205" < "Cond" (números primeiro, como números)."""
    return (0, int(numero), "") if numero.isdigit() else (1, 0, numero.casefold())


def chave_texto(texto: str) -> str:
    """Ordem alfabética ignorando acentos e maiúsculas (Ângela fica junto de Ana)."""
    sem_acento = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in sem_acento if not unicodedata.combining(c)).casefold()


def texto_ou_vazio(texto: str | None):
    return chave_texto(texto) if texto and texto.strip() else None


def ordenar(itens: list, chave, direcao: str, desempate) -> list:
    """Ordena pela coluna escolhida.

    - chave: função que devolve o valor da coluna (None = campo vazio)
    - desempate: ordem usada entre valores iguais (sempre crescente)
    Campos vazios ficam sempre no fim, em qualquer direção.
    """
    itens = sorted(itens, key=desempate)
    com_valor = [i for i in itens if chave(i) is not None]
    vazios = [i for i in itens if chave(i) is None]
    # A ordenação do Python mantém a ordem anterior entre os empates
    com_valor.sort(key=chave, reverse=direcao == "desc")
    return com_valor + vazios


# ---------- Apartamentos ----------

def conferir_apartamento(
    db: Session, numero: str, instalacao_rge: str | None, qtd_moradores, ignorar_id: int | None = None
):
    """Confere os dados do apartamento. Devolve (numero, instalacao, quantidade, erro)."""
    numero = (numero or "").strip()
    if not numero:
        return numero, None, None, "Informe o número do apartamento."

    repetido = db.query(Apartamento).filter(Apartamento.numero == numero)
    if ignorar_id is not None:
        repetido = repetido.filter(Apartamento.id != ignorar_id)
    if repetido.first():
        return numero, None, None, f"O apartamento {numero} já existe."

    instalacao, erro = ler_instalacao(instalacao_rge)
    if erro:
        return numero, None, None, erro

    if instalacao:
        outro = instalacao_em_uso(db, instalacao, ignorar_id)
        if outro:
            return numero, None, None, f"A instalação {instalacao} já está no apartamento {outro.numero}."

    quantidade, erro = ler_qtd_moradores(qtd_moradores)
    if erro:
        return numero, None, None, erro

    return numero, instalacao, quantidade, None


def motivo_para_nao_excluir_apartamento(db: Session, apartamento: Apartamento) -> str | None:
    """Explica por que o apartamento não pode ser excluído (ou None se pode)."""
    if db.query(Aviso).filter(Aviso.apartamento_id == apartamento.id).first():
        return (
            f"O apartamento {apartamento.numero} tem avisos direcionados a ele. "
            "Exclua ou mude esses avisos antes (em Avisos)."
        )

    if db.query(Cobranca).filter(Cobranca.apartamento_id == apartamento.id).first():
        return (
            f"O apartamento {apartamento.numero} tem contas lançadas. "
            "Para não perder o histórico, desative o apartamento em vez de excluir."
        )

    if apartamento.itens:
        return (
            f"O apartamento {apartamento.numero} tem itens emprestados cadastrados. "
            "Exclua os itens antes (no lápis do apartamento)."
        )

    # Não exclui apartamento com morador(a) ligado(a), para não perder o histórico.
    # Nesse caso, o certo é desativar.
    tem_pessoa = (
        db.query(UsuarioApartamento)
        .filter(UsuarioApartamento.apartamento_id == apartamento.id)
        .first()
    )
    tem_morador = db.query(Morador).filter(Morador.apartamento_id == apartamento.id).first()
    if tem_pessoa or tem_morador:
        return (
            f"O apartamento {apartamento.numero} tem moradores(as) ligados(as) a ele e não pode ser "
            "excluído. Se ele não está mais em uso, clique no lápis e desmarque \"Ativo\"."
        )

    return None


# ---------- Moradores(as) ----------

def apartamento_da_pessoa(db: Session, usuario_id: int) -> int | None:
    vinculo = (
        db.query(UsuarioApartamento)
        .filter(UsuarioApartamento.usuario_id == usuario_id)
        .first()
    )
    return vinculo.apartamento_id if vinculo else None


def conferir_dados_pessoa(
    db: Session,
    nome: str,
    email: str | None,
    login: str | None,
    ignorar_id: int | None = None,
) -> str | None:
    """Confere os dados comuns ao cadastro e à edição. Devolve a mensagem de erro ou None."""
    if not nome:
        return "Informe o nome."

    # Sem e-mail e sem usuário, a pessoa não teria como entrar
    if email is None and login is None:
        return "Informe o e-mail ou o usuário, para a pessoa conseguir entrar."

    if login is not None and not login_valido(login):
        return "Usuário inválido. Use de 3 a 30 letras minúsculas sem acento, números, ponto, hífen ou sublinhado."

    outros = db.query(Usuario)
    if ignorar_id is not None:
        outros = outros.filter(Usuario.id != ignorar_id)

    if email is not None and outros.filter(Usuario.email == email).first():
        return f"O e-mail {email} já está em uso."

    if login is not None and outros.filter(Usuario.login == login).first():
        return f"O usuário {login} já está em uso."

    return None


def gravar_apartamento_da_pessoa(
    db: Session,
    usuario: Usuario,
    apartamento_id: int | None,
    principal: bool,
    qtd_moradores: float | None,
):
    """Liga a pessoa ao apartamento, marca o(a) responsável e atualiza o nº de moradores."""
    if apartamento_id != apartamento_da_pessoa(db, usuario.id):
        db.query(UsuarioApartamento).filter(UsuarioApartamento.usuario_id == usuario.id).delete()
        if apartamento_id is not None:
            db.add(UsuarioApartamento(usuario_id=usuario.id, apartamento_id=apartamento_id))

    # Só há um(a) responsável por apartamento: ao marcar esta pessoa, desmarca as outras
    usuario.principal = principal and apartamento_id is not None
    if usuario.principal:
        outros_ids = [
            outro_id
            for (outro_id,) in db.query(UsuarioApartamento.usuario_id)
            .filter(
                UsuarioApartamento.apartamento_id == apartamento_id,
                UsuarioApartamento.usuario_id != usuario.id,
            )
            .all()
        ]
        if outros_ids:
            db.query(Usuario).filter(Usuario.id.in_(outros_ids)).update(
                {Usuario.principal: False}, synchronize_session=False
            )

    if apartamento_id is not None and qtd_moradores is not None:
        db.get(Apartamento, apartamento_id).qtd_moradores = qtd_moradores


# ---------- Prédio ----------

def obter_predio(db: Session) -> Predio:
    """Devolve os dados do prédio, criando a linha na primeira vez."""
    predio = db.get(Predio, 1)
    if predio is None:
        predio = Predio(id=1)
        db.add(predio)
        db.flush()
    return predio


def conferir_endereco(uf: str | None, cep: str | None):
    """Devolve (uf, cep_so_numeros, erro)."""
    cep_numeros = "".join(c for c in (cep or "") if c.isdigit())
    uf = (uf or "").strip().upper()
    if cep_numeros and len(cep_numeros) != 8:
        return uf, cep_numeros, "O CEP deve ter 8 números."
    if uf and (len(uf) != 2 or not uf.isalpha()):
        return uf, cep_numeros, "A UF deve ter 2 letras (ex.: RS)."
    return uf, cep_numeros, None


# ---------- Avisos ----------

def conferir_aviso(db: Session, titulo: str | None, texto: str | None, destino: int | None):
    """Devolve (titulo, texto, erro)."""
    titulo = (titulo or "").strip()
    texto = (texto or "").strip()
    if not titulo:
        return titulo, texto, "Informe o título do aviso."
    if not texto:
        return titulo, texto, "Escreva o texto do aviso."
    if destino is not None and db.get(Apartamento, destino) is None:
        return titulo, texto, "Apartamento inválido."
    return titulo, texto, None


def avisos_em_ordem(db: Session) -> list[Aviso]:
    return db.query(Aviso).order_by(Aviso.posicao, Aviso.id.desc()).all()


def renumerar(avisos: list[Aviso]):
    """Grava a ordem da lista como 0, 1, 2..."""
    for posicao, aviso in enumerate(avisos):
        aviso.posicao = posicao


def posicao_para_aviso_novo(db: Session) -> int:
    """Aviso novo entra no topo da lista."""
    menor = min((a.posicao for a in db.query(Aviso).all()), default=1)
    return menor - 1


def reordenar_avisos(db: Session, ids: list[int]):
    avisos = {a.id: a for a in db.query(Aviso).all()}
    em_ordem = [avisos[i] for i in ids if i in avisos]
    # Algum aviso que não veio na lista (ex.: criado em outra aba) vai para o fim
    em_ordem += [a for a in avisos_em_ordem(db) if a.id not in ids]
    renumerar(em_ordem)


def mover_aviso(db: Session, aviso_id: int, direcao: str):
    """Troca o aviso de lugar com o vizinho (direcao = "cima" ou "baixo")."""
    avisos = avisos_em_ordem(db)
    indice = next((i for i, a in enumerate(avisos) if a.id == aviso_id), None)
    if indice is not None:
        vizinho = indice - 1 if direcao == "cima" else indice + 1
        if 0 <= vizinho < len(avisos):
            avisos[indice], avisos[vizinho] = avisos[vizinho], avisos[indice]
            renumerar(avisos)


# ---------- Contas ----------

def ler_tipo_conta(texto: str | None) -> tuple[str | None, str | None]:
    tipo = (texto or "").strip().lower()
    if tipo not in TIPOS_CONSUMO:
        return None, "Escolha o tipo da conta: energia ou água."
    return tipo, None


def ler_referencia(texto: str | None) -> tuple[str | None, str | None]:
    """Mês da conta no formato "AAAA-MM" (é o que o campo de mês do navegador envia)."""
    texto = (texto or "").strip()
    try:
        ano, mes = texto.split("-")
        if len(ano) == 4 and 1 <= int(mes) <= 12:
            return f"{int(ano):04d}-{int(mes):02d}", None
    except ValueError:
        pass
    return None, "Informe o mês da conta."


def ler_valor_em_centavos(texto) -> tuple[int | None, str | None]:
    """Converte "87,40", "1.234,56" ou "87.40" em centavos (8740)."""
    texto = "" if texto is None else str(texto).strip().replace("R$", "").replace(" ", "")
    if not texto:
        return None, "Informe o valor da conta."
    if "," in texto:
        texto = texto.replace(".", "").replace(",", ".")  # formato brasileiro
    try:
        centavos = round(float(texto) * 100)
    except ValueError:
        return None, "Valor inválido. Use, por exemplo, 87,40."
    if not 0 < centavos <= 10_000_000:
        return None, "O valor deve ser maior que zero."
    return centavos, None


def ler_valor_opcional(texto) -> tuple[int | None, str | None]:
    """Valor que pode ficar vazio (ex.: aluguel do apartamento). Devolve (centavos, erro).

    Vazio ou 0,00 quer dizer "não cobra".
    """
    if texto is None or not str(texto).strip():
        return None, None
    limpo = str(texto).strip().replace("R$", "").replace(" ", "").replace(".", "").replace(",", "")
    if limpo and set(limpo) == {"0"}:
        return None, None  # 0, 0,00, R$ 0,00...
    return ler_valor_em_centavos(texto)


def ler_vencimento(texto: str | None) -> tuple[date | None, str | None]:
    texto = (texto or "").strip()
    if not texto:
        return None, None
    try:
        return date.fromisoformat(texto), None
    except ValueError:
        return None, "Data de vencimento inválida."


def repartir_centavos(total_centavos: int, pesos: list[float]) -> list[int]:
    """Divide um valor em centavos proporcionalmente aos pesos.

    Cada parte recebe a parte inteira de total × (peso ÷ soma dos pesos).
    Os centavos que sobram do arredondamento vão, um para cada, para as partes
    com a maior "sobra" (em caso de empate, para as primeiras da lista).
    Assim a soma das partes é sempre igual ao total.
    """
    soma = sum(pesos)
    exatos = [total_centavos * peso / soma for peso in pesos]
    partes = [int(e) for e in exatos]
    sobra = total_centavos - sum(partes)
    ordem = sorted(range(len(pesos)), key=lambda i: exatos[i] - partes[i], reverse=True)
    for i in ordem[:sobra]:
        partes[i] += 1
    return partes


def arredondar_centavos(valor: float) -> int:
    """Arredonda para o centavo mais próximo (0,5 sobe), como o Excel faz."""
    return int(Decimal(str(valor)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def dividir_conta_de_agua(
    total_centavos: int, taxa_centavos: int, apartamentos: list[Apartamento]
) -> tuple[list[tuple[Apartamento, int, int]], str | None]:
    """Divide a conta de água do prédio. Devolve (apartamento, taxa, consumo) para cada um.

    - Taxa de serviço: em partes iguais entre todos os apartamentos marcados para
      dividir a taxa, ativos ou não (inclusive os vazios). Quem não divide
      (ex.: o condomínio) não paga taxa.
    - Consumo (total menos a taxa): pelo número de moradores, entre os
      apartamentos com moradores (inclusive o condomínio, se tiver).

    O valor de cada apartamento é arredondado para o centavo mais próximo,
    do mesmo jeito que na planilha de controle. A diferença de poucos
    centavos entre a soma das partes e a conta não é repassada.
    """
    if not 0 <= taxa_centavos <= total_centavos:
        return [], "A taxa de serviço não pode ser maior que o valor total da conta."

    todos = sorted(apartamentos, key=lambda a: chave_numero(a.numero))
    if not todos:
        return [], "Não há apartamentos cadastrados para dividir a conta."

    consumo_total = total_centavos - taxa_centavos
    total_moradores = sum(a.qtd_moradores or 0 for a in todos if (a.qtd_moradores or 0) > 0)
    if consumo_total > 0 and not total_moradores:
        return [], (
            "Nenhum apartamento tem número de moradores cadastrado. "
            "Preencha em Apartamentos para poder dividir a água."
        )

    dividem_taxa = [a for a in todos if a.divide_taxa_agua]
    if taxa_centavos and not dividem_taxa:
        return [], "Nenhum apartamento está marcado para dividir a taxa de serviço."

    taxa_exata = taxa_centavos / len(dividem_taxa) if dividem_taxa else 0
    parte_taxa = arredondar_centavos(taxa_exata)

    partes = []
    for apartamento in todos:
        taxa_do_apto = taxa_exata if apartamento.divide_taxa_agua else 0
        moradores = apartamento.qtd_moradores or 0
        consumo_exato = consumo_total * moradores / total_moradores if moradores > 0 else 0
        valor = arredondar_centavos(taxa_do_apto + consumo_exato)
        if valor == 0:
            continue  # não divide a taxa e não tem moradores: não paga nada
        taxa = parte_taxa if apartamento.divide_taxa_agua else 0
        partes.append((apartamento, taxa, valor - taxa))
    return partes, None


def vencimento_do_mes(referencia: str) -> date:
    """A cobrança de um mês (consumo de 1 a 30) vence no dia 5 do mês seguinte.

    Ex.: referência "2026-11" (novembro) → 05/12/2026.
    """
    ano, mes = (int(x) for x in referencia.split("-"))
    return date(ano + 1, 1, 5) if mes == 12 else date(ano, mes + 1, 5)
