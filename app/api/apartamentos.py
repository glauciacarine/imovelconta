from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api import esquemas
from app.api.dependencias import administradora_da_api, erro
from app.database import get_db
from app.models import TIPOS_ITEM, Apartamento, ItemEmprestado
from app.regras import (
    chave_numero,
    conferir_apartamento,
    ler_data,
    ler_quantidade_item,
    ler_valor_opcional,
    ler_vencimento,
    motivo_para_nao_excluir_apartamento,
)

VALORES_MENSAIS = {
    "valor_aluguel": ("valor_aluguel_centavos", "aluguel"),
    "valor_condominio": ("valor_condominio_centavos", "condomínio"),
    "valor_iptu": ("valor_iptu_centavos", "IPTU"),
    "valor_internet": ("valor_internet_centavos", "internet"),
}


def _gravar_valores_mensais(apartamento: Apartamento, dados: esquemas.ApartamentoEntrada) -> None:
    """Grava só os valores que vieram. Assim, telas que não mostram esses campos não os apagam."""
    if dados.divide_taxa_agua is not None:
        apartamento.divide_taxa_agua = dados.divide_taxa_agua
    if dados.wifi_rede is not None:
        apartamento.wifi_rede = dados.wifi_rede.strip()[:100] or None
    if dados.wifi_senha is not None:
        apartamento.wifi_senha = dados.wifi_senha.strip()[:100] or None
    if dados.aluguel_desde is not None:
        desde, mensagem = ler_vencimento(dados.aluguel_desde)  # mesma leitura de data
        if mensagem:
            erro("Data do aluguel inválida.")
        apartamento.aluguel_desde = desde
    for campo, (coluna, nome) in VALORES_MENSAIS.items():
        texto = getattr(dados, campo)
        if texto is None:
            continue
        centavos, mensagem = ler_valor_opcional(texto)
        if mensagem:
            erro(f"Valor de {nome} inválido. Use, por exemplo, 1.200,00 (ou deixe vazio).")
        setattr(apartamento, coluna, centavos)


# Todas as rotas daqui exigem administradora logada
router = APIRouter(
    prefix="/admin/apartamentos",
    tags=["Apartamentos"],
    dependencies=[Depends(administradora_da_api)],
)


def _buscar(db: Session, apartamento_id: int) -> Apartamento:
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        erro("Apartamento não encontrado.", 404)
    return apartamento


@router.get("", response_model=list[esquemas.Apartamento])
def listar(db: Session = Depends(get_db)):
    """A ordenação das colunas é feita no Angular; aqui vai em ordem de número."""
    return sorted(db.query(Apartamento).all(), key=lambda a: chave_numero(a.numero))


@router.post("", response_model=esquemas.Apartamento, status_code=201)
def criar(dados: esquemas.ApartamentoEntrada, db: Session = Depends(get_db)):
    numero, instalacao, quantidade, mensagem = conferir_apartamento(
        db, dados.numero, dados.instalacao_rge, dados.qtd_moradores
    )
    if mensagem:
        erro(mensagem)

    apartamento = Apartamento(
        numero=numero,
        descricao=(dados.descricao or "").strip() or None,
        instalacao_rge=instalacao,
        qtd_moradores=quantidade,
        ativo=dados.ativo,
    )
    _gravar_valores_mensais(apartamento, dados)
    db.add(apartamento)
    db.commit()
    return apartamento


@router.get("/tipos-item", response_model=list[esquemas.TipoItem])
def tipos_de_item():
    return [{"codigo": codigo, "nome": nome} for codigo, nome in TIPOS_ITEM.items()]


@router.get("/{apartamento_id}", response_model=esquemas.ApartamentoDetalhe)
def detalhar(apartamento_id: int, db: Session = Depends(get_db)):
    return _buscar(db, apartamento_id)


@router.put("/{apartamento_id}", response_model=esquemas.Apartamento)
def atualizar(apartamento_id: int, dados: esquemas.ApartamentoEntrada, db: Session = Depends(get_db)):
    apartamento = _buscar(db, apartamento_id)

    numero, instalacao, quantidade, mensagem = conferir_apartamento(
        db, dados.numero, dados.instalacao_rge, dados.qtd_moradores, ignorar_id=apartamento.id
    )
    if mensagem:
        erro(mensagem)

    apartamento.numero = numero
    apartamento.descricao = (dados.descricao or "").strip() or None
    apartamento.instalacao_rge = instalacao
    apartamento.qtd_moradores = quantidade
    apartamento.ativo = dados.ativo
    _gravar_valores_mensais(apartamento, dados)
    db.commit()
    return apartamento


@router.delete("/{apartamento_id}", response_model=esquemas.Ok)
def excluir(apartamento_id: int, db: Session = Depends(get_db)):
    apartamento = _buscar(db, apartamento_id)

    motivo = motivo_para_nao_excluir_apartamento(db, apartamento)
    if motivo:
        erro(motivo, 409)  # 409 = conflito: existem dados ligados ao apartamento

    db.delete(apartamento)
    db.commit()
    return esquemas.Ok()


# ---------- Itens emprestados ----------

@router.post("/{apartamento_id}/itens", response_model=esquemas.Item, status_code=201)
def adicionar_item(apartamento_id: int, dados: esquemas.ItemEntrada, db: Session = Depends(get_db)):
    apartamento = _buscar(db, apartamento_id)

    nome = dados.nome.strip()
    if not nome:
        erro("Informe o nome do item.")

    quantidade, mensagem = ler_quantidade_item(dados.quantidade)
    if mensagem:
        erro(mensagem)

    entrega, mensagem = ler_data(dados.data_entrega)
    if mensagem:
        erro(mensagem)

    item = ItemEmprestado(
        apartamento_id=apartamento.id,
        nome=nome,
        tipo=dados.tipo if dados.tipo in TIPOS_ITEM else "outro",
        descricao=(dados.descricao or "").strip() or None,
        numero_serie=(dados.numero_serie or "").strip() or None,
        data_entrega=entrega,
        quantidade=quantidade,
    )
    db.add(item)
    db.commit()
    return item


@router.delete("/{apartamento_id}/itens/{item_id}", response_model=esquemas.Ok)
def excluir_item(apartamento_id: int, item_id: int, db: Session = Depends(get_db)):
    item = db.get(ItemEmprestado, item_id)
    if item is None or item.apartamento_id != apartamento_id:
        erro("Item não encontrado.", 404)

    db.delete(item)
    db.commit()
    return esquemas.Ok()
