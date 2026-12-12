"""Leitura das contas de luz em PDF: de qual apartamento é e quando vence.

O apartamento é descoberto pelo número da instalação (cadastrado em cada
apartamento), que vem impresso na conta. O vencimento é procurado perto
da palavra "vencimento".
"""
import io
import re
import unicodedata
from datetime import date

from pypdf import PdfReader
from pypdf.errors import PdfReadError


def extrair_texto(conteudo: bytes) -> tuple[str | None, str | None]:
    """Devolve (texto, erro). O erro explica por que não deu para ler."""
    try:
        leitor = PdfReader(io.BytesIO(conteudo))
        if leitor.is_encrypted:
            # Alguns PDFs são "protegidos" sem senha de abertura; esses abrem com senha vazia
            if not leitor.decrypt(""):
                return None, "o PDF está protegido por senha"
        texto = "\n".join(pagina.extract_text() or "" for pagina in leitor.pages)
    except (PdfReadError, ValueError, KeyError, TypeError):
        return None, "não consegui abrir o PDF"
    except Exception:  # noqa: BLE001 (PDF malformado pode dar qualquer erro)
        return None, "não consegui abrir o PDF"

    if not texto.strip():
        return None, "o PDF não tem texto (parece uma imagem escaneada)"
    return texto, None


def so_digitos(texto: str | None) -> str:
    return re.sub(r"\D", "", texto or "")


def encontrar_apartamentos(texto: str, apartamentos: list) -> list:
    """Apartamentos cujo número de instalação aparece no texto da conta.

    Compara só os dígitos, porque a conta pode mostrar o número com pontos,
    traços ou espaços.
    """
    digitos = so_digitos(texto)
    encontrados = []
    for apartamento in apartamentos:
        instalacao = so_digitos(apartamento.instalacao_rge)
        if len(instalacao) >= 6 and instalacao in digitos:
            encontrados.append(apartamento)
    return encontrados


def _sem_acento(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn")


def encontrar_vencimento(texto: str) -> date | None:
    """Primeira data dd/mm/aaaa logo depois da palavra "vencimento"."""
    normal = _sem_acento(texto).lower()
    for marca in re.finditer(r"venc", normal):
        trecho = normal[marca.start(): marca.start() + 120]
        achou = re.search(r"(\d{2})/(\d{2})/(\d{4})", trecho)
        if achou:
            dia, mes, ano = (int(x) for x in achou.groups())
            try:
                return date(ano, mes, dia)
            except ValueError:
                continue
    return None
