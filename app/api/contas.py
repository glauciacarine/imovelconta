"""Contas de energia e água: lançamento pela administração e PDF para as moradoras."""
import uuid
from datetime import date

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api import esquemas
from app.api.dependencias import administradora_da_api, erro, usuario_da_api
from app.config import PASTA_CONTAS, TAMANHO_MAXIMO_PDF
from app.database import get_db
from app.models import Apartamento, Cobranca, Conta, Usuario, UsuarioApartamento
from app.regras import (
    chave_numero,
    dividir_conta_de_agua,
    ler_referencia,
    ler_tipo_conta,
    ler_valor_em_centavos,
    ler_vencimento,
)

# Rotas só da administração
router = APIRouter(
    prefix="/admin/contas",
    tags=["Contas"],
    dependencies=[Depends(administradora_da_api)],
)

# Rota do PDF: administração e moradoras (cada uma só as contas do seu apartamento)
router_pdf = APIRouter(prefix="/contas", tags=["Contas"])


def em_resposta(conta: Conta) -> dict:
    cobrancas = sorted(conta.cobrancas, key=lambda c: chave_numero(c.apartamento.numero))
    return {
        "id": conta.id,
        "tipo": conta.tipo,
        "tipo_nome": conta.tipo_nome,
        "referencia": conta.referencia,
        "vencimento": conta.vencimento,
        "valor_total": conta.valor_total,
        "nome_original": conta.nome_original,
        "criado_em": conta.criado_em,
        "cobrancas": [
            {
                "id": c.id,
                "apartamento_id": c.apartamento_id,
                "apartamento_numero": c.apartamento.numero,
                "valor": c.valor,
                "qtd_moradores": c.qtd_moradores,
                "paga": c.paga,
                "paga_em": c.paga_em,
            }
            for c in cobrancas
        ],
    }


def _buscar(db: Session, conta_id: int) -> Conta:
    conta = db.get(Conta, conta_id)
    if conta is None:
        erro("Conta não encontrada.", 404)
    return conta


async def _salvar_pdf(arquivo: UploadFile) -> str:
    """Confere se é mesmo um PDF, grava com um nome aleatório e devolve esse nome."""
    conteudo = await arquivo.read(TAMANHO_MAXIMO_PDF + 1)
    if len(conteudo) > TAMANHO_MAXIMO_PDF:
        erro("O PDF é grande demais (máximo de 10 MB).")
    # Todo PDF começa com "%PDF-". Não confiamos só no nome do arquivo.
    if not conteudo.startswith(b"%PDF-"):
        erro("O arquivo precisa ser um PDF.")

    PASTA_CONTAS.mkdir(parents=True, exist_ok=True)
    nome = f"{uuid.uuid4().hex}.pdf"  # aleatório: ninguém adivinha o nome de outra conta
    (PASTA_CONTAS / nome).write_bytes(conteudo)
    return nome


@router.get("", response_model=list[esquemas.Conta])
def listar(db: Session = Depends(get_db)):
    contas = db.query(Conta).order_by(Conta.referencia.desc(), Conta.id.desc()).all()
    return [em_resposta(c) for c in contas]


@router.post("", response_model=esquemas.Conta, status_code=201)
async def lancar(
    tipo: str = Form(...),
    referencia: str = Form(...),
    valor: str = Form(...),
    vencimento: str = Form(""),
    apartamento_id: int | None = Form(None),
    arquivo: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Lança uma conta com o PDF.

    Energia: a conta inteira fica para o apartamento escolhido.
    Água: a conta é dividida pelo número de moradores de cada apartamento.
    """
    tipo, mensagem = ler_tipo_conta(tipo)
    if mensagem:
        erro(mensagem)
    referencia, mensagem = ler_referencia(referencia)
    if mensagem:
        erro(mensagem)
    total, mensagem = ler_valor_em_centavos(valor)
    if mensagem:
        erro(mensagem)
    data_vencimento, mensagem = ler_vencimento(vencimento)
    if mensagem:
        erro(mensagem)

    # Confere tudo antes de gravar o arquivo, para não sobrar PDF solto no servidor
    if tipo == "energia":
        apartamento = db.get(Apartamento, apartamento_id) if apartamento_id else None
        if apartamento is None:
            erro("Escolha o apartamento da conta de energia.")
        partes = [(apartamento, total, None)]
    else:
        apartamento_id = None
        divisao, mensagem = dividir_conta_de_agua(total, db.query(Apartamento).all())
        if mensagem:
            erro(mensagem)
        partes = [(apto, centavos, apto.qtd_moradores) for apto, centavos in divisao]

    mesmo_apartamento = (
        Conta.apartamento_id == apartamento_id if apartamento_id else Conta.apartamento_id.is_(None)
    )
    duplicada = (
        db.query(Conta)
        .filter(Conta.tipo == tipo, Conta.referencia == referencia, mesmo_apartamento)
        .first()
    )
    if duplicada:
        erro("Essa conta já foi lançada. Se quiser trocar, exclua a anterior antes.", 409)

    nome_arquivo = await _salvar_pdf(arquivo)

    conta = Conta(
        tipo=tipo,
        referencia=referencia,
        vencimento=data_vencimento,
        valor_total_centavos=total,
        arquivo=nome_arquivo,
        nome_original=(arquivo.filename or "")[:200] or None,
        apartamento_id=apartamento_id,
    )
    for apto, centavos, qtd in partes:
        conta.cobrancas.append(Cobranca(apartamento_id=apto.id, valor_centavos=centavos, qtd_moradores=qtd))

    db.add(conta)
    db.commit()
    return em_resposta(conta)


@router.post("/cobrancas/{cobranca_id}/paga", response_model=esquemas.Conta)
def marcar_paga(cobranca_id: int, dados: esquemas.MarcarPaga, db: Session = Depends(get_db)):
    cobranca = db.get(Cobranca, cobranca_id)
    if cobranca is None:
        erro("Cobrança não encontrada.", 404)

    cobranca.paga = dados.paga
    cobranca.paga_em = date.today() if dados.paga else None
    db.commit()
    return em_resposta(cobranca.conta)


@router.delete("/{conta_id}", response_model=esquemas.Ok)
def excluir(conta_id: int, db: Session = Depends(get_db)):
    conta = _buscar(db, conta_id)
    caminho = PASTA_CONTAS / conta.arquivo

    db.delete(conta)  # apaga junto as cobranças (cascade)
    db.commit()
    caminho.unlink(missing_ok=True)
    return esquemas.Ok()


@router_pdf.get("/{conta_id}/pdf")
def baixar_pdf(conta_id: int, usuario: Usuario = Depends(usuario_da_api), db: Session = Depends(get_db)):
    conta = _buscar(db, conta_id)

    if not usuario.administrador:
        # A moradora só baixa contas que têm cobrança para um apartamento dela
        permitido = (
            db.query(Cobranca)
            .join(
                UsuarioApartamento,
                UsuarioApartamento.apartamento_id == Cobranca.apartamento_id,
            )
            .filter(Cobranca.conta_id == conta.id, UsuarioApartamento.usuario_id == usuario.id)
            .first()
        )
        if permitido is None:
            erro("Conta não encontrada.", 404)  # 404, e não 403: não revela que a conta existe

    caminho = PASTA_CONTAS / conta.arquivo
    if not caminho.is_file():
        erro("O PDF desta conta não foi encontrado no servidor.", 404)

    return FileResponse(
        caminho,
        media_type="application/pdf",
        filename=f"{conta.tipo}-{conta.referencia}.pdf",
        content_disposition_type="inline",  # abre no navegador; dá para baixar de lá
    )
