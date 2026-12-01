from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencias import administrador
from app.models import Apartamento, Morador, Usuario, UsuarioApartamento
from app.security import gerar_hash_senha, login_valido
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

def _pagina_editar_apartamento(request: Request, apartamento: Apartamento, erro: str | None = None):
    return templates.TemplateResponse(
        request=request,
        name="admin/apartamento_editar.html",
        context={"apartamento": apartamento, "erro": erro},
        status_code=400 if erro else 200,
    )


@router.get("/apartamentos/{apartamento_id}/editar")
def editar_apartamento(
    request: Request,
    apartamento_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    return _pagina_editar_apartamento(request, apartamento)


@router.post("/apartamentos/{apartamento_id}/editar")
def salvar_apartamento(
    request: Request,
    apartamento_id: int,
    numero: str = Form(...),
    descricao: str = Form(""),
    ativo: str | None = Form(None),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    numero = numero.strip()
    if not numero:
        return _pagina_editar_apartamento(request, apartamento, "Informe o número do apartamento.")

    outro = (
        db.query(Apartamento)
        .filter(Apartamento.numero == numero, Apartamento.id != apartamento.id)
        .first()
    )
    if outro:
        return _pagina_editar_apartamento(request, apartamento, f"O apartamento {numero} já existe.")

    apartamento.numero = numero
    apartamento.descricao = descricao.strip() or None
    apartamento.ativo = ativo is not None  # caixa marcada = ativo
    db.commit()

    return RedirectResponse(url="/admin/apartamentos", status_code=303)


@router.post("/apartamentos/{apartamento_id}/excluir")
def excluir_apartamento(
    request: Request,
    apartamento_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    # Não exclui apartamento que tem inquilina ou morador ligado a ele,
    # para não perder o histórico. Nesse caso, o certo é desativar.
    tem_inquilina = (
        db.query(UsuarioApartamento)
        .filter(UsuarioApartamento.apartamento_id == apartamento.id)
        .first()
    )
    tem_morador = db.query(Morador).filter(Morador.apartamento_id == apartamento.id).first()

    if tem_inquilina or tem_morador:
        return _pagina_apartamentos(
            request, db,
            f"O apartamento {apartamento.numero} tem inquilinas ligadas a ele e não pode ser "
            "excluído. Se ele não está mais em uso, clique no lápis e desmarque \"Ativo\".",
        )

    db.delete(apartamento)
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
    login: str = Form(""),
    senha: str = Form(...),
    apartamento_id: int = Form(...),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    nome = nome.strip()
    email = email.strip().lower()
    login = login.strip().lower() or None

    if login is not None and not login_valido(login):
        return _pagina_inquilinas(
            request, db,
            "Usuário inválido. Use de 3 a 30 letras minúsculas sem acento, números, ponto, hífen ou sublinhado.",
        )

    if login is not None and db.query(Usuario).filter(Usuario.login == login).first():
        return _pagina_inquilinas(request, db, f"O usuário {login} já está em uso.")

    if len(senha) < 8:
        return _pagina_inquilinas(request, db, "A senha precisa ter pelo menos 8 caracteres.")

    if db.query(Usuario).filter(Usuario.email == email).first():
        return _pagina_inquilinas(request, db, f"Já existe um usuário com o e-mail {email}.")

    if db.get(Apartamento, apartamento_id) is None:
        return _pagina_inquilinas(request, db, "Apartamento inválido.")

    usuario = Usuario(
        nome=nome,
        email=email,
        login=login,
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