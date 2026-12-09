# luarapp-examples

Coleção de **mini apps** feitos com o [luar-app](https://github.com/ei-raul/luar-app) que ficaram legais e merecem ser guardados como referência e inspiração para apps futuros.

O luar-app é uma plataforma self-hosted que executa mini apps de dados escritos por IA: conectar, processar e apresentar dados (dashboards, gráficos, chats, data storytelling). Este repositório **não** contém a plataforma, só apps prontos para publicar nela.

## Apps

| App | O que faz | Destaques |
|---|---|---|
| [descreve-imagem-groq](descreve-imagem-groq/) | Recebe uma imagem (JPEG, PNG, WebP ou GIF) e devolve uma descrição em linguagem natural, em estilos como natural, detalhada, acessibilidade (alt text) ou criativa. | Upload de arquivo, chamada a modelo de visão via conexão HTTP com a Groq, UI própria em HTML/CSS/JS |

## Estrutura de um app

Cada pasta na raiz é um app independente, no formato da [spec do mini app](https://github.com/ei-raul/luar-app/blob/main/docs/01-spec-mini-app.md):

```
meu-app/
├── app.toml          # manifesto: id, nome, conexões, datasets, ações, UI
├── backend/main.py   # ações em Python (decorators do pacote luarapp)
└── ui/               # interface (index.html, main.js, styles.css)
```

## Como rodar um app

Com o luar-app clonado e configurado (veja o [README da plataforma](https://github.com/ei-raul/luar-app#como-executar)), aponte os comandos para a pasta do app aqui:

```bash
# modo dev: publica e republica a cada mudança, sem login
uv run luarapp dev -a ../luarapp-examples/descreve-imagem-groq

# ou publicar num servidor já em execução
uv run luarapp deploy -a ../luarapp-examples/descreve-imagem-groq

# validar o manifesto sem publicar
uv run luarapp validate ../luarapp-examples/descreve-imagem-groq
```

Apps que usam conexões (como `groq`) precisam que a conexão seja cadastrada em **Conexões** e associada ao app em *Conexões do app* antes de rodar as ações. Credenciais nunca ficam no repositório.

## Adicionando um app

1. Copie a pasta do app para a raiz deste repositório, com um nome curto em kebab-case.
2. Confira que não há segredos, dados pessoais ou arquivos gerados (datasets, `.venv`, caches).
3. Rode `luarapp validate` na pasta.
4. Acrescente uma linha na tabela [Apps](#apps) dizendo o que ele faz e o que tem de interessante (a técnica, o padrão de UI, a integração), que é o que vai servir de inspiração depois.
