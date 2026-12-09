import base64
import re
from datetime import datetime
from zoneinfo import ZoneInfo

import pyarrow as pa

from luarapp import UserError, action, connection, dataset

MODELO_QWEN = "qwen/qwen3.8-27b"

TIPOS_ACEITOS = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
}

ESTILOS = {
    "natural": (
        "Descreva a imagem em linguagem natural, clara, fluida e acolhedora. "
        "Comece pela cena principal e depois comente detalhes marcantes, cores, "
        "ambiente e clima da foto."
    ),
    "detalhada": (
        "Faça uma descrição completa e minuciosa da imagem: sujeito principal, "
        "objetos em primeiro e segundo plano, cores, iluminação, composição, "
        "expressões e qualquer texto visível (transcreva textos se houver)."
    ),
    "acessibilidade": (
        "Escreva uma audiodescrição / texto alternativo (alt text) objetivo, "
        "preciso e acessível para pessoas com deficiência visual, sem floreios "
        "desnecessários, em 1 ou 2 parágrafos diretos."
    ),
    "criativa": (
        "Descreva a imagem de forma criativa, leve e divertida, como se estivesse "
        "contando uma pequena história encantadora sobre o momento capturado, "
        "mantendo fidelidade ao que realmente aparece na imagem."
    ),
    "redes_sociais": (
        "Crie uma descrição curta e envolvente para redes sociais com base na imagem, "
        "seguida de 4 a 6 hashtags relevantes ao conteúdo."
    ),
}

SCHEMA_HISTORICO = pa.schema(
    [
        ("criado_em", pa.string()),
        ("arquivo", pa.string()),
        ("estilo", pa.string()),
        ("pergunta", pa.string()),
        ("descricao", pa.string()),
    ]
)

MAX_B64_BYTES = 10 * 1024 * 1024  # 10 MB em base64


def _limpar_base64(imagem_base64: str, mime_type: str) -> tuple[str, str]:
    valor = (imagem_base64 or "").strip()
    mime = (mime_type or "image/jpeg").strip().lower()

    if valor.startswith("data:") and ";base64," in valor:
        cabecalho, valor = valor.split(";base64,", 1)
        mime_detectado = cabecalho[5:].strip().lower()
        if mime_detectado:
            mime = mime_detectado

    if mime == "image/jpg":
        mime = "image/jpeg"

    if mime not in TIPOS_ACEITOS:
        raise UserError(
            f"Formato de imagem não suportado ({mime}). Use JPEG, PNG, WebP ou GIF."
        )

    valor = "".join(valor.split())
    if not valor:
        raise UserError("Nenhuma imagem foi enviada. Selecione uma imagem para descrever.")

    if len(valor) > MAX_B64_BYTES:
        raise UserError(
            "A imagem ficou muito grande para envio. Tente uma imagem menor ou redimensionada."
        )

    try:
        base64.b64decode(valor, validate=True)
    except Exception:
        raise UserError("Os dados da imagem parecem inválidos. Tente carregar o arquivo novamente.")

    return valor, mime


def _extrair_texto_groq(resposta) -> str:
    if isinstance(resposta, dict):
        erro = resposta.get("error")
        if erro:
            msg = erro.get("message") if isinstance(erro, dict) else str(erro)
            raise UserError(f"A API do Groq retornou um erro: {msg}")
        escolhas = resposta.get("choices") or []
        if escolhas and isinstance(escolhas[0], dict):
            msg = escolhas[0].get("message") or {}
            conteudo = msg.get("content", "")
            if isinstance(conteudo, str):
                limpo = re.sub(r"<think>.*?</think>", "", conteudo, flags=re.DOTALL).strip()
                return limpo
    return ""


def _registrar_historico(arquivo: str, estilo: str, pergunta: str, descricao: str, criado_em: str):
    registros = []
    if "historico" in dataset.list():
        try:
            tabela_atual = dataset.load("historico")
            registros = tabela_atual.to_pylist()
        except Exception:
            registros = []

    novo = {
        "criado_em": criado_em,
        "arquivo": (arquivo or "imagem").strip()[:120],
        "estilo": estilo,
        "pergunta": (pergunta or "").strip()[:240],
        "descricao": descricao,
    }
    registros = [novo, *registros][:25]
    dataset.save("historico", pa.Table.from_pylist(registros, schema=SCHEMA_HISTORICO), mode="replace")


@action
def descrever_imagem(
    imagem_base64: str,
    mime_type: str = "image/jpeg",
    estilo: str = "natural",
    nome_arquivo: str = "imagem",
    pergunta: str = "",
):
    """Envia uma imagem ao modelo Qwen via Groq e retorna uma descrição em linguagem natural."""
    b64, mime = _limpar_base64(imagem_base64, mime_type)

    estilo_chave = (estilo or "natural").strip().lower()
    if estilo_chave not in ESTILOS:
        estilo_chave = "natural"

    instrucao_estilo = ESTILOS[estilo_chave]
    pergunta_limpa = (pergunta or "").strip()

    prompt_texto = instrucao_estilo
    if pergunta_limpa:
        prompt_texto += f"\n\nFoque também em responder a esta pergunta do usuário: {pergunta_limpa}"

    sistema = (
        "Você é a Lente Mágica, um assistente especialista em visão computacional e descrição "
        "de imagens. Responda sempre em português do Brasil natural, claro e bem escrito. "
        "Descreva apenas o que realmente está visível na imagem, sem inventar fatos."
    )

    payload = {
        "model": MODELO_QWEN,
        "messages": [
            {"role": "system", "content": sistema},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt_texto},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{mime};base64,{b64}"},
                    },
                ],
            },
        ],
        "temperature": 0.7,
        "max_completion_tokens": 1024,
        "reasoning_effort": "none",
    }

    try:
        resposta = connection("groq").post(
            "/openai/v1/chat/completions",
            json=payload,
            headers={"User-Agent": "LenteMagica/1.0"},
        )
    except UserError:
        raise
    except Exception as exc:
        raise UserError(f"Não foi possível consultar o modelo Qwen no Groq: {exc}")

    descricao = _extrair_texto_groq(resposta)
    if not descricao:
        raise UserError("O modelo retornou uma resposta vazia. Tente novamente com outra imagem.")

    criado_em = datetime.now(ZoneInfo("America/Sao_Paulo")).isoformat()
    _registrar_historico(nome_arquivo, estilo_chave, pergunta_limpa, descricao, criado_em)

    return {
        "descricao": descricao,
        "estilo": estilo_chave,
        "arquivo": nome_arquivo,
        "modelo": f"{MODELO_QWEN} (Groq)",
        "criado_em": criado_em,
    }


@action
def limpar_historico():
    """Remove todas as descrições salvas no histórico local do app."""
    vazio = pa.Table.from_pylist([], schema=SCHEMA_HISTORICO)
    dataset.save("historico", vazio, mode="replace")
    return {"limpo": True}
