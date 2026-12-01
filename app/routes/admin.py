from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencias import administrador
from app.models import Apartamento, Usuario, UsuarioApartamento
from app.security import gerar_hash_senha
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

# ---------- Inquilinas ----------

def _pagina_inquilinas(request: Request, db: Session, erro: str | None = None):
    usuarios = db.query(Usuario).order_by(Usuario.nome).all()
    apartamentos = (
        db.query(Apartamento)
        .filter(Apartamento.ativo == True)  # noqa: E712
        .order_by(Apartamento.numero)
        .all()
    )

    vinculos = (
        db.query(UsuarioApartamento.usuario_id, Apartamento.numero)
        .join(Apartamento, Apartamento.id == UsuarioApartamento.apartamento_id)
        .all()
    )
    aptos_por_usuario = {}
    for usuario_id, numero in vinculos:
        aptos_por_usuario.setdefault(usuario_id, []).append(numero)

    return templates.TemplateResponse(
        request=request,
        name="admin/inquilinas.html",
        context={
            "usuarios": usuarios,
            "apartamentos": apartamentos,
            "aptos_por_usuario": aptos_por_usuario,
            "erro": erro,
        },
        status_code=400 if erro else 200,
    )


@router.get("/inquilinas")
def listar_inquilinas(
    request: Request,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    return _pagina_inquilinas(request, db)


@router.post("/inquilinas")
def criar_inquilina(
    request: Request,
    nome: str = Form(...),
    email: str = Form(...),
    senha: str = Form(...),
    apartamento_id: int = Form(...),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    nome = nome.strip()
    email = email.strip().lower()

    if len(senha) < 8:
        return _pagina_inquilinas(request, db, "A senha precisa ter pelo menos 8 caracteres.")

    if db.query(Usuario).filter(Usuario.email == email).first():
        return _pagina_inquilinas(request, db, f"Já existe um usuário com o e-mail {email}.")

    if db.get(Apartamento, apartamento_id) is None:
        return _pagina_inquilinas(request, db, "Apartamento inválido.")

    usuario = Usuario(
        nome=nome,
        email=email,
        senha_hash=gerar_hash_senha(senha),
        ativo=True,
        administrador=False,
    )
    db.add(usuario)
    db.flush()  # gera o id do usuário antes de criar o vínculo

    db.add(UsuarioApartamento(usuario_id=usuario.id, apartamento_id=apartamento_id))
    db.commit()

    return RedirectResponse(url="/admin/inquilinas", status_code=303)


@router.post("/inquilinas/{usuario_id}/alternar")
def alternar_inquilina(
    usuario_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    usuario = db.get(Usuario, usuario_id)

    # A administradora não pode desativar a si mesma
    if usuario is not None and usuario.id != admin.id:
        usuario.ativo = not usuario.ativo
        db.commit()

    return RedirectResponse(url="/admin/inquilinas", status_code=303)