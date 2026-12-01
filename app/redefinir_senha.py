from getpass import getpass

from app.database import SessionLocal
from app.models import Usuario
from app.security import gerar_hash_senha


def main():
    email = input("E-mail do usuário: ").strip().lower()

    with SessionLocal() as db:
        usuario = db.query(Usuario).filter(Usuario.email == email).first()
        if usuario is None:
            print(f"Nenhum usuário com o e-mail {email}.")
            return

        senha = getpass("Nova senha (não aparece enquanto você digita): ")
        if len(senha) < 8:
            print("A senha precisa ter pelo menos 8 caracteres.")
            return

        if senha != getpass("Repita a nova senha: "):
            print("As senhas não conferem.")
            return

        usuario.senha_hash = gerar_hash_senha(senha)
        nome = usuario.nome
        db.commit()

    print(f"Senha de {nome} redefinida com sucesso!")


if __name__ == "__main__":
    main()