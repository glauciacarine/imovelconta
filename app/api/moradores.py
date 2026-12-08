from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api import esquemas
from app.api.dependencias import administradora_da_api, erro
from app.database import get_db
from app.models import Apartamento, PedidoSenha, Usuario, UsuarioApartamento
from app.regras import (
    apartamento_da_pessoa,
    chave_texto,
    conferir_dados_pessoa,
    gravar_apartamento_da_pessoa,
    ler_qtd_moradores,
)
from app.security import gerar_hash_senha, gerar_senha_provisoria

router = APIRouter(prefix="/admin/moradores", tags=["Moradores(as)"])


def _em_resposta(db: Session, usuario: Usuario, detalhe: bool = False) -> dict:
    """Junta os dados da pessoa com o apartamento dela."""
    apartamento_id = apartamento_da_pessoa(db, usuario.id)
    apartamento = db.get(Apartamento, apartamento_id) if apartamento_id else None
    dados = esquemas.Morador.model_validate(usuario).model_dump()
    dados["apartamento_id"] = apartamento_id
    dados["apartamento_numero"] = apartamento.numero if apartamento else None
    if detalhe:
        dados["qtd_moradores"] = apartamento.qtd_moradores if apartamento else None
    return dados


def _buscar(db: Session, usuario_id: int) -> Usuario:
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        erro("Morador(a) não encontrado(a).", 404)
    return usuario


def _limpar(dados: esquemas.MoradorEntrada):
    nome = dados.nome.strip()
    email = (dados.email or "").strip().lower() or None
    login = (dados.login or "").strip().lower() or None
    return nome, email, login


@router.get("", response_model=list[esquemas.Morador])
def listar(
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    usuarios = sorted(db.query(Usuario).all(), key=lambda u: chave_texto(u.nome))
    return [_em_resposta(db, u) for u in usuarios]


@router.post("", response_model=esquemas.Morador, status_code=201)
def criar(
    dados: esquemas.MoradorEntrada,
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    nome, email, login = _limpar(dados)

    mensagem = conferir_dados_pessoa(db, nome, email, login)
    if mensagem:
        erro(mensagem)

    if not dados.senha or len(dados.senha) < 8:
        erro("A senha precisa ter pelo menos 8 caracteres.")

    if dados.apartamento_id is None or db.get(Apartamento, dados.apartamento_id) is None:
        erro("Apartamento inválido.")

    quantidade, mensagem = ler_qtd_moradores(dados.qtd_moradores)
    if mensagem:
        erro(mensagem)

    usuario = Usuario(
        nome=nome,
        email=email,
        login=login,
        senha_hash=gerar_hash_senha(dados.senha),
        ativo=True,
        administrador=False,
        principal=False,
        trocar_senha=True,  # a senha inicial foi a administração que criou
    )
    db.add(usuario)
    db.flush()  # gera o id antes de criar o vínculo com o apartamento

    gravar_apartamento_da_pessoa(db, usuario, dados.apartamento_id, dados.principal, quantidade)
    db.commit()
    return _em_resposta(db, usuario)


@router.get("/{usuario_id}", response_model=esquemas.MoradorDetalhe)
def detalhar(
    usuario_id: int,
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    return _em_resposta(db, _buscar(db, usuario_id), detalhe=True)


@router.put("/{usuario_id}", response_model=esquemas.Morador)
def atualizar(
    usuario_id: int,
    dados: esquemas.MoradorEntrada,
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    usuario = _buscar(db, usuario_id)
    nome, email, login = _limpar(dados)

    # ---- Conferências (nada é alterado antes de passar por todas) ----
    mensagem = conferir_dados_pessoa(db, nome, email, login, ignorar_id=usuario.id)
    if mensagem:
        erro(mensagem)

    if dados.senha and len(dados.senha) < 8:
        erro("A nova senha precisa ter pelo menos 8 caracteres.")

    if dados.apartamento_id is not None and db.get(Apartamento, dados.apartamento_id) is None:
        erro("Apartamento inválido.")

    quantidade, mensagem = ler_qtd_moradores(dados.qtd_moradores)
    if mensagem:
        erro(mensagem)

    # ---- Tudo certo: grava ----
    usuario.nome = nome
    usuario.email = email
    usuario.login = login
    if dados.senha:
        usuario.senha_hash = gerar_hash_senha(dados.senha)
        # Senha definida pela administração para outra pessoa: ela troca no próximo login
        if usuario.id != admin.id:
            usuario.trocar_senha = True

    # A administradora não pode desativar a si mesma
    if usuario.id != admin.id:
        usuario.ativo = dados.ativo

    gravar_apartamento_da_pessoa(db, usuario, dados.apartamento_id, dados.principal, quantidade)
    db.commit()
    return _em_resposta(db, usuario)


@router.post("/{usuario_id}/alternar", response_model=esquemas.Morador)
def ativar_ou_desativar(
    usuario_id: int,
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    usuario = _buscar(db, usuario_id)
    if usuario.id == admin.id:
        erro("Você não pode desativar a sua própria conta.")

    usuario.ativo = not usuario.ativo
    db.commit()
    return _em_resposta(db, usuario)


@router.post("/{usuario_id}/senha-provisoria", response_model=esquemas.SenhaProvisoria)
def gerar_senha_provisoria_para(
    usuario_id: int,
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    """Cria uma senha aleatória. A pessoa entra com ela e é obrigada a criar a própria."""
    usuario = _buscar(db, usuario_id)
    if usuario.id == admin.id:
        erro("Para a sua própria conta, use Trocar senha no menu.")

    senha = gerar_senha_provisoria()
    usuario.senha_hash = gerar_hash_senha(senha)
    usuario.trocar_senha = True

    # Os pedidos de nova senha dessa pessoa ficam atendidos
    db.query(PedidoSenha).filter(
        PedidoSenha.usuario_id == usuario.id, PedidoSenha.atendido == False  # noqa: E712
    ).update({PedidoSenha.atendido: True}, synchronize_session=False)

    db.commit()
    # A senha só aparece nesta resposta: no banco fica guardado apenas o hash
    return {"senha": senha}


@router.delete("/{usuario_id}", response_model=esquemas.Ok)
def excluir(
    usuario_id: int,
    admin: Usuario = Depends(administradora_da_api),
    db: Session = Depends(get_db),
):
    usuario = _buscar(db, usuario_id)

    # Administradoras não podem ser excluídas por aqui (evita apagar o próprio acesso)
    if usuario.administrador or usuario.id == admin.id:
        erro("Não é possível excluir uma administradora.", 409)

    db.query(UsuarioApartamento).filter(UsuarioApartamento.usuario_id == usuario.id).delete()
    db.query(PedidoSenha).filter(PedidoSenha.usuario_id == usuario.id).delete()
    db.delete(usuario)
    db.commit()
    return esquemas.Ok()
