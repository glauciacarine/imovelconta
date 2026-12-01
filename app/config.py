import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

NOME_SISTEMA = "ImovelConta"

CAMINHO_BANCO = (BASE_DIR / "imovelconta.db").as_posix()
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{CAMINHO_BANCO}")

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY não definida. Crie o arquivo .env (veja o .env.example).")

PRODUCAO = os.getenv("AMBIENTE", "desenvolvimento") == "producao"