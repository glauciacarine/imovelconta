from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Usuario


def usuario_logado(request: Request, db: Session = Depends(get_db)) -> Usuario:
    """Devolve o usuário logado ou manda para a tela de login."""
    usuario_id = request.session.get("usuario_id")
    usuario = db.get(Usuario, usuario_id) if usuario_id else None

    if usuario is None or not usuario.ativo:
        # Tira só o login; as ordenações das tabelas continuam guardadas
        request.session.pop("usuario_id", None)
        raise HTTPException(status_code=303, headers={"Location": "/login"})

    return usuario


def administrador(usuario: Usuario = Depends(usuario_logado)) -> Usuario:
    """Só deixa passar se o usuário for administrador."""
    if not usuario.administrador:
        raise HTTPException(status_code=403, detail="Acesso restrito ao administrador.")
    return usuario