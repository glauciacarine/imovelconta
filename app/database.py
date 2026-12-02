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

    # O SQLite não deixa tirar o "obrigatório" de uma coluna direto.
    # Por isso a tabela de usuários é recriada, copiando todos os dados.
    email = next(c for c in inspect(engine).get_columns("usuarios") if c["name"] == "email")
    if not email["nullable"]:
        with engine.begin() as conexao:
            conexao.execute(text("""
                CREATE TABLE usuarios_novo (
                    id INTEGER NOT NULL PRIMARY KEY,
                    nome VARCHAR(100) NOT NULL,
                    email VARCHAR(150) UNIQUE,
                    senha_hash VARCHAR(255) NOT NULL,
                    ativo BOOLEAN,
                    administrador BOOLEAN,
                    login VARCHAR(30) UNIQUE
                )
            """))
            conexao.execute(text("""
                INSERT INTO usuarios_novo (id, nome, email, senha_hash, ativo, administrador, login)
                SELECT id, nome, email, senha_hash, ativo, administrador, login FROM usuarios
            """))
            conexao.execute(text("DROP TABLE usuarios"))
            conexao.execute(text("ALTER TABLE usuarios_novo RENAME TO usuarios"))
            
    colunas = {coluna["name"] for coluna in inspect(engine).get_columns("apartamentos")}

    if "instalacao_rge" not in colunas:
        with engine.begin() as conexao:
            conexao.execute(text("ALTER TABLE apartamentos ADD COLUMN instalacao_rge VARCHAR(30)"))
            conexao.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_apartamentos_instalacao_rge "
                "ON apartamentos (instalacao_rge)"
            ))

    # Quantidade de moradores no apartamento
    colunas = {coluna["name"] for coluna in inspect(engine).get_columns("apartamentos")}
    if "qtd_moradores" not in colunas:
        with engine.begin() as conexao:
            conexao.execute(text("ALTER TABLE apartamentos ADD COLUMN qtd_moradores INTEGER"))

    # Morador(a) responsável pelo apartamento
    colunas = {coluna["name"] for coluna in inspect(engine).get_columns("usuarios")}
    if "principal" not in colunas:
        with engine.begin() as conexao:
            conexao.execute(text("ALTER TABLE usuarios ADD COLUMN principal BOOLEAN DEFAULT 0"))
