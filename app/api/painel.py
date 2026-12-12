from fastapi import APIRouter, Depends
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.dependencias import administradora_da_api, erro, usuario_da_api
from app.api.esquemas import Painel
from app.database import get_db
from app.models import Apartamento, Aviso, Cobranca, Conta, Predio, Usuario, UsuarioApartamento
from app.regras import chave_numero

router = APIRouter(tags=["Painel do(a) morador(a)"])


@router.get("/painel", response_model=Painel)
def painel(usuario: Usuario = Depends(usuario_da_api), db: Session = Depends(get_db)):
    return montar_painel(db, usuario)


@router.get(
    "/admin/moradores/{usuario_id}/painel",
    response_model=Painel,
    dependencies=[Depends(administradora_da_api)],
)
def painel_de_outra_pessoa(usuario_id: int, db: Session = Depends(get_db)):
    """A administração vê o painel exatamente como a moradora vê.

    Não troca o login: quem continua logado é o administrador, e o painel é só para olhar.
    """
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        erro("Morador(a) não encontrado(a).", 404)
    return montar_painel(db, usuario)


def montar_painel(db: Session, usuario: Usuario) -> dict:
    if usuario.administrador:
        # O administrador não precisa morar no prédio: vê todos os apartamentos ativos,
        # com as redes Wi-Fi, os itens e os avisos. As cobranças ficam em Contas e Histórico.
        apartamentos = sorted(
            db.query(Apartamento).filter(Apartamento.ativo == True).all(),  # noqa: E712
            key=lambda a: chave_numero(a.numero),
        )
    else:
        apartamentos = sorted(
            db.query(Apartamento)
            .join(UsuarioApartamento, UsuarioApartamento.apartamento_id == Apartamento.id)
            .filter(UsuarioApartamento.usuario_id == usuario.id)
            .all(),
            key=lambda a: chave_numero(a.numero),
        )

    # Avisos visíveis: os gerais e os do(s) apartamento(s) da pessoa
    ids = [a.id for a in apartamentos]
    avisos = (
        db.query(Aviso)
        .filter(Aviso.visivel == True)  # noqa: E712
        .filter(or_(Aviso.apartamento_id.is_(None), Aviso.apartamento_id.in_(ids)))
        .order_by(Aviso.posicao, Aviso.id.desc())
        .all()
    )

    predio = db.get(Predio, 1)
    endereco = predio if predio is not None and predio.preenchido else None

    # Contas: só a parte de cada apartamento da pessoa, das mais recentes para as mais antigas
    cobrancas = (
        db.query(Cobranca)
        .join(Conta, Conta.id == Cobranca.conta_id)
        .filter(Cobranca.apartamento_id.in_(ids), Conta.tipo != "energia")
        .order_by(Conta.referencia.desc(), Conta.tipo, Cobranca.id)
        .all()
    )
    contas = [
        {
            "id": c.id,
            "conta_id": c.conta_id,
            "tipo": c.conta.tipo,
            "tipo_nome": c.conta.tipo_nome,
            "referencia": c.conta.referencia,
            "vencimento": c.conta.vencimento,
            "apartamento_numero": c.apartamento.numero,
            "valor": c.valor,
            # A moradora vê só a parte dela: a água num valor só (consumo + taxa juntos),
            # sem o total do prédio e sem o PDF da conta de água.
            "taxa": 0,
            "consumo": 0,
            "valor_total": c.valor,
            "tem_pdf": False,
            "paga": c.paga,
        }
        for c in cobrancas
    ]

    # Luz: só os PDFs do(s) apartamento(s) da pessoa, para ver e baixar
    luz = (
        db.query(Conta)
        .filter(Conta.tipo == "energia", Conta.apartamento_id.in_(ids))
        .order_by(Conta.referencia.desc(), Conta.id.desc())
        .all()
    )
    contas_de_luz = [
        {
            "conta_id": c.id,
            "referencia": c.referencia,
            "vencimento": c.vencimento,
            "apartamento_numero": c.apartamento.numero,
        }
        for c in luz
    ]

    if usuario.administrador:
        contas, contas_de_luz = [], []  # as cobranças de todos ficam em Contas e Histórico

    return {
        "usuario": usuario,
        "apartamentos": apartamentos,
        "endereco": endereco,
        "avisos": avisos,
        "contas": contas,
        "contas_de_luz": contas_de_luz,
    }
