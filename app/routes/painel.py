from fastapi import APIRouter, Depends, Request
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencias import usuario_logado
from app.models import Apartamento, Aviso, Predio, Usuario, UsuarioApartamento
from app.templating import templates

router = APIRouter()


@router.get("/painel")
def painel(
    request: Request,
    usuario: Usuario = Depends(usuario_logado),
    db: Session = Depends(get_db),
):
    apartamentos = (
        db.query(Apartamento)
        .join(UsuarioApartamento, UsuarioApartamento.apartamento_id == Apartamento.id)
        .filter(UsuarioApartamento.usuario_id == usuario.id)
        .order_by(Apartamento.numero)
        .all()
    )

    # Avisos visíveis: os gerais e os do(s) apartamento(s) da pessoa
    ids_apartamentos = [a.id for a in apartamentos]
    avisos = (
        db.query(Aviso)
        .filter(Aviso.visivel == True)  # noqa: E712
        .filter(or_(Aviso.apartamento_id.is_(None), Aviso.apartamento_id.in_(ids_apartamentos)))
        .order_by(Aviso.criado_em.desc(), Aviso.id.desc())
        .all()
    )

    predio = db.get(Predio, 1)
    if predio is not None and not predio.preenchido:
        predio = None

    return templates.TemplateResponse(
        request=request,
        name="painel.html",
        context={
            "usuario": usuario.nome,
            "apartamentos": apartamentos,
            "administrador": usuario.administrador,
            "predio": predio,
            "avisos": avisos,
        },
    )
