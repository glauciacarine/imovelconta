from fastapi.templating import Jinja2Templates

from app.config import BASE_DIR, NOME_SISTEMA

templates = Jinja2Templates(directory=BASE_DIR / "app" / "templates")
templates.env.globals["nome_sistema"] = NOME_SISTEMA


def numero_br(valor) -> str:
    """Mostra 2 como "2" e 1.5 como "1,5"."""
    if valor is None:
        return ""
    texto = f"{valor:.2f}".rstrip("0").rstrip(".")
    return texto.replace(".", ",")


templates.env.filters["numero_br"] = numero_br
