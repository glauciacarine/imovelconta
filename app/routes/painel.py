from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Apartamento, Usuario, UsuarioApartamento
from app.templating import templates

router = APIRouter()


@router.get("/painel")
def painel(request: Request, db: Session = Depends(get_db)):
    usuario_id = request.session.get("usuario_id")
    if usuario_id is None:
        return RedirectResponse(url="/login", status_code=303)

    usuario = db.get(Usuario, usuario_id)
    if usuario is None or not usuario.ativo:
        request.session.clear()
        return RedirectResponse(url="/login", status_code=303)

    apartamentos = (
        db.query(Apartamento)
        .join(UsuarioApartamento, UsuarioApartamento.apartamento_id == Apartamento.id)
        .filter(UsuarioApartamento.usuario_id == usuario.id)
        .order_by(Apartamento.numero)
        .all()
    )

    return templates.TemplateResponse(
        request=request,
        name="painel.html",
        context={
            "usuario": usuario.nome,
            "apartamentos": apartamentos,
            "administrador": usuario.administrador,
        },
    )