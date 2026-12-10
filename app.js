/**
 * ============================================================================
 * CaçaPreço AI v2.0 - Arquitetura Resiliente Multi-Motor (ES6+ Vanilla JS)
 * ============================================================================
 * Melhorias críticas de engenharia implementadas:
 * 1. Auto-descoberta de modelos ativos na conta via GET /v1beta/models
 *    (resolve depreciações como gemini-2.5-flash -> 3.8-flash / 4-hydrogen).
 * 2. Pipeline em 2 Estágios para Grounding (Pesquisa em texto livre + Extração
 *    via responseSchema JSON), eliminando erros de JSON truncado ou vazio.
 * 3. Fallback Automático para Motor Híbrido Web (r.jina.ai em fontes brasileiras
 *    reais + estruturação gratuita no Gemini Free Tier) quando a chave do usuário
 *    não possui faturamento habilitado para Search Grounding nativo.
 * ============================================================================
 */

'use strict';

// ============================================================================
// CONSTANTES E CONFIGURAÇÕES
// ============================================================================
const STORAGE_KEYS = {
    API_KEY: 'cacapreco_gemini_api_key',
    LAST_LOCATION: 'cacapreco_last_location',
    THEME: 'cacapreco_theme',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Ordem de prioridade dos modelos Gemini para descoberta automática.
 * Inclui modelos recentes (Gemini 4 e 3.8) e legados com suporte gratuito a Grounding (2.5-flash-lite).
 */
const MODELOS_PRIORITARIOS = [
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-4-neon',
    'gemini-4-carbon',
];

/**
 * Schema JSON oficial usado na API do Gemini (Estágio de Estruturação)
 * para garantir resposta tipada e livre de falhas de sintaxe.
 */
const SCHEMA_OFERTAS_GEMINI = {
    type: 'OBJECT',
    properties: {
        cidade_pesquisada: { type: 'STRING' },
        produto_pesquisado: { type: 'STRING' },
        observacao_geral: { type: 'STRING' },
        ofertas: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    nome_produto: { type: 'STRING' },
                    marca: { type: 'STRING' },
                    especificacao: { type: 'STRING' },
                    preco: { type: 'NUMBER' },
                    loja: { type: 'STRING' },
                    endereco_bairro: { type: 'STRING' },
                    validade: { type: 'STRING' },
                    link: { type: 'STRING' },
                },
                required: ['nome_produto', 'preco', 'loja'],
            },
        },
    },
    required: ['observacao_geral', 'ofertas'],
};

// ============================================================================
// ESTADO DA APLICAÇÃO
// ============================================================================
const appState = {
    selectedCategory: 'Todos',
    isSearching: false,
    loadingIntervalId: null,
    cachedModels: null,
    cachedModelsKey: '',
};

// ============================================================================
// REFERÊNCIAS AO DOM
// ============================================================================
const dom = {
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    iconSun: document.getElementById('iconSun'),
    iconMoon: document.getElementById('iconMoon'),
    openApiModalBtn: document.getElementById('openApiModalBtn'),
    apiStatusDot: document.getElementById('apiStatusDot'),
    apiStatusText: document.getElementById('apiStatusText'),

    searchForm: document.getElementById('searchForm'),
    locationInput: document.getElementById('locationInput'),
    productInput: document.getElementById('productInput'),
    searchBtn: document.getElementById('searchBtn'),
    categoryButtons: document.querySelectorAll('.category-btn'),
    suggestionChips: document.querySelectorAll('.suggestion-chip'),

    initialState: document.getElementById('initialState'),
    loadingState: document.getElementById('loadingState'),
    loadingStatusText: document.getElementById('loadingStatusText'),
    errorState: document.getElementById('errorState'),
    errorTitle: document.getElementById('errorTitle'),
    errorMessage: document.getElementById('errorMessage'),
    errorActionBtn: document.getElementById('errorActionBtn'),
    resultsContainer: document.getElementById('resultsContainer'),

    searchEngineBadge: document.getElementById('searchEngineBadge'),
    resultsHeading: document.getElementById('resultsHeading'),
    resultsSummaryText: document.getElementById('resultsSummaryText'),
    bestPriceStat: document.getElementById('bestPriceStat'),
    averagePriceStat: document.getElementById('averagePriceStat'),
    offersCountStat: document.getElementById('offersCountStat'),
    localShortcutsBar: document.getElementById('localShortcutsBar'),
    offersGrid: document.getElementById('offersGrid'),
    sourcesSection: document.getElementById('sourcesSection'),
    searchQueriesList: document.getElementById('searchQueriesList'),
    groundingLinksList: document.getElementById('groundingLinksList'),

    apiKeyModal: document.getElementById('apiKeyModal'),
    modalBackdrop: document.getElementById('modalBackdrop'),
    closeApiModalBtn: document.getElementById('closeApiModalBtn'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    toggleApiKeyVisibility: document.getElementById('toggleApiKeyVisibility'),
    saveApiKeyBtn: document.getElementById('saveApiKeyBtn'),
    clearApiKeyBtn: document.getElementById('clearApiKeyBtn'),
    testApiKeyBtn: document.getElementById('testApiKeyBtn'),
    apiDiagnosticBox: document.getElementById('apiDiagnosticBox'),
    modalFeedback: document.getElementById('modalFeedback'),

    toastNotification: document.getElementById('toastNotification'),
    toastMessage: document.getElementById('toastMessage'),
};

// ============================================================================
// INICIALIZAÇÃO E EVENTOS
// ============================================================================

/**
 * Inicializa a aplicação carregando preferências salvas e vinculando eventos de interface.
 */
function inicializarAplicacao() {
    carregarTemaSalvo();
    carregarLocalizacaoSalva();
    atualizarStatusApiKey();
    registrarEventos();
}

/**
 * Registra todos os ouvintes de interação do usuário.
 */
function registrarEventos() {
    dom.themeToggleBtn.addEventListener('click', alternarTema);
    dom.openApiModalBtn.addEventListener('click', abrirModalApiKey);
    dom.closeApiModalBtn.addEventListener('click', fecharModalApiKey);
    dom.modalBackdrop.addEventListener('click', fecharModalApiKey);
    dom.saveApiKeyBtn.addEventListener('click', salvarApiKey);
    dom.clearApiKeyBtn.addEventListener('click', removerApiKey);
    dom.testApiKeyBtn.addEventListener('click', executarDiagnosticoApi);
    dom.toggleApiKeyVisibility.addEventListener('click', alternarVisibilidadeApiKey);

    document.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape' && !dom.apiKeyModal.classList.contains('hidden')) {
            fecharModalApiKey();
        }
    });

    dom.categoryButtons.forEach((botao) => {
        botao.addEventListener('click', () => {
            dom.categoryButtons.forEach((b) => b.classList.remove('active'));
            botao.classList.add('active');
            appState.selectedCategory = botao.dataset.category || 'Todos';
        });
    });

    dom.suggestionChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            dom.productInput.value = chip.textContent.trim();
            dom.productInput.focus();
        });
    });

    dom.searchForm.addEventListener('submit', manipularEnvioBusca);
}

// ============================================================================
// TEMA CLARO / ESCURO
// ============================================================================

/**
 * Aplica o tema salvo no localStorage ou o padrão do sistema operacional.
 */
function carregarTemaSalvo() {
    const temaSalvo = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefereEscuro = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (temaSalvo === 'dark' || (!temaSalvo && prefereEscuro)) {
        document.documentElement.classList.add('dark');
        dom.iconSun.classList.remove('hidden');
        dom.iconMoon.classList.add('hidden');
    } else {
        document.documentElement.classList.remove('dark');
        dom.iconSun.classList.add('hidden');
        dom.iconMoon.classList.remove('hidden');
    }
}

/**
 * Alterna entre modo claro e escuro salvando a preferência.
 */
function alternarTema() {
    const escuro = document.documentElement.classList.toggle('dark');
    localStorage.setItem(STORAGE_KEYS.THEME, escuro ? 'dark' : 'light');
    dom.iconSun.classList.toggle('hidden', !escuro);
    dom.iconMoon.classList.toggle('hidden', escuro);
}

// ============================================================================
// GERENCIAMENTO DA API KEY E DIAGNÓSTICO
// ============================================================================

/**
 * Restaura a última cidade digitada pelo usuário.
 */
function carregarLocalizacaoSalva() {
    const ultimaCidade = localStorage.getItem(STORAGE_KEYS.LAST_LOCATION);
    if (ultimaCidade) {
        dom.locationInput.value = ultimaCidade;
    }
}

/**
 * Obtém a chave API Gemini salva no localStorage.
 * @returns {string}
 */
function obterApiKey() {
    return (localStorage.getItem(STORAGE_KEYS.API_KEY) || '').trim();
}

/**
 * Atualiza o indicador visual no cabeçalho conforme presença da chave.
 */
function atualizarStatusApiKey() {
    const chave = obterApiKey();
    if (chave.length > 10) {
        dom.apiStatusDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-500';
        dom.apiStatusText.textContent = 'API Conectada';
    } else {
        dom.apiStatusDot.className = 'w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse';
        dom.apiStatusText.textContent = 'Configurar API';
    }
}

/**
 * Abre o modal da API Key.
 */
function abrirModalApiKey() {
    dom.apiKeyInput.value = obterApiKey();
    dom.apiKeyInput.type = 'password';
    dom.modalFeedback.classList.add('hidden');
    dom.apiDiagnosticBox.classList.add('hidden');
    dom.apiKeyModal.classList.remove('hidden');
    setTimeout(() => dom.apiKeyInput.focus(), 50);
}

/**
 * Fecha o modal da API Key.
 */
function fecharModalApiKey() {
    dom.apiKeyModal.classList.add('hidden');
}

/**
 * Alterna visibilidade do campo de senha da API Key.
 */
function alternarVisibilidadeApiKey() {
    dom.apiKeyInput.type = dom.apiKeyInput.type === 'password' ? 'text' : 'password';
}

/**
 * Salva a chave no localStorage e limpa o cache de modelos caso a chave tenha mudado.
 */
function salvarApiKey() {
    const novaChave = dom.apiKeyInput.value.trim();
    if (!novaChave || novaChave.length < 20) {
        exibirFeedbackModal('Insira uma chave de API válida do Google AI Studio.', true);
        return;
    }

    localStorage.setItem(STORAGE_KEYS.API_KEY, novaChave);
    appState.cachedModels = null;
    appState.cachedModelsKey = '';
    atualizarStatusApiKey();
    fecharModalApiKey();
    exibirToast('Chave da API salva com sucesso!');
}

/**
 * Remove a chave do localStorage.
 */
function removerApiKey() {
    localStorage.removeItem(STORAGE_KEYS.API_KEY);
    dom.apiKeyInput.value = '';
    appState.cachedModels = null;
    appState.cachedModelsKey = '';
    atualizarStatusApiKey();
    dom.apiDiagnosticBox.classList.add('hidden');
    exibirFeedbackModal('Chave removida deste navegador.', false);
    exibirToast('Chave da API removida.');
}

/**
 * Exibe mensagem de feedback dentro do modal.
 * @param {string} mensagem
 * @param {boolean} ehErro
 */
function exibirFeedbackModal(mensagem, ehErro) {
    dom.modalFeedback.textContent = mensagem;
    dom.modalFeedback.className = `text-xs font-semibold ${
        ehErro ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
    }`;
    dom.modalFeedback.classList.remove('hidden');
}

/**
 * Testa a chave informada diretamente no modal, listando modelos ativos e
 * verificando se o Google Search Grounding nativo está liberado ou se usará o Modo Híbrido.
 */
async function executarDiagnosticoApi() {
    const chaveTeste = dom.apiKeyInput.value.trim() || obterApiKey();
    if (!chaveTeste || chaveTeste.length < 20) {
        exibirFeedbackModal('Digite sua chave da API antes de testar.', true);
        return;
    }

    dom.testApiKeyBtn.disabled = true;
    dom.testApiKeyBtn.textContent = 'Testando...';
    dom.apiDiagnosticBox.classList.remove('hidden');
    dom.apiDiagnosticBox.innerHTML = '<p class="text-slate-500">Consultando modelos ativos na API do Google...</p>';

    try {
        const modelos = await descobrirModelosDisponiveis(chaveTeste, true);
        const topModelos = modelos.slice(0, 4).map((m) => `<code>${escaparHtml(m)}</code>`).join(', ');

        // Testa rapidamente se o Grounding nativo responde sem 429/403/404
        let groundingNativoOk = false;
        let detalheGrounding = 'Plano Gratuito detectado — Modo Híbrido Web será usado automaticamente.';

        try {
            const testeGrounding = await chamarGeminiRaw(chaveTeste, modelos[0], {
                contents: [{ role: 'user', parts: [{ text: 'Diga apenas OK' }] }],
                tools: [{ google_search: {} }],
                generationConfig: { maxOutputTokens: 64 },
            });
            if (testeGrounding) {
                groundingNativoOk = true;
                detalheGrounding = `Ativo via modelo <code>${escaparHtml(modelos[0])}</code>.`;
            }
        } catch (errGrounding) {
            if (errGrounding.status === 429) {
                detalheGrounding = 'Grounding nativo requer faturamento (erro 429 no Free Tier). O sistema usará o <strong>Motor Híbrido Web Gratuito</strong> automaticamente!';
            }
        }

        dom.apiDiagnosticBox.innerHTML = `
            <p class="font-bold text-emerald-600 dark:text-emerald-400">✅ Chave válida e conectada!</p>
            <p class="text-slate-600 dark:text-slate-300"><strong>Modelos ativos:</strong> ${topModelos || 'Padrão'}</p>
            <p class="text-slate-600 dark:text-slate-300">
                <strong>Google Search:</strong> ${groundingNativoOk ? '🟢' : '🟡'} ${detalheGrounding}
            </p>
        `;
    } catch (erro) {
        dom.apiDiagnosticBox.innerHTML = `
            <p class="font-bold text-red-600 dark:text-red-400">❌ Falha na conexão</p>
            <p class="text-slate-600 dark:text-slate-300">${escaparHtml(erro.message)}</p>
        `;
    } finally {
        dom.testApiKeyBtn.disabled = false;
        dom.testApiKeyBtn.textContent = 'Testar Conexão';
    }
}

// ============================================================================
// DESCOBERTA DE MODELOS E COMUNICAÇÃO BASE COM GEMINI REST API
// ============================================================================

/**
 * Consulta a lista real de modelos habilitados para a chave API no endpoint /v1beta/models
 * e ordena pela lista de prioridade, evitando erros 404 de modelos descontinuados.
 *
 * @param {string} apiKey
 * @param {boolean} [forcarAtualizacao=false]
 * @returns {Promise<string[]>}
 */
async function descobrirModelosDisponiveis(apiKey, forcarAtualizacao = false) {
    if (!forcarAtualizacao && appState.cachedModels && appState.cachedModelsKey === apiKey) {
        return appState.cachedModels;
    }

    const resp = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
        method: 'GET',
        headers: {
            'x-goog-api-key': apiKey,
        },
    });

    const dados = await resp.json().catch(() => null);
    if (!resp.ok) {
        const err = new Error(dados?.error?.message || `Erro HTTP ${resp.status} ao validar chave`);
        err.status = resp.status;
        throw err;
    }

    const todosModelos = Array.isArray(dados?.models) ? dados.models : [];

    // Filtra apenas modelos de texto que aceitam generateContent (excluindo TTS, embeddings, imagem e live)
    const modelosTexto = todosModelos
        .filter((m) => {
            const metodos = m.supportedGenerationMethods || [];
            const nome = (m.name || '').toLowerCase();
            return (
                metodos.includes('generateContent') &&
                !nome.includes('tts') &&
                !nome.includes('image') &&
                !nome.includes('embedding') &&
                !nome.includes('aqa') &&
                !nome.includes('robotics')
            );
        })
        .map((m) => m.name.replace(/^models\//, ''));

    // Ordena dando prioridade aos modelos na lista MODELOS_PRIORITARIOS
    const ordenados = [...modelosTexto].sort((a, b) => {
        const idxA = MODELOS_PRIORITARIOS.indexOf(a);
        const idxB = MODELOS_PRIORITARIOS.indexOf(b);
        const pesoA = idxA === -1 ? 999 : idxA;
        const pesoB = idxB === -1 ? 999 : idxB;
        return pesoA - pesoB;
    });

    const listaFinal = ordenados.length > 0 ? ordenados : ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];
    appState.cachedModels = listaFinal;
    appState.cachedModelsKey = apiKey;

    return listaFinal;
}

/**
 * Executa uma chamada HTTP POST genérica ao método :generateContent de um modelo Gemini.
 *
 * @param {string} apiKey
 * @param {string} modelId
 * @param {Object} payload
 * @returns {Promise<Object>} Resposta completa da API Gemini.
 */
async function chamarGeminiRaw(apiKey, modelId, payload) {
    const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`;

    const resposta = await fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
    });

    const json = await resposta.json().catch(() => null);

    if (!resposta.ok) {
        const erro = new Error(json?.error?.message || `Erro HTTP ${resposta.status}`);
        erro.status = resposta.status;
        throw erro;
    }

    return json;
}

// ============================================================================
// ORQUESTRADOR DA BUSCA (CAMADA 1: GROUNDING NATIVO -> CAMADA 2: WEB HÍBRIDO)
// ============================================================================

/**
 * Manipula o envio do formulário e orquestra a execução com fallback automático.
 * @param {SubmitEvent} evento
 */
async function manipularEnvioBusca(evento) {
    evento.preventDefault();
    if (appState.isSearching) return;

    const cidade = dom.locationInput.value.trim();
    const produto = dom.productInput.value.trim();
    const categoria = appState.selectedCategory;
    const apiKey = obterApiKey();

    if (!cidade || !produto) {
        exibirToast('Informe a cidade/estado e o produto desejado.');
        return;
    }

    if (!apiKey) {
        exibirToast('Configure sua chave da API Gemini primeiro.');
        abrirModalApiKey();
        return;
    }

    localStorage.setItem(STORAGE_KEYS.LAST_LOCATION, cidade);

    try {
        alternarEstadoTela('loading', cidade, produto);

        // 1. Descobre quais modelos estão ativos para esta chave
        const modelosDisponiveis = await descobrirModelosDisponiveis(apiKey);

        // 2. Tenta primeiramente o Pipeline em 2 Estágios com Google Search Grounding nativo
        let resultadoFinal = await tentarPipelineGroundingNativo(apiKey, modelosDisponiveis, cidade, produto, categoria);

        // 3. Se o Grounding nativo não estiver disponível (ex: Free Tier sem billing) ou não trouxer texto útil,
        // aciona automaticamente o Motor Híbrido (Varredura Web via r.jina.ai + Estruturação Gemini Free Tier)
        if (!resultadoFinal) {
            atualizarMensagemLoading('Plano gratuito detectado — ativando varredura web em tempo real...');
            resultadoFinal = await executarMotorHibridoWeb(apiKey, modelosDisponiveis, cidade, produto, categoria);
        }

        renderizarResultados(resultadoFinal, cidade, produto);
    } catch (erro) {
        tratarErroBusca(erro);
    } finally {
        pararAnimacaoTextoLoading();
        appState.isSearching = false;
        dom.searchBtn.disabled = false;
    }
}

/**
 * Tenta executar o Grounding nativo (Google Search) em 2 estágios:
 * Estágio 1: Pesquisa livre com google_search (sem exigir JSON, evitando truncamentos).
 * Estágio 2: Extração estruturada para JSON usando responseSchema nativo.
 *
 * @returns {Promise<{dados: Object, metadadosGrounding: Object|null, motorUsado: string}|null>}
 */
async function tentarPipelineGroundingNativo(apiKey, modelosDisponiveis, cidade, produto, categoria) {
    const dataAtual = new Date().toLocaleDateString('pt-BR');
    const contextoCategoria = categoria === 'Todos'
        ? 'supermercados, farmácias, eletrônicos, casa e construção e varejo online com entrega no local'
        : `segmento de ${categoria}`;

    const promptPesquisaLivre = `
Data de hoje: ${dataAtual}.
Você é um pesquisador de preços do varejo brasileiro.
Use o Google Search para pesquisar preços REAIS e ATUAIS do produto "${produto}" (${contextoCategoria}) para alguém localizado em "${cidade}".

Instruções importantes de pesquisa:
1. Procure ofertas em redes locais/regionais que atuam em "${cidade}" (supermercados, atacarejos, farmácias, lojas de materiais ou eletrodomésticos da região).
2. Procure TAMBÉM ofertas em grandes varejistas nacionais que atendem e entregam em "${cidade}" (ex: Mercado Livre, Amazon Brasil, Magalu, Casas Bahia, Drogasil, Raia, Pacheco, Carrefour, Assaí, Atacadão, Leroy Merlin) para garantir opções reais de comparação caso os encartes físicos locais não estejam em texto na web.
3. Liste todas as ofertas reais encontradas com: Nome completo do produto, Marca, Peso/Volume/Especificação, Preço em Reais (R$), Nome da Loja, Bairro/Cidade ou indicação de entrega online, Validade (se houver) e Link.
`.trim();

    // Candidatos que suportam google_search (incluindo 2.5-flash-lite para Free Tier legado)
    const candidatosGrounding = modelosDisponiveis.slice(0, 5);

    let textoPesquisado = '';
    let metadadosGrounding = null;
    let modeloGroundingUsado = '';

    for (const modelo of candidatosGrounding) {
        try {
            const resp = await chamarGeminiRaw(apiKey, modelo, {
                contents: [{ role: 'user', parts: [{ text: promptPesquisaLivre }] }],
                tools: [{ google_search: {} }],
                generationConfig: {
                    temperature: 0.2,
                    maxOutputTokens: 8192,
                },
            });

            const candidato = resp?.candidates?.[0];
            const texto = (candidato?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
            const meta = candidato?.groundingMetadata || null;

            // Confirma que houve pesquisa real ou retorno substancial
            const temSearchQueries = Array.isArray(meta?.webSearchQueries) && meta.webSearchQueries.length > 0;
            const temChunks = Array.isArray(meta?.groundingChunks) && meta.groundingChunks.length > 0;

            if (texto.length > 60 && (temSearchQueries || temChunks)) {
                textoPesquisado = texto;
                metadadosGrounding = meta;
                modeloGroundingUsado = modelo;
                break;
            }
        } catch (erro) {
            // Se for chave inválida (400 api key / 403), interrompe imediatamente para avisar o usuário
            if (erro.status === 400 && erro.message.toLowerCase().includes('api key')) {
                throw erro;
            }
            // Se for 429 (Free tier sem billing para Search Grounding) ou 404, continua tentando o próximo candidato
            console.warn(`[CaçaPreço AI] Grounding indisponível em ${modelo}:`, erro.message);
        }
    }

    if (!textoPesquisado) {
        return null; // Acionará o Motor Híbrido Web na sequência
    }

    // Estágio 2: Converte o texto pesquisado e os links reais em JSON garantido por responseSchema
    const linksReaisTexto = (metadadosGrounding?.groundingChunks || [])
        .filter((c) => c?.web?.uri)
        .map((c) => `- ${c.web.title || 'Fonte'}: ${c.web.uri}`)
        .join('\n');

    const promptExtracao = `
Converta o relatório de pesquisa de preços abaixo para o schema JSON solicitado.
Cidade alvo: ${cidade}
Produto buscado: ${produto}

REGRAS:
- Extraia TODAS as ofertas reais que contenham preço numérico identificável em Reais (R$).
- Em "preco", informe apenas número decimal (ex: 19.90).
- Se uma oferta mencionar loja física na cidade, coloque o bairro/endereço em "endereco_bairro". Se for e-commerce nacional, informe "Online / Entrega para ${cidade}".
- Em "validade", informe a data encontrada ou "Enquanto durarem os estoques / Não informado".
- Em "link", utilize um dos links reais listados abaixo ou encontrados no texto (ou "" se não houver).
