# ImovelConta

Sistema web para gestão de apartamentos, moradores e contas (energia e água).

## Tecnologias

- Python 3.13
- FastAPI
- SQLAlchemy + SQLite
- Jinja2
- Argon2 (hash de senhas)

## Como rodar localmente (Windows)

1. Clone o repositório:

   ```powershell
   git clone https://github.com/glauciacarine/imovelconta.git
   cd imovelconta
   ```

2. Crie e ative o ambiente virtual:

   ```powershell
   python -m venv .venv
   .venv\Scripts\Activate.ps1
   ```

3. Instale as dependências:

   ```powershell
   pip install -r requirements.txt
   ```

4. Crie o arquivo `.env` a partir do modelo e gere uma chave secreta:

   ```powershell
   Copy-Item .env.example .env
   python -c "import secrets; print(secrets.token_urlsafe(32))"
   ```

   Cole a chave gerada na linha `SECRET_KEY=` do arquivo `.env`.

5. Crie o primeiro administrador:

   ```powershell
   python -m app.criar_admin
   ```

6. Inicie o servidor:

   ```powershell
   uvicorn app.main:app --reload
   ```

   Acesse http://127.0.0.1:8000

## Estrutura

```
app/
├── config.py        # configurações (nome, banco, chave secreta)
├── database.py      # conexão com o banco
├── models.py        # tabelas
├── security.py      # hash e verificação de senhas
├── templating.py    # configuração dos templates
├── criar_admin.py   # script para criar administrador
├── main.py          # aplicação principal
├── routes/          # rotas (login, painel)
└── templates/       # páginas HTML
```
## Scripts úteis

```powershell
python -m app.criar_admin       # cria uma administradora
python -m app.redefinir_senha   # troca a senha de alguém
python -m app.definir_usuario   # define o nome de usuário para entrar sem e-mail
```
