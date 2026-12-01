from fastapi import FastAPI, Request
from starlette.middleware.sessions import SessionMiddleware

from app import models  # noqa: F401 (precisa ser importado para criar as tabelas)
from app.config import NOME_SISTEMA, PRODUCAO, SECRET_KEY
from app.database import Base, engine
from app.routes.auth import router as auth_router
from app.routes.painel import router as painel_router
from app.templating import templates
from app.routes.admin import router as admin_router

app = FastAPI(title=NOME_SISTEMA, version="0.1.0")

Base.metadata.create_all(bind=engine)

app.add_middleware(
    SessionMiddleware,
    secret_key=SECRET_KEY,
    https_only=PRODUCAO,
)

app.include_router(auth_router)
app.include_router(painel_router)
app.include_router(admin_router)


@app.get("/")
def inicio(request: Request):
    return templates.TemplateResponse(request=request, name="index.html")