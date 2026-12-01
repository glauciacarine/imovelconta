from getpass import getpass

from app import models  # noqa: F401
from app.database import Base, SessionLocal, engine
from app.models import Usuario
from app.security import gerar_hash_senha


def main():
    Base.metadata.create_all(bind=engine)

    nome = input("Nome: ").strip()
    email = input("E-mail: ").strip().lower()
    senha = getpass("Senha (não aparece enquanto você digita): ")

    if len(senha) < 8:
        print("A senha precisa ter pelo menos 8 caracteres.")
        return

    if senha != getpass("Repita a senha: "):
        print("As senhas não conferem.")
        return

    with SessionLocal() as db:
        if db.query(Usuario).filter(Usuario.email == email).first():
            print(f"Já existe um usuário com o e-mail {email}.")
            return

        db.add(
            Usuario(
                nome=nome,
                email=email,
                senha_hash=gerar_hash_senha(senha),
                ativo=True,
                administrador=True,
            )
        )
        db.commit()

    print(f"Administrador {nome} criado com sucesso!")


if __name__ == "__main__":
    main()