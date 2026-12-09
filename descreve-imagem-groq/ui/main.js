import { app } from "/sdk/luarapp.js";
import {
  h, mount, useState, useEffect, useRef, useCallback,
  AppLayout, Button, Badge, Panel, StatusPanel,
} from "/sdk/ui/v1/ui.js";

const ESTILOS = [
  { id: "natural", titulo: "Natural", emoji: "💬", desc: "Clara, fluida e amigável" },
  { id: "detalhada", titulo: "Detalhada", emoji: "🔎", desc: "Objetos, cores e textos" },
  { id: "acessibilidade", titulo: "Acessibilidade", emoji: "♿", desc: "Alt text direto e preciso" },
  { id: "criativa", titulo: "Criativa", emoji: "🎨", desc: "Leve, poética e divertida" },
  { id: "redes_sociais", titulo: "Redes sociais", emoji: "✨", desc: "Legenda + hashtags" },
];

const SUGESTOES_PERGUNTA = [
  "Qual texto aparece na imagem?",
  "Quais objetos se destacam?",
  "Descreva as cores e o ambiente",
  "O que parece estar acontecendo?",
];

const FORMATOS_ACEITOS = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function formatarTamanho(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatarDataHora(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function labelEstilo(id) {
  const encontrado = ESTILOS.find((e) => e.id === id);
  return encontrado ? `${encontrado.emoji} ${encontrado.titulo}` : id;
}

function prepararImagem(file) {
  return new Promise((resolve, reject) => {
    const tipo = (file.type || "").toLowerCase();
    if (!FORMATOS_ACEITOS.has(tipo)) {
      reject(new Error("Escolha uma imagem nos formatos JPEG, PNG, WebP ou GIF."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => reject(new Error("O arquivo não parece ser uma imagem válida."));
      img.onload = () => {
        const largura = img.naturalWidth || img.width;
        const altura = img.naturalHeight || img.height;

        // Mantém GIF original; redimensiona imagens muito grandes para agilizar o envio
        const maxLado = 1600;
        const precisaRedimensionar =
          tipo !== "image/gif" && (largura > maxLado || altura > maxLado || file.size > 2.2 * 1024 * 1024);

        if (!precisaRedimensionar) {
          resolve({
            dataUrl,
            mimeType: tipo,
            nome: file.name || "imagem",
            tamanho: file.size,
            largura,
            altura,
          });
          return;
        }

        const escala = Math.min(1, maxLado / Math.max(largura, altura));
        const novaLargura = Math.max(1, Math.round(largura * escala));
        const novaAltura = Math.max(1, Math.round(altura * escala));
        const canvas = document.createElement("canvas");
        canvas.width = novaLargura;
        canvas.height = novaAltura;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, novaLargura, novaAltura);

        const saidaMime = tipo === "image/png" ? "image/png" : "image/jpeg";
        const otimizada = canvas.toDataURL(saidaMime, 0.88);
        resolve({
          dataUrl: otimizada,
          mimeType: saidaMime,
          nome: file.name || "imagem",
          tamanho: Math.round((otimizada.length * 3) / 4),
          largura: novaLargura,
          altura: novaAltura,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function MascotIcon() {
  return h("svg", { width: 32, height: 32, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" },
    h("path", { d: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" }),
    h("circle", { cx: 12, cy: 13, r: 3.5 }),
    h("path", { d: "M18.5 3.5v2" }),
    h("path", { d: "M17.5 4.5h2" }),
  );
}

function UploadIcon() {
  return h("svg", { width: 28, height: 28, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" },
    h("rect", { x: 3, y: 3, width: 18, height: 18, rx: 3 }),
    h("circle", { cx: 8.5, cy: 8.5, r: 1.5 }),
    h("path", { d: "m21 15-5-5L5 21" }),
  );
}

function LenteMagicaApp() {
  const [imagem, setImagem] = useState(null);
  const [estilo, setEstilo] = useState("natural");
  const [pergunta, setPergunta] = useState("");
  const [resultado, setResultado] = useState(null);
  const [historico, setHistorico] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [erro, setErro] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [falando, setFalando] = useState(false);

  const fileInputRef = useRef(null);

  const carregarHistorico = useCallback(async () => {
    try {
      const lista = await app.datasets();
      const info = lista.find((d) => d.name === "historico");
      if (!info) {
        setHistorico([]);
        setUpdatedAt(null);
        return;
      }
      const dados = await app.dataset("historico");
      setHistorico(Array.isArray(dados) ? dados : []);
      setUpdatedAt(info.updated_at ?? null);
    } catch {
      // Histórico ainda não inicializado
    }
  }, []);

  useEffect(() => {
    carregarHistorico();
  }, [carregarHistorico]);

  const processarArquivo = useCallback(async (file) => {
    if (!file) return;
    setErro("");
    try {
      const preparada = await prepararImagem(file);
      setImagem(preparada);
      setCopiado(false);
    } catch (err) {
      setErro(err.message || "Erro ao carregar a imagem.");
    }
  }, []);

  // Suporte a colar imagem com Ctrl+V / Cmd+V
  useEffect(() => {
    function onPaste(event) {
      const itens = event.clipboardData?.items;
      if (!itens) return;
      for (const item of itens) {
        if (item.type && item.type.startsWith("image/")) {
          const arquivo = item.getAsFile();
          if (arquivo) {
            event.preventDefault();
            processarArquivo(arquivo);
            break;
          }
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [processarArquivo]);

  function abrirSeletor() {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  }

  function onDrop(event) {
    event.preventDefault();
    setDragging(false);
    const arquivo = event.dataTransfer?.files?.[0];
    if (arquivo) processarArquivo(arquivo);
  }

  async function descrever() {
    if (!imagem || busy) return;
    setBusy(true);
    setErro("");
    setCopiado(false);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    setFalando(false);

    try {
      const res = await app.call("descrever_imagem", {
        imagem_base64: imagem.dataUrl,
        mime_type: imagem.mimeType,
        estilo,
        nome_arquivo: imagem.nome,
        pergunta: pergunta.trim(),
      });
      setResultado(res);
      await carregarHistorico();
    } catch (err) {
      setErro(err.message || "Não foi possível descrever a imagem.");
    } finally {
      setBusy(false);
    }
  }

  async function copiarDescricao() {
    if (!resultado?.descricao) return;
    try {
      await navigator.clipboard.writeText(resultado.descricao);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2200);
    } catch {
      setErro("Não foi possível copiar automaticamente. Selecione o texto manualmente.");
    }
  }

  function alternarFala() {
    if (!resultado?.descricao || !("speechSynthesis" in window)) return;
    if (falando) {
      window.speechSynthesis.cancel();
      setFalando(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(resultado.descricao);
    utterance.lang = "pt-BR";
    utterance.onend = () => setFalando(false);
    utterance.onerror = () => setFalando(false);
    setFalando(true);
    window.speechSynthesis.speak(utterance);
  }

  async function limparTudoHistorico() {
    setErro("");
    try {
      await app.call("limpar_historico");
      setHistorico([]);
    } catch (err) {
      setErro(err.message || "Erro ao limpar o histórico.");
    }
  }

  const paragrafos = (resultado?.descricao || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return h(
    AppLayout,
    {
      title: "Lente Mágica",
      description: "Envie qualquer foto ou ilustração e descubra o que o Qwen enxerga nela.",
      period: "Análise sob demanda",
      source: "Qwen 3.8 27B via Groq",
      updatedAt,
    },

    // Hero divertido
    h("div", { className: "lm-hero" },
      h("div", { className: "lm-hero-content" },
        h("div", { className: "lm-mascot" }, h(MascotIcon)),
        h("div", null,
          h("h2", null, "Transforme imagens em palavras em segundos"),
          h("p", null, "Arraste, escolha ou cole (Ctrl+V) uma imagem JPEG, PNG, WebP ou GIF e escolha o estilo da descrição."),
        ),
      ),
      h("div", { className: "lm-model-pill" },
        h("span", { className: "lm-dot", "aria-hidden": "true" }),
        "Qwen 3.8 27B · Groq",
      ),
    ),

    erro && h(StatusPanel, {
      kind: "error",
      title: "Ops! Algo não saiu como esperado",
      message: erro,
    }),

    h("div", { className: "lm-workspace" },

      // Coluna esquerda: Upload + opções
      h(Panel, {
        title: "1. Sua imagem",
        description: "Carregue uma foto e escolha o tom da resposta.",
      },
        h("input", {
          ref: fileInputRef,
          type: "file",
          accept: "image/jpeg,image/png,image/webp,image/gif",
          className: "lm-hidden-input",
          onChange: (e) => processarArquivo(e.target.files?.[0]),
        }),

        !imagem
          ? h("div", {
              className: `lm-dropzone${dragging ? " is-dragging" : ""}`,
              role: "button",
              tabIndex: 0,
              "aria-label": "Selecionar ou soltar imagem",
              onClick: abrirSeletor,
              onKeyDown: (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  abrirSeletor();
                }
              },
              onDragOver: (e) => { e.preventDefault(); setDragging(true); },
              onDragLeave: () => setDragging(false),
              onDrop,
            },
              h("div", { className: "lm-dropzone-icon" }, h(UploadIcon)),
              h("p", { className: "lm-dropzone-title" }, dragging ? "Pode soltar a imagem aqui!" : "Clique ou arraste uma imagem aqui"),
              h("p", { className: "lm-dropzone-sub" }, "Dica: você também pode colar uma captura de tela com Ctrl+V"),
              h("div", { className: "lm-formats" },
                h("span", { className: "lm-format-chip" }, "JPEG"),
                h("span", { className: "lm-format-chip" }, "PNG"),
                h("span", { className: "lm-format-chip" }, "WebP"),
                h("span", { className: "lm-format-chip" }, "GIF"),
              ),
            )
          : h("div", { className: "lm-preview-box" },
              h("div", { className: "lm-preview-stage" },
                h("img", {
                  src: imagem.dataUrl,
                  alt: `Prévia de ${imagem.nome}`,
                  className: "lm-preview-img",
                }),
              ),
              h("div", { className: "lm-preview-bar" },
                h("div", { className: "lm-file-meta" },
                  h("span", { className: "lm-file-name", title: imagem.nome }, imagem.nome),
                  h("span", { className: "lm-file-info" }, `${imagem.largura}×${imagem.altura}px · ${formatarTamanho(imagem.tamanho)}`),
                ),
                h("div", { className: "lm-preview-actions" },
                  h(Button, { variant: "outline", onClick: abrirSeletor, disabled: busy }, "Trocar"),
                  h(Button, {
                    variant: "ghost",
                    disabled: busy,
                    onClick: () => { setImagem(null); setErro(""); },
                  }, "Remover"),
                ),
              ),
            ),

        h("label", { className: "lm-section-label" }, "Estilo da descrição"),
        h("div", { className: "lm-styles-grid" },
          ESTILOS.map((item) =>
            h("button", {
              key: item.id,
              type: "button",
              disabled: busy,
              className: `lm-style-btn${estilo === item.id ? " is-active" : ""}`,
              onClick: () => setEstilo(item.id),
            },
              h("span", { className: "lm-style-title" }, `${item.emoji} ${item.titulo}`),
              h("span", { className: "lm-style-desc" }, item.desc),
            ),
          ),
        ),

        h("label", { htmlFor: "lm-pergunta", className: "lm-section-label" }, "Pergunta opcional sobre a imagem"),
        h("input", {
          id: "lm-pergunta",
          type: "text",
          className: "lm-question-input",
          value: pergunta,
          disabled: busy,
          placeholder: "Ex.: O que está escrito na placa? Quantas pessoas aparecem?",
          onChange: (e) => setPergunta(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter" && imagem && !busy) descrever();
          },
        }),
        h("div", { className: "lm-suggestions" },
          SUGESTOES_PERGUNTA.map((sug) =>
            h("button", {
              key: sug,
              type: "button",
              className: "lm-suggestion-chip",
              disabled: busy,
              onClick: () => setPergunta(sug),
            }, sug),
          ),
        ),

        h("div", { className: "lm-cta-row" },
          h("button", {
            type: "button",
            className: "lm-cta-btn",
            disabled: !imagem || busy,
            onClick: descrever,
          }, busy ? "Analisando imagem com Qwen…" : "✨ Descrever imagem"),
        ),
      ),

      // Coluna direita: Resultado
      h(Panel, {
        title: "2. Descrição gerada",
        description: "Resultado em linguagem natural pronto para ler, ouvir ou copiar.",
      },
        busy
          ? h("div", { className: "lm-loader", role: "status" },
              h("div", { className: "lm-spinner", "aria-hidden": "true" }),
              h("strong", null, "Observando cada detalhe…"),
              h("span", { className: "ar-meta" }, "Enviando sua imagem para o Qwen 3.8 27B no Groq."),
            )
          : resultado
            ? h("div", { className: "lm-result-card" },
                h("div", { className: "lm-result-header" },
                  h("div", { className: "lm-result-badges" },
                    h(Badge, { variant: "secondary" }, labelEstilo(resultado.estilo)),
                    resultado.arquivo && h(Badge, { variant: "outline" }, resultado.arquivo),
                  ),
                  h("div", { className: "lm-result-actions" },
                    "speechSynthesis" in window && h(Button, {
                      variant: "outline",
                      onClick: alternarFala,
                    }, falando ? "⏹ Parar leitura" : "🔊 Ouvir"),
                    h(Button, {
                      variant: "secondary",
                      onClick: copiarDescricao,
                    }, copiado ? "✓ Copiado!" : "📋 Copiar"),
                  ),
                ),
                h("div", { className: "lm-description-body" },
                  paragrafos.map((texto, idx) => h("p", { key: idx }, texto)),
                ),
                resultado.criado_em && h("p", { className: "ar-meta", style: { marginTop: "0.9rem" } },
                  `Gerado em ${formatarDataHora(resultado.criado_em)} · ${resultado.modelo || "qwen/qwen3.8-27b (Groq)"}`,
                ),
              )
            : h("div", { className: "lm-empty-result" },
                h("div", { className: "lm-empty-emoji", "aria-hidden": "true" }, "🪄"),
                h("strong", null, "A mágica aparece aqui"),
                h("p", { className: "ar-meta", style: { marginTop: "0.35rem" } },
                  "Carregue uma imagem ao lado e clique em Descrever imagem para ver a resposta do Qwen.",
                ),
              ),
      ),
    ),

    // Histórico recente
    historico.length > 0 && h(Panel, {
      title: `Histórico recente (${historico.length})`,
      description: "Clique em qualquer descrição anterior para visualizá-la novamente.",
    },
      h("div", { style: { display: "flex", justifyContent: "flex-end", marginBottom: "0.6rem" } },
        h(Button, { variant: "ghost", onClick: limparTudoHistorico, disabled: busy }, "Limpar histórico"),
      ),
      h("div", { className: "lm-history-list" },
        historico.map((item, idx) =>
          h("button", {
            key: `${item.criado_em}-${idx}`,
            type: "button",
            className: "lm-history-item",
            onClick: () => {
              setResultado({
                descricao: item.descricao,
                estilo: item.estilo,
                arquivo: item.arquivo,
                criado_em: item.criado_em,
                modelo: "qwen/qwen3.8-27b (Groq)",
              });
              setCopiado(false);
            },
          },
            h("div", { className: "lm-history-top" },
              h("strong", null, item.arquivo || "imagem"),
              h("span", null, formatarDataHora(item.criado_em)),
            ),
            h("div", null, h(Badge, { variant: "secondary" }, labelEstilo(item.estilo))),
            h("div", { className: "lm-history-snippet" }, item.descricao),
          ),
        ),
      ),
    ),
  );
}

mount(document.getElementById("root"), h(LenteMagicaApp), { app });
