from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.config import DATABASE_URL

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def atualizar_banco():
    """Acrescenta colunas novas em bancos criados antes delas existirem."""
    colunas = {coluna["name"] for coluna in inspect(engine).get_columns("usuarios")}

    if "login" not in colunas:
        with engine.begin() as conexao:
            conexao.execute(text("ALTER TABLE usuarios ADD COLUMN login VARCHAR(30)"))
            conexao.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_usuarios_login ON usuarios (login)"
            ))
