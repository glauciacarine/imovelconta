import unicodedata
from datetime import date

from fastapi import APIRouter, Body, Depends, Form, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencias import administrador
from app.models import TIPOS_ITEM, Apartamento, Aviso, ItemEmprestado, Morador, Predio, Usuario, UsuarioApartamento
from app.security import gerar_hash_senha, login_valido
from app.templating import templates

router = APIRouter(prefix="/admin")


@router.get("")
def inicio_admin(admin: Usuario = Depends(administrador)):
    return RedirectResponse(url="/admin/apartamentos", status_code=303)


def _ler_instalacao(texto: str) -> tuple[str | None, str | None]:
    """Limpa o número da instalação. Devolve (numero, erro)."""
    texto = texto.strip().replace(" ", "").replace(".", "").replace("-", "")
    if not texto:
        return None, None
    if not texto.isdigit() or len(texto) > 30:
        return None, "A instalação RGE deve ter só números."
    return texto, None


def _ler_qtd_moradores(texto: str) -> tuple[float | None, str | None]:
    """Converte o número de moradores (aceita 1,5). Devolve (quantidade, erro)."""
    texto = texto.strip().replace(",", ".")
    if not texto:
        return None, None
    try:
        quantidade = round(float(texto), 2)
    except ValueError:
        return None, "Número de moradores inválido. Use, por exemplo, 2 ou 1,5."
    if not 0 <= quantidade <= 50:
        return None, "O número de moradores deve ficar entre 0 e 50."
    return quantidade, None


def _instalacao_em_uso(db: Session, instalacao: str, ignorar_id: int | None = None) -> Apartamento | None:
    consulta = db.query(Apartamento).filter(Apartamento.instalacao_rge == instalacao)
    if ignorar_id is not None:
        consulta = consulta.filter(Apartamento.id != ignorar_id)
    return consulta.first()


# ---------- Ordenação das tabelas ----------

def _ler_ordem(request: Request, pagina: str, permitidas: set[str], padrao: str) -> tuple[str, str]:
    """Descobre a ordenação da tabela. Devolve (ordem, direção).

    Se o endereço trouxer ?ordem=...&dir=..., usa e guarda na sessão.
    Se não trouxer, usa a última ordenação guardada para esta página.
    """
    chave = f"ordem_{pagina}"
    salva = request.session.get(chave) or {}

    ordem = request.query_params.get("ordem") or salva.get("ordem") or padrao
    if ordem not in permitidas:
        ordem = padrao

    direcao = request.query_params.get("dir") or salva.get("dir")
    direcao = "desc" if direcao == "desc" else "asc"

    request.session[chave] = {"ordem": ordem, "dir": direcao}
    return ordem, direcao


def _chave_numero(numero: str):
    """Ordena "101" < "205" < "Cond" (números primeiro, como números)."""
    return (0, int(numero), "") if numero.isdigit() else (1, 0, numero.casefold())


def _chave_texto(texto: str) -> str:
    """Ordem alfabética ignorando acentos e maiúsculas (Ângela fica junto de Ana)."""
    sem_acento = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in sem_acento if not unicodedata.combining(c)).casefold()


def _ordenar(itens: list, chave, direcao: str, desempate) -> list:
    """Ordena pela coluna escolhida.

    - chave: função que devolve o valor da coluna (None = campo vazio)
    - desempate: ordem usada entre valores iguais (sempre crescente)
    Campos vazios ficam sempre no fim, em qualquer direção.
    """
    itens = sorted(itens, key=desempate)
    com_valor = [i for i in itens if chave(i) is not None]
    vazios = [i for i in itens if chave(i) is None]
    # A ordenação do Python mantém a ordem anterior entre os empates
    com_valor.sort(key=chave, reverse=direcao == "desc")
    return com_valor + vazios


def _texto_ou_vazio(texto: str | None):
    return _chave_texto(texto) if texto and texto.strip() else None


def _pagina_apartamentos(request: Request, db: Session, erro: str | None = None):
    colunas = {
        "numero": lambda a: _chave_numero(a.numero),
        "descricao": lambda a: _texto_ou_vazio(a.descricao),
        "moradores": lambda a: a.qtd_moradores,
        "instalacao": lambda a: _chave_numero(a.instalacao_rge) if a.instalacao_rge else None,
        "situacao": lambda a: 0 if a.ativo else 1,  # ativos primeiro
    }
    ordem, direcao = _ler_ordem(request, "apartamentos", set(colunas), padrao="numero")
    apartamentos = _ordenar(
        db.query(Apartamento).all(),
        colunas[ordem],
        direcao,
        desempate=lambda a: _chave_numero(a.numero),
    )

    return templates.TemplateResponse(
        request=request,
        name="admin/apartamentos.html",
        context={"apartamentos": apartamentos, "erro": erro, "ordem": ordem, "direcao": direcao},
        status_code=400 if erro else 200,
    )


@router.get("/apartamentos")
def listar_apartamentos(
    request: Request,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    return _pagina_apartamentos(request, db)


@router.post("/apartamentos")
def criar_apartamento(
    request: Request,
    numero: str = Form(...),
    descricao: str = Form(""),
    instalacao_rge: str = Form(""),
    qtd_moradores: str = Form(""),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    numero = numero.strip()

    if not numero:
        return _pagina_apartamentos(request, db, "Informe o número do apartamento.")

    if db.query(Apartamento).filter(Apartamento.numero == numero).first():
        return _pagina_apartamentos(request, db, f"O apartamento {numero} já existe.")

    instalacao, erro = _ler_instalacao(instalacao_rge)
    if erro:
        return _pagina_apartamentos(request, db, erro)

    if instalacao:
        outro = _instalacao_em_uso(db, instalacao)
        if outro:
            return _pagina_apartamentos(
                request, db, f"A instalação {instalacao} já está no apartamento {outro.numero}."
            )

    quantidade, erro = _ler_qtd_moradores(qtd_moradores)
    if erro:
        return _pagina_apartamentos(request, db, erro)

    db.add(Apartamento(
        numero=numero,
        descricao=descricao.strip() or None,
        instalacao_rge=instalacao,
        qtd_moradores=quantidade,
    ))
    db.commit()

    return RedirectResponse(url="/admin/apartamentos", status_code=303)

def _pagina_editar_apartamento(request: Request, apartamento: Apartamento, erro: str | None = None):
    colunas = {
        "item": lambda i: _chave_texto(i.nome),
        "tipo": lambda i: _chave_texto(i.tipo_nome),
        "detalhes": lambda i: _texto_ou_vazio(i.descricao),
        "entrega": lambda i: i.data_entrega,
        "quantidade": lambda i: i.quantidade,
    }
    ordem, direcao = _ler_ordem(request, "itens", set(colunas), padrao="item")
    itens = _ordenar(list(apartamento.itens), colunas[ordem], direcao, desempate=lambda i: _chave_texto(i.nome))

    return templates.TemplateResponse(
        request=request,
        name="admin/apartamento_editar.html",
        context={
            "apartamento": apartamento,
            "itens": itens,
            "erro": erro,
            "tipos_item": TIPOS_ITEM,
            "ordem": ordem,
            "direcao": direcao,
        },
        status_code=400 if erro else 200,
    )


@router.get("/apartamentos/{apartamento_id}/editar")
def editar_apartamento(
    request: Request,
    apartamento_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    return _pagina_editar_apartamento(request, apartamento)


@router.post("/apartamentos/{apartamento_id}/editar")
def salvar_apartamento(
    request: Request,
    apartamento_id: int,
    numero: str = Form(...),
    descricao: str = Form(""),
    instalacao_rge: str = Form(""),
    qtd_moradores: str = Form(""),
    ativo: str | None = Form(None),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    numero = numero.strip()
    if not numero:
        return _pagina_editar_apartamento(request, apartamento, "Informe o número do apartamento.")

    outro = (
        db.query(Apartamento)
        .filter(Apartamento.numero == numero, Apartamento.id != apartamento.id)
        .first()
    )
    if outro:
        return _pagina_editar_apartamento(request, apartamento, f"O apartamento {numero} já existe.")

    instalacao, erro = _ler_instalacao(instalacao_rge)
    if erro:
        return _pagina_editar_apartamento(request, apartamento, erro)

    if instalacao:
        outro = _instalacao_em_uso(db, instalacao, ignorar_id=apartamento.id)
        if outro:
            return _pagina_editar_apartamento(
                request, apartamento, f"A instalação {instalacao} já está no apartamento {outro.numero}."
            )

    quantidade, erro = _ler_qtd_moradores(qtd_moradores)
    if erro:
        return _pagina_editar_apartamento(request, apartamento, erro)

    apartamento.numero = numero
    apartamento.descricao = descricao.strip() or None
    apartamento.instalacao_rge = instalacao
    apartamento.qtd_moradores = quantidade
    apartamento.ativo = ativo is not None  # caixa marcada = ativo
    db.commit()

    return RedirectResponse(url="/admin/apartamentos", status_code=303)


@router.post("/apartamentos/{apartamento_id}/excluir")
def excluir_apartamento(
    request: Request,
    apartamento_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    # Não exclui apartamento que tem morador(a) ligado(a) a ele,
    # para não perder o histórico. Nesse caso, o certo é desativar.
    tem_pessoa = (
        db.query(UsuarioApartamento)
        .filter(UsuarioApartamento.apartamento_id == apartamento.id)
        .first()
    )
    tem_morador = db.query(Morador).filter(Morador.apartamento_id == apartamento.id).first()

    if db.query(Aviso).filter(Aviso.apartamento_id == apartamento.id).first():
        return _pagina_apartamentos(
            request, db,
            f"O apartamento {apartamento.numero} tem avisos direcionados a ele. "
            "Exclua ou mude esses avisos antes (em Avisos).",
        )

    if apartamento.itens:
        return _pagina_apartamentos(
            request, db,
            f"O apartamento {apartamento.numero} tem itens emprestados cadastrados. "
            "Exclua os itens antes (no lápis do apartamento).",
        )

    if tem_pessoa or tem_morador:
        return _pagina_apartamentos(
            request, db,
            f"O apartamento {apartamento.numero} tem moradores(as) ligados(as) a ele e não pode ser "
            "excluído. Se ele não está mais em uso, clique no lápis e desmarque \"Ativo\".",
        )

    db.delete(apartamento)
    db.commit()

    return RedirectResponse(url="/admin/apartamentos", status_code=303)


# ---------- Itens emprestados ----------

@router.post("/apartamentos/{apartamento_id}/itens")
def adicionar_item(
    request: Request,
    apartamento_id: int,
    nome: str = Form(...),
    tipo: str = Form("outro"),
    descricao: str = Form(""),
    numero_serie: str = Form(""),
    data_entrega: str = Form(""),
    quantidade: str = Form("1"),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    apartamento = db.get(Apartamento, apartamento_id)
    if apartamento is None:
        return RedirectResponse(url="/admin/apartamentos", status_code=303)

    nome = nome.strip()
    if not nome:
        return _pagina_editar_apartamento(request, apartamento, "Informe o nome do item.")

    if tipo not in TIPOS_ITEM:
        tipo = "outro"

    quantidade = quantidade.strip() or "1"
    if not quantidade.isdigit() or not 1 <= int(quantidade) <= 999:
        return _pagina_editar_apartamento(request, apartamento, "A quantidade deve ser um número inteiro (de 1 a 999).")

    entrega = None
    if data_entrega.strip():
        try:
            entrega = date.fromisoformat(data_entrega.strip())
        except ValueError:
            return _pagina_editar_apartamento(request, apartamento, "Data de entrega inválida.")

    db.add(ItemEmprestado(
        apartamento_id=apartamento.id,
        nome=nome,
        tipo=tipo,
        descricao=descricao.strip() or None,
        numero_serie=numero_serie.strip() or None,
        data_entrega=entrega,
        quantidade=int(quantidade),
    ))
    db.commit()

    return RedirectResponse(url=f"/admin/apartamentos/{apartamento.id}/editar#itens", status_code=303)


@router.post("/apartamentos/{apartamento_id}/itens/{item_id}/excluir")
def excluir_item(
    apartamento_id: int,
    item_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    item = db.get(ItemEmprestado, item_id)
    if item is not None and item.apartamento_id == apartamento_id:
        db.delete(item)
        db.commit()

    return RedirectResponse(url=f"/admin/apartamentos/{apartamento_id}/editar#itens", status_code=303)


# ---------- Moradores(as) ----------

def _apartamento_da_pessoa(db: Session, usuario_id: int) -> int | None:
    vinculo = (
        db.query(UsuarioApartamento)
        .filter(UsuarioApartamento.usuario_id == usuario_id)
        .first()
    )
    return vinculo.apartamento_id if vinculo else None


def _conferir_dados(
    db: Session,
    nome: str,
    email: str | None,
    login: str | None,
    ignorar_id: int | None = None,
) -> str | None:
    """Confere os dados comuns ao cadastro e à edição. Devolve a mensagem de erro ou None."""
    if not nome:
        return "Informe o nome."

    # Sem e-mail e sem usuário, a pessoa não teria como entrar
    if email is None and login is None:
        return "Informe o e-mail ou o usuário, para a pessoa conseguir entrar."

    if login is not None and not login_valido(login):
        return "Usuário inválido. Use de 3 a 30 letras minúsculas sem acento, números, ponto, hífen ou sublinhado."

    outros = db.query(Usuario)
    if ignorar_id is not None:
        outros = outros.filter(Usuario.id != ignorar_id)

    if email is not None and outros.filter(Usuario.email == email).first():
        return f"O e-mail {email} já está em uso."

    if login is not None and outros.filter(Usuario.login == login).first():
        return f"O usuário {login} já está em uso."

    return None


def _gravar_apartamento(
    db: Session,
    usuario: Usuario,
    apartamento_id: int | None,
    principal: bool,
    qtd_moradores: float | None,
):
    """Liga a pessoa ao apartamento, marca o(a) responsável e atualiza o nº de moradores."""
    if apartamento_id != _apartamento_da_pessoa(db, usuario.id):
        db.query(UsuarioApartamento).filter(UsuarioApartamento.usuario_id == usuario.id).delete()
        if apartamento_id is not None:
            db.add(UsuarioApartamento(usuario_id=usuario.id, apartamento_id=apartamento_id))

    # Só há um(a) responsável por apartamento: ao marcar esta pessoa, desmarca as outras
    usuario.principal = principal and apartamento_id is not None
    if usuario.principal:
        outros_ids = [
            outro_id
            for (outro_id,) in db.query(UsuarioApartamento.usuario_id)
            .filter(
                UsuarioApartamento.apartamento_id == apartamento_id,
                UsuarioApartamento.usuario_id != usuario.id,
            )
            .all()
        ]
        if outros_ids:
            db.query(Usuario).filter(Usuario.id.in_(outros_ids)).update(
                {Usuario.principal: False}, synchronize_session=False
            )

    if apartamento_id is not None and qtd_moradores is not None:
        db.get(Apartamento, apartamento_id).qtd_moradores = qtd_moradores


def _pagina_moradores(request: Request, db: Session, erro: str | None = None):
    usuarios = db.query(Usuario).all()
    apartamentos = (
        db.query(Apartamento)
        .filter(Apartamento.ativo == True)  # noqa: E712
        .order_by(Apartamento.numero)
        .all()
    )

    vinculos = (
        db.query(UsuarioApartamento.usuario_id, Apartamento.numero)
        .join(Apartamento, Apartamento.id == UsuarioApartamento.apartamento_id)
        .all()
    )
    aptos_por_usuario = {}
    for usuario_id, numero in vinculos:
        aptos_por_usuario.setdefault(usuario_id, []).append(numero)

    def chave_apartamento(u):
        aptos = aptos_por_usuario.get(u.id)
        return _chave_numero(min(aptos, key=_chave_numero)) if aptos else None

    colunas = {
        "nome": lambda u: _chave_texto(u.nome),
        "apartamento": chave_apartamento,
        "situacao": lambda u: 0 if u.ativo else 1,  # ativos primeiro
    }
    ordem, direcao = _ler_ordem(request, "moradores", set(colunas), padrao="nome")
    usuarios = _ordenar(usuarios, colunas[ordem], direcao, desempate=lambda u: _chave_texto(u.nome))

    return templates.TemplateResponse(
        request=request,
        name="admin/moradores.html",
        context={
            "usuarios": usuarios,
            "apartamentos": apartamentos,
            "aptos_por_usuario": aptos_por_usuario,
            "erro": erro,
            "ordem": ordem,
            "direcao": direcao,
        },
        status_code=400 if erro else 200,
    )


@router.get("/moradores")
def listar_moradores(
    request: Request,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    return _pagina_moradores(request, db)


@router.post("/moradores")
def criar_morador(
    request: Request,
    nome: str = Form(...),
    email: str = Form(""),
    login: str = Form(""),
    senha: str = Form(...),
    apartamento_id: int = Form(...),
    principal: str | None = Form(None),
    qtd_moradores: str = Form(""),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    nome = nome.strip()
    email = email.strip().lower() or None
    login = login.strip().lower() or None

    erro = _conferir_dados(db, nome, email, login)
    if erro:
        return _pagina_moradores(request, db, erro)

    if len(senha) < 8:
        return _pagina_moradores(request, db, "A senha precisa ter pelo menos 8 caracteres.")

    if db.get(Apartamento, apartamento_id) is None:
        return _pagina_moradores(request, db, "Apartamento inválido.")

    quantidade, erro = _ler_qtd_moradores(qtd_moradores)
    if erro:
        return _pagina_moradores(request, db, erro)

    usuario = Usuario(
        nome=nome,
        email=email,
        login=login,
        senha_hash=gerar_hash_senha(senha),
        ativo=True,
        administrador=False,
        principal=False,
    )
    db.add(usuario)
    db.flush()  # gera o id antes de criar o vínculo

    _gravar_apartamento(db, usuario, apartamento_id, principal is not None, quantidade)
    db.commit()

    return RedirectResponse(url="/admin/moradores", status_code=303)


def _pagina_editar_morador(request: Request, db: Session, usuario: Usuario, erro: str | None = None):
    apartamentos = db.query(Apartamento).order_by(Apartamento.numero).all()
    apartamento_atual = _apartamento_da_pessoa(db, usuario.id)
    qtd_atual = db.get(Apartamento, apartamento_atual).qtd_moradores if apartamento_atual else None
    return templates.TemplateResponse(
        request=request,
        name="admin/morador_editar.html",
        context={
            "usuario": usuario,
            "apartamentos": apartamentos,
            "apartamento_atual": apartamento_atual,
            "qtd_atual": qtd_atual,
            "erro": erro,
        },
        status_code=400 if erro else 200,
    )


@router.get("/moradores/{usuario_id}/editar")
def editar_morador(
    request: Request,
    usuario_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        return RedirectResponse(url="/admin/moradores", status_code=303)

    return _pagina_editar_morador(request, db, usuario)


@router.post("/moradores/{usuario_id}/editar")
def salvar_morador(
    request: Request,
    usuario_id: int,
    nome: str = Form(...),
    email: str = Form(""),
    login: str = Form(""),
    nova_senha: str = Form(""),
    apartamento_id: str = Form(""),
    principal: str | None = Form(None),
    qtd_moradores: str = Form(""),
    ativo: str | None = Form(None),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        return RedirectResponse(url="/admin/moradores", status_code=303)

    nome = nome.strip()
    email = email.strip().lower() or None
    login = login.strip().lower() or None

    # ---- Conferências (nada é alterado antes de passar por todas) ----
    erro = _conferir_dados(db, nome, email, login, ignorar_id=usuario.id)
    if erro:
        return _pagina_editar_morador(request, db, usuario, erro)

    if nova_senha and len(nova_senha) < 8:
        return _pagina_editar_morador(
            request, db, usuario, "A nova senha precisa ter pelo menos 8 caracteres."
        )

    novo_apartamento = int(apartamento_id) if apartamento_id.isdigit() else None
    if novo_apartamento is not None and db.get(Apartamento, novo_apartamento) is None:
        return _pagina_editar_morador(request, db, usuario, "Apartamento inválido.")

    quantidade, erro = _ler_qtd_moradores(qtd_moradores)
    if erro:
        return _pagina_editar_morador(request, db, usuario, erro)

    # ---- Tudo certo: grava as mudanças ----
    usuario.nome = nome
    usuario.email = email
    usuario.login = login

    if nova_senha:
        usuario.senha_hash = gerar_hash_senha(nova_senha)

    # A administradora não pode desativar a si mesma
    if usuario.id != admin.id:
        usuario.ativo = ativo is not None

    _gravar_apartamento(db, usuario, novo_apartamento, principal is not None, quantidade)
    db.commit()

    return RedirectResponse(url="/admin/moradores", status_code=303)


@router.post("/moradores/{usuario_id}/alternar")
def alternar_morador(
    usuario_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    usuario = db.get(Usuario, usuario_id)

    # A administradora não pode desativar a si mesma
    if usuario is not None and usuario.id != admin.id:
        usuario.ativo = not usuario.ativo
        db.commit()

    return RedirectResponse(url="/admin/moradores", status_code=303)


@router.post("/moradores/{usuario_id}/excluir")
def excluir_morador(
    request: Request,
    usuario_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        return RedirectResponse(url="/admin/moradores", status_code=303)

    # Administradoras não podem ser excluídas por aqui (evita apagar o próprio acesso)
    if usuario.administrador or usuario.id == admin.id:
        return _pagina_moradores(request, db, "Não é possível excluir uma administradora.")

    db.query(UsuarioApartamento).filter(UsuarioApartamento.usuario_id == usuario.id).delete()
    db.delete(usuario)
    db.commit()

    return RedirectResponse(url="/admin/moradores", status_code=303)


# ---------- Prédio ----------

def _predio(db: Session) -> Predio:
    """Devolve os dados do prédio, criando a linha na primeira vez."""
    predio = db.get(Predio, 1)
    if predio is None:
        predio = Predio(id=1)
        db.add(predio)
        db.flush()
    return predio


@router.get("/predio")
def pagina_predio(
    request: Request,
    salvo: int = 0,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    return templates.TemplateResponse(
        request=request,
        name="admin/predio.html",
        context={"predio": _predio(db), "erro": None, "salvo": bool(salvo)},
    )


@router.post("/predio")
def salvar_predio(
    request: Request,
    nome: str = Form(""),
    logradouro: str = Form(""),
    numero: str = Form(""),
    bairro: str = Form(""),
    cidade: str = Form(""),
    uf: str = Form(""),
    cep: str = Form(""),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    predio = _predio(db)
    cep_numeros = "".join(c for c in cep if c.isdigit())
    uf = uf.strip().upper()

    erro = None
    if cep_numeros and len(cep_numeros) != 8:
        erro = "O CEP deve ter 8 números."
    elif uf and (len(uf) != 2 or not uf.isalpha()):
        erro = "A UF deve ter 2 letras (ex.: RS)."

    if erro:
        return templates.TemplateResponse(
            request=request,
            name="admin/predio.html",
            context={"predio": predio, "erro": erro, "salvo": False},
            status_code=400,
        )

    predio.nome = nome.strip() or None
    predio.logradouro = logradouro.strip() or None
    predio.numero = numero.strip() or None
    predio.bairro = bairro.strip() or None
    predio.cidade = cidade.strip() or None
    predio.uf = uf or None
    predio.cep = cep_numeros or None
    db.commit()

    return RedirectResponse(url="/admin/predio?salvo=1", status_code=303)


# ---------- Avisos ----------

def _ler_aviso(db: Session, titulo: str, texto: str, apartamento_id: str):
    """Confere o formulário do aviso. Devolve (titulo, texto, apartamento_id, erro)."""
    titulo = titulo.strip()
    texto = texto.strip()
    destino = int(apartamento_id) if apartamento_id.isdigit() else None

    if not titulo:
        return titulo, texto, destino, "Informe o título do aviso."
    if not texto:
        return titulo, texto, destino, "Escreva o texto do aviso."
    if destino is not None and db.get(Apartamento, destino) is None:
        return titulo, texto, destino, "Apartamento inválido."
    return titulo, texto, destino, None


def _pagina_avisos(request: Request, db: Session, erro: str | None = None, editando: Aviso | None = None):
    avisos = db.query(Aviso).order_by(Aviso.posicao, Aviso.id.desc()).all()
    apartamentos = sorted(db.query(Apartamento).all(), key=lambda a: _chave_numero(a.numero))
    return templates.TemplateResponse(
        request=request,
        name="admin/avisos.html",
        context={"avisos": avisos, "apartamentos": apartamentos, "erro": erro, "editando": editando},
        status_code=400 if erro else 200,
    )


@router.get("/avisos")
def listar_avisos(
    request: Request,
    editar: int = 0,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    editando = db.get(Aviso, editar) if editar else None
    return _pagina_avisos(request, db, editando=editando)


@router.post("/avisos")
def criar_aviso(
    request: Request,
    titulo: str = Form(""),
    texto: str = Form(""),
    apartamento_id: str = Form(""),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    titulo, texto, destino, erro = _ler_aviso(db, titulo, texto, apartamento_id)
    if erro:
        return _pagina_avisos(request, db, erro)

    # Aviso novo entra no topo da lista
    menor = min((a.posicao for a in db.query(Aviso).all()), default=1)
    db.add(Aviso(titulo=titulo, texto=texto, apartamento_id=destino, visivel=True, posicao=menor - 1))
    db.commit()
    return RedirectResponse(url="/admin/avisos", status_code=303)


@router.post("/avisos/{aviso_id}/editar")
def salvar_aviso(
    request: Request,
    aviso_id: int,
    titulo: str = Form(""),
    texto: str = Form(""),
    apartamento_id: str = Form(""),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    aviso = db.get(Aviso, aviso_id)
    if aviso is None:
        return RedirectResponse(url="/admin/avisos", status_code=303)

    titulo, texto, destino, erro = _ler_aviso(db, titulo, texto, apartamento_id)
    if erro:
        return _pagina_avisos(request, db, erro, editando=aviso)

    aviso.titulo = titulo
    aviso.texto = texto
    aviso.apartamento_id = destino
    db.commit()
    return RedirectResponse(url="/admin/avisos", status_code=303)


@router.post("/avisos/{aviso_id}/alternar")
def alternar_aviso(
    aviso_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    aviso = db.get(Aviso, aviso_id)
    if aviso is not None:
        aviso.visivel = not aviso.visivel
        db.commit()
    return RedirectResponse(url="/admin/avisos", status_code=303)


@router.post("/avisos/{aviso_id}/excluir")
def excluir_aviso(
    aviso_id: int,
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    aviso = db.get(Aviso, aviso_id)
    if aviso is not None:
        db.delete(aviso)
        db.commit()
    return RedirectResponse(url="/admin/avisos", status_code=303)


def _avisos_em_ordem(db: Session) -> list[Aviso]:
    return db.query(Aviso).order_by(Aviso.posicao, Aviso.id.desc()).all()


def _renumerar(avisos: list[Aviso]):
    """Grava a ordem da lista como 0, 1, 2..."""
    for posicao, aviso in enumerate(avisos):
        aviso.posicao = posicao


@router.post("/avisos/ordem")
def reordenar_avisos(
    ids: list[int] = Body(..., embed=True),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    """Recebe a nova ordem depois de arrastar: {"ids": [3, 1, 2]}."""
    avisos = {a.id: a for a in db.query(Aviso).all()}
    em_ordem = [avisos[i] for i in ids if i in avisos]
    # Algum aviso que não veio na lista (ex.: criado em outra aba) vai para o fim
    em_ordem += [a for a in _avisos_em_ordem(db) if a.id not in ids]
    _renumerar(em_ordem)
    db.commit()
    return JSONResponse({"ok": True})


@router.post("/avisos/{aviso_id}/mover")
def mover_aviso(
    aviso_id: int,
    direcao: str = Form(...),
    admin: Usuario = Depends(administrador),
    db: Session = Depends(get_db),
):
    """Botões ↑ e ↓: troca o aviso de lugar com o vizinho."""
    avisos = _avisos_em_ordem(db)
    indice = next((i for i, a in enumerate(avisos) if a.id == aviso_id), None)
    if indice is not None:
        vizinho = indice - 1 if direcao == "cima" else indice + 1
        if 0 <= vizinho < len(avisos):
            avisos[indice], avisos[vizinho] = avisos[vizinho], avisos[indice]
            _renumerar(avisos)
            db.commit()
    return RedirectResponse(url="/admin/avisos", status_code=303)

