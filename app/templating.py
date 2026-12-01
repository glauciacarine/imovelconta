from fastapi.templating import Jinja2Templates

from app.config import BASE_DIR, NOME_SISTEMA

templates = Jinja2Templates(directory=BASE_DIR / "app" / "templates")
templates.env.globals["nome_sistema"] = NOME_SISTEMA