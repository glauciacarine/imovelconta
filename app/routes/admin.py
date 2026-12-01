from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencias import administrador
from app.models import Apartamento, Usuario
from app.templating import templates

router = APIRouter(prefix="/admin")


@router.get("")
def inicio_admin(admin: Usuario = Depends(administrador)):
    return RedirectResponse(url="/admin/apartamentos", status_code=303)


def _pagina_apartamentos(request: Request, db: Session, erro: str | None = None):
    apartamentos = db.query(Apartamento).order_by(Apartamento.numero).all()
    return templates.TemplateResponse(
        request=request,
        name="admin/apartamentos.html",
        context={"apartamentos": apartamentos, "erro": erro},
        status_code=400 if erro else 200,
    )


@router.get("/apartamentos")
def listar_apartamentos(
    request: Request,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    return _pagina_apartamentos(request, db)


@router.post("/apartamentos")
def criar_apartamento(
    request: Request,
    numero: str = Form(...),
    descricao: str = Form(""),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    numero = numero.strip()

    if not numero:
        return _pagina_apartamentos(request, db, "Informe o número do apartamento.")

    if db.query(Apartamento).filter(Apartamento.numero == numero).first():
        return _pagina_apartamentos(request, db, f"O apartamento {numero} já existe.")

    db.add(Apartamento(numero=numero, descricao=descricao.strip() or None))
    db.commit()

    return RedirectResponse(url="/admin/apartamentos", status_code=303)