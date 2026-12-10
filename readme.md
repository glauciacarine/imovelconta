# ImovelConta

Sistema web para gestão de apartamentos, moradores e contas (energia e água).

O sistema é dividido em duas partes:

- **Back-end em Python (FastAPI)**: uma API JSON (`/api`) com as regras de negócio, o login e o banco de dados.
- **Front-end em Angular** (pasta `frontend/`): todas as telas, que conversam com a API.
  Veja como rodar em [frontend/README.md](frontend/README.md).

O sistema está no ar em um servidor Linux que eu mesma configurei. A infraestrutura (Nginx, systemd, Cloudflare Tunnel, backups) está documentada no repositório [imovelconta-infra](https://github.com/glauciacarine/imovelconta-infra).

## O que o sistema faz

**Administração**
- Cadastro de apartamentos, com a instalação de energia e a quantidade de moradores de cada um
- Cadastro de moradores(as), com senha provisória gerada pelo sistema (a pessoa cria a própria senha no primeiro acesso)
- Contas de energia e água com o PDF:
  - energia: a conta vai inteira para o apartamento
  - água: a conta do prédio é dividida pelo número de moradores de cada apartamento, com os centavos sempre fechando com o total
  - controle de quais partes já foram pagas
- Avisos para todos ou para um apartamento, com a ordem definida arrastando
- Itens emprestados (móveis, chaves, controles)
- Cadastro de administradores
- Pedidos de "esqueci minha senha"

**Moradores(as)**
- Painel com as contas do apartamento (valor, vencimento, situação e PDF), itens emprestados, endereço e avisos
- Cada pessoa só acessa os dados e os PDFs do próprio apartamento

## Segurança

- Senhas guardadas com Argon2
- Login por cookie de sessão, só por HTTPS em produção
- A mesma mensagem de erro para usuário inexistente e senha errada, e o "esqueci minha senha" não revela quais e-mails estão cadastrados
- PDFs guardados fora de qualquer pasta pública, com nome aleatório, e entregues só pela API para quem tem permissão
- O upload confere se o arquivo é mesmo um PDF, e não só a extensão
- Limite de tentativas de login no servidor

## Tecnologias

- Python 3.13
- FastAPI (API JSON)
- SQLAlchemy + SQLite
- Pydantic (validação dos dados da API)
- Argon2 (hash de senhas)
- python-multipart (upload dos PDFs)
- Angular + TypeScript (front-end em `frontend/`)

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

6. Inicie a API:

   ```powershell
   uvicorn app.main:app --reload
   ```

   A documentação automática da API fica em http://127.0.0.1:8000/docs

7. Em outro terminal, inicie o front-end (veja [frontend/README.md](frontend/README.md)):

   ```powershell
   cd frontend
   npm install
   npm start
   ```

   Acesse http://localhost:4200

## Estrutura

```
app/
├── config.py        # configurações (nome, banco, chave secreta)
├── database.py      # conexão com o banco
├── models.py        # tabelas
├── regras.py        # regras de negócio (usadas pelas telas e pela API)
├── security.py      # hash e verificação de senhas
├── criar_admin.py   # script para criar administrador
├── main.py          # aplicação principal (API + entrega do Angular compilado)
└── api/             # rotas da API JSON (/api)
arquivos/            # PDFs das contas (criada sozinha; fora do Git)
frontend/            # front-end em Angular
```
## Scripts úteis

```powershell
python -m app.criar_admin       # cria uma administradora
python -m app.redefinir_senha   # troca a senha de alguém (pelo e-mail ou usuário)
python -m app.definir_usuario   # define o nome de usuário para entrar sem e-mail
```
