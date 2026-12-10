from fastapi import APIRouter, Depends
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.dependencias import usuario_da_api
from app.api.esquemas import Painel
from app.database import get_db
from app.models import Apartamento, Aviso, Cobranca, Conta, Predio, Usuario, UsuarioApartamento
from app.regras import chave_numero

router = APIRouter(tags=["Painel do(a) morador(a)"])


@router.get("/painel", response_model=Painel)
def painel(usuario: Usuario = Depends(usuario_da_api), db: Session = Depends(get_db)):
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
        .filter(Cobranca.apartamento_id.in_(ids))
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
            "valor_total": c.conta.valor_total,
            "paga": c.paga,
        }
        for c in cobrancas
    ]

    return {
        "usuario": usuario,
        "apartamentos": apartamentos,
        "endereco": endereco,
        "avisos": avisos,
        "contas": contas,
    }
