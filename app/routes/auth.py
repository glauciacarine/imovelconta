from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Usuario
from app.security import verificar_senha
from app.templating import templates

router = APIRouter()


def _pagina_login_com_erro(request: Request, mensagem: str, status: int):
    return templates.TemplateResponse(
        request=request,
        name="login.html",
        context={"erro": mensagem},
        status_code=status,
    )


@router.get("/login")
def pagina_login(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="login.html",
        context={"erro": None},
    )


@router.post("/login")
def fazer_login(
    request: Request,
    identificador: str = Form(...),
    senha: str = Form(...),
    db: Session = Depends(get_db),
):
    # Aceita o e-mail ou o nome de usuário
    identificador = identificador.strip().lower()
    usuario = (
        db.query(Usuario)
        .filter(or_(Usuario.email == identificador, Usuario.login == identificador))
        .first()
    )

    if usuario is None or not verificar_senha(senha, usuario.senha_hash):
        return _pagina_login_com_erro(request, "Usuário/e-mail ou senha inválidos.", 401)

    if not usuario.ativo:
        return _pagina_login_com_erro(request, "Usuário inativo.", 403)

    request.session["usuario_id"] = usuario.id
    return RedirectResponse(url="/painel", status_code=303)


@router.get("/logout")
def logout(request: Request):
    # Guarda as ordenações escolhidas nas tabelas, para continuarem iguais no próximo acesso
    ordenacoes = {k: v for k, v in request.session.items() if k.startswith("ordem_")}
    request.session.clear()
    request.session.update(ordenacoes)
    return RedirectResponse(url="/login", status_code=303)