/**
 * ============================================================================
 * CaçaPreço AI - Motor Principal da Aplicação (ES6+ Vanilla JS)
 * ============================================================================
 * Responsável por:
 * - Gerenciar estado da interface (tema, categoria ativa, loading, erros);
 * - Persistir de forma segura a API Key e última localização em localStorage;
 * - Consultar a API do Google Gemini (gemini-2.5-flash) com Google Search Grounding;
 * - Extrair, validar e ordenar ofertas do menor para o maior preço;
 * - Renderizar cards detalhados e fontes verificadas prevenindo vulnerabilidades XSS.
 */

'use strict';

// ============================================================================
// CONSTANTES DE CONFIGURAÇÃO E CHAVES DE ARMAZENAMENTO
// ============================================================================
const STORAGE_KEYS = {
    API_KEY: 'cacapreco_gemini_api_key',
    LAST_LOCATION: 'cacapreco_last_location',
    THEME: 'cacapreco_theme',
};

const GEMINI_CONFIG = {
    MODEL: 'gemini-2.5-flash',
    ENDPOINT: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
};

// ============================================================================
// ESTADO GLOBAL DA APLICAÇÃO
// ============================================================================
const appState = {
    selectedCategory: 'Todos',
    isSearching: false,
    loadingIntervalId: null,
};

// ============================================================================
// REFERÊNCIAS AOS ELEMENTOS DO DOM
// ============================================================================
const dom = {
    // Cabeçalho e Tema
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    iconSun: document.getElementById('iconSun'),
    iconMoon: document.getElementById('iconMoon'),
    openApiModalBtn: document.getElementById('openApiModalBtn'),
    apiStatusDot: document.getElementById('apiStatusDot'),
    apiStatusText: document.getElementById('apiStatusText'),

    // Formulário de Busca
    searchForm: document.getElementById('searchForm'),
    locationInput: document.getElementById('locationInput'),
    productInput: document.getElementById('productInput'),
    searchBtn: document.getElementById('searchBtn'),
    categoryButtons: document.querySelectorAll('.category-btn'),
    suggestionChips: document.querySelectorAll('.suggestion-chip'),

    // Containers de Estado
    initialState: document.getElementById('initialState'),
    loadingState: document.getElementById('loadingState'),
    loadingStatusText: document.getElementById('loadingStatusText'),
    errorState: document.getElementById('errorState'),
    errorTitle: document.getElementById('errorTitle'),
    errorMessage: document.getElementById('errorMessage'),
    errorActionBtn: document.getElementById('errorActionBtn'),
    resultsContainer: document.getElementById('resultsContainer'),

    // Resultados e Estatísticas
    resultsHeading: document.getElementById('resultsHeading'),
    resultsSummaryText: document.getElementById('resultsSummaryText'),
    bestPriceStat: document.getElementById('bestPriceStat'),
    averagePriceStat: document.getElementById('averagePriceStat'),
    offersCountStat: document.getElementById('offersCountStat'),
    offersGrid: document.getElementById('offersGrid'),
    sourcesSection: document.getElementById('sourcesSection'),
    searchQueriesList: document.getElementById('searchQueriesList'),
    groundingLinksList: document.getElementById('groundingLinksList'),

    // Modal da API Key
    apiKeyModal: document.getElementById('apiKeyModal'),
    modalBackdrop: document.getElementById('modalBackdrop'),
    closeApiModalBtn: document.getElementById('closeApiModalBtn'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    toggleApiKeyVisibility: document.getElementById('toggleApiKeyVisibility'),
    saveApiKeyBtn: document.getElementById('saveApiKeyBtn'),
    clearApiKeyBtn: document.getElementById('clearApiKeyBtn'),
    modalFeedback: document.getElementById('modalFeedback'),

    // Toast
    toastNotification: document.getElementById('toastNotification'),
    toastMessage: document.getElementById('toastMessage'),
};

// ============================================================================
// INICIALIZAÇÃO DA APLICAÇÃO
// ============================================================================

/**
 * Inicializa todos os módulos da aplicação assim que o DOM estiver pronto.
 * Carrega preferências salvas (tema, localização, status da API) e vincula eventos.
 */
function inicializarAplicacao() {
    carregarTemaSalvo();
    carregarLocalizacaoSalva();
    atualizarStatusApiKey();
    registrarEventos();
}

/**
 * Registra todos os ouvintes de eventos (cliques, envio de formulário e teclado).
 */
function registrarEventos() {
    // Alternar Tema Claro/Escuro
    dom.themeToggleBtn.addEventListener('click', alternarTema);

    // Controle do Modal da API Key
    dom.openApiModalBtn.addEventListener('click', abrirModalApiKey);
    dom.closeApiModalBtn.addEventListener('click', fecharModalApiKey);
    dom.modalBackdrop.addEventListener('click', fecharModalApiKey);
    dom.saveApiKeyBtn.addEventListener('click', salvarApiKey);
    dom.clearApiKeyBtn.addEventListener('click', removerApiKey);
    dom.toggleApiKeyVisibility.addEventListener('click', alternarVisibilidadeApiKey);

    // Fechar modal com tecla ESC
    document.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape' && !dom.apiKeyModal.classList.contains('hidden')) {
            fecharModalApiKey();
        }
    });

    // Seleção de Categorias
    dom.categoryButtons.forEach((botao) => {
        botao.addEventListener('click', () => {
            dom.categoryButtons.forEach((b) => b.classList.remove('active'));
            botao.classList.add('active');
            appState.selectedCategory = botao.dataset.category || 'Todos';
        });
    });

    // Preenchimento rápido via chips de sugestão
    dom.suggestionChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            dom.productInput.value = chip.textContent.trim();
            dom.productInput.focus();
        });
    });

    // Submissão do formulário de busca
    dom.searchForm.addEventListener('submit', manipularEnvioBusca);
}

// ============================================================================
// GERENCIAMENTO DE TEMA (CLARO / ESCURO)
// ============================================================================

/**
 * Lê o tema salvo no localStorage (ou preferência do sistema operacional) e aplica ao <html>.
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
 * Alterna entre modo claro e modo escuro e salva a escolha no localStorage.
 */
function alternarTema() {
    const modoEscuroAtivo = document.documentElement.classList.toggle('dark');
    localStorage.setItem(STORAGE_KEYS.THEME, modoEscuroAtivo ? 'dark' : 'light');

    if (modoEscuroAtivo) {
        dom.iconSun.classList.remove('hidden');
        dom.iconMoon.classList.add('hidden');
    } else {
        dom.iconSun.classList.add('hidden');
        dom.iconMoon.classList.remove('hidden');
    }
}

// ============================================================================
// GERENCIAMENTO DA API KEY E LOCALIZAÇÃO (LOCALSTORAGE)
// ============================================================================

/**
 * Restaura a última cidade pesquisada pelo usuário para agilizar novas consultas.
 */
function carregarLocalizacaoSalva() {
    const ultimaCidade = localStorage.getItem(STORAGE_KEYS.LAST_LOCATION);
    if (ultimaCidade) {
        dom.locationInput.value = ultimaCidade;
    }
}

/**
 * Retorna a chave da API Gemini armazenada no localStorage (ou string vazia).
 * @returns {string}
 */
function obterApiKey() {
    return (localStorage.getItem(STORAGE_KEYS.API_KEY) || '').trim();
}

/**
 * Atualiza o indicador visual no cabeçalho informando se a chave API está configurada.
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
 * Abre o modal de configuração da chave API e preenche o campo caso já exista valor salvo.
 */
function abrirModalApiKey() {
    dom.apiKeyInput.value = obterApiKey();
    dom.apiKeyInput.type = 'password';
    dom.modalFeedback.classList.add('hidden');
    dom.apiKeyModal.classList.remove('hidden');
    setTimeout(() => dom.apiKeyInput.focus(), 50);
}

/**
 * Fecha o modal de configuração da chave API.
 */
function fecharModalApiKey() {
    dom.apiKeyModal.classList.add('hidden');
}

/**
 * Alterna o tipo do campo de API Key entre "password" (oculto) e "text" (visível).
 */
function alternarVisibilidadeApiKey() {
    dom.apiKeyInput.type = dom.apiKeyInput.type === 'password' ? 'text' : 'password';
}

/**
 * Valida e salva a chave da API do Google Gemini no localStorage.
 */
function salvarApiKey() {
    const novaChave = dom.apiKeyInput.value.trim();

    if (!novaChave || novaChave.length < 20) {
        exibirFeedbackModal('Insira uma chave de API válida do Google AI Studio.', true);
        return;
    }

    localStorage.setItem(STORAGE_KEYS.API_KEY, novaChave);
    atualizarStatusApiKey();
    fecharModalApiKey();
    exibirToast('Chave da API salva com sucesso!');
}

/**
 * Remove a chave da API do localStorage e atualiza os indicadores visuais.
 */
function removerApiKey() {
    localStorage.removeItem(STORAGE_KEYS.API_KEY);
    dom.apiKeyInput.value = '';
    atualizarStatusApiKey();
    exibirFeedbackModal('Chave removida deste navegador.', false);
    exibirToast('Chave da API removida.');
}

/**
 * Exibe mensagem de validação dentro do modal da API Key.
 * @param {string} mensagem - Texto a exibir.
 * @param {boolean} ehErro - Define cor vermelha (erro) ou esmeralda (sucesso).
 */
function exibirFeedbackModal(mensagem, ehErro) {
    dom.modalFeedback.textContent = mensagem;
    dom.modalFeedback.className = `text-xs font-semibold ${
        ehErro ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
    }`;
    dom.modalFeedback.classList.remove('hidden');
}

// ============================================================================
// FLUXO DE BUSCA E COMUNICAÇÃO COM GEMINI API + GOOGLE SEARCH GROUNDING
// ============================================================================

/**
 * Manipula o envio do formulário, valida entradas, verifica API Key e dispara a varredura.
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
        exibirToast('Preencha a cidade e o produto que deseja pesquisar.');
        return;
    }

    if (!apiKey) {
        exibirToast('Configure sua chave da API Gemini antes de buscar.');
        abrirModalApiKey();
        return;
    }

    // Salva a cidade para futuras visitas
    localStorage.setItem(STORAGE_KEYS.LAST_LOCATION, cidade);

    try {
        alternarEstadoTela('loading', cidade, produto);
        const respostaProcessada = await consultarOfertasGemini(apiKey, cidade, produto, categoria);
        renderizarResultados(respostaProcessada, cidade, produto);
    } catch (erro) {
        tratarErroBusca(erro);
    } finally {
        pararAnimacaoTextoLoading();
        appState.isSearching = false;
        dom.searchBtn.disabled = false;
    }
}

/**
 * Constrói o prompt estruturado e realiza a chamada HTTP POST para o Gemini 2.5 Flash
 * ativando a ferramenta nativa google_search (Grounding) para pesquisa na web em tempo real.
 *
 * @param {string} apiKey - Chave da API Google Gemini.
 * @param {string} cidade - Cidade e Estado informados pelo usuário.
 * @param {string} produto - Produto desejado.
 * @param {string} categoria - Categoria selecionada para refinar o contexto.
 * @returns {Promise<{dados: Object, metadadosGrounding: Object|null}>}
 */
async function consultarOfertasGemini(apiKey, cidade, produto, categoria) {
    const dataAtual = new Date().toLocaleDateString('pt-BR');
    const contextoCategoria = categoria === 'Todos'
        ? 'qualquer segmento varejista pertinente (supermercados, atacarejos, farmácias, lojas de eletrônicos, materiais de construção ou e-commerces com entrega local)'
        : `prioritariamente o segmento de "${categoria}"`;

    // Instrução de sistema para blindar o formato de saída JSON e impedir alucinações
    const instrucaoSistema = [
        'Você é o motor de inteligência de preços do sistema CaçaPreço AI, especialista em varejo brasileiro.',
        'Sua missão é usar OBRIGATORIAMENTE a ferramenta Google Search para encontrar ofertas REAIS, ATUAIS e ATIVAS para o produto e a cidade solicitados.',
        'Pesquise encartes online de supermercados locais/regionais, redes de farmácias, lojas de departamento, marketplaces e varejistas que operam ou entregam na cidade informada.',
        'REGRAS CRÍTICAS:',
        '1. NUNCA invente preços, endereços, nomes de lojas ou links. Inclua apenas ofertas reais encontradas nos resultados da busca.',
        '2. Se encontrar ofertas em encartes/sites com entrega na região ou redes estaduais que atendem a cidade, pode incluí-las deixando claro em "endereco_bairro" (ex: "Loja online / Entrega na região" ou o nome do bairro/unidade física).',
        '3. Retorne ESTRITAMENTE um objeto JSON válido, sem textos introdutórios, sem explicações fora do JSON e sem blocos de texto extras.',
        '4. O campo "preco" deve ser obrigatoriamente um número decimal (float), usando ponto como separador (ex: 19.90).',
    ].join('\n');

    const promptUsuario = `
Data de hoje: ${dataAtual}.
Localização alvo: ${cidade}.
Produto buscado: ${produto}.
Filtro de categoria: ${contextoCategoria}.

Execute buscas no Google para localizar promoções e preços atualizados deste produto em lojas, supermercados, encartes digitais ou varejistas que atuam em "${cidade}".

Retorne EXCLUSIVAMENTE um JSON válido seguindo exatamente esta estrutura:
{
  "cidade_pesquisada": "${cidade}",
  "produto_pesquisado": "${produto}",
  "observacao_geral": "Breve resumo sobre os preços encontrados na região ou motivo caso nenhuma oferta tenha sido localizada.",
  "ofertas": [
    {
      "nome_produto": "Nome completo e exato do produto encontrado",
      "marca": "Marca do produto (ou 'Não informada')",
      "especificacao": "Peso, volume, voltagem ou tamanho (ex: 90g, 5kg, 50 polegadas, 110V)",
      "preco": 0.00,
      "loja": "Nome do Supermercado, Farmácia ou Loja",
      "endereco_bairro": "Bairro, rua ou unidade na cidade (ou 'Entrega na região / Online')",
      "validade": "Válido até DD/MM/AAAA ou Enquanto durarem os estoques / Não informado",
      "link": "URL exata encontrada na busca ou string vazia"
    }
  ]
}
`.trim();

    // Nota técnica: Não incluímos responseMimeType: "application/json" junto com tools: [{ google_search: {} }]
    // pois a API REST do Gemini retorna erro 400 INVALID_ARGUMENT nessa combinação.
    const corpoRequisicao = {
        systemInstruction: {
            parts: [{ text: instrucaoSistema }],
        },
        contents: [
            {
                role: 'user',
                parts: [{ text: promptUsuario }],
            },
        ],
        tools: [
            {
                google_search: {},
            },
        ],
        generationConfig: {
            temperature: 0.2,
        },
    };

    const resposta = await fetch(GEMINI_CONFIG.ENDPOINT, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(corpoRequisicao),
    });

    const jsonBruto = await resposta.json().catch(() => null);

    if (!resposta.ok) {
        const mensagemApi = jsonBruto?.error?.message || `Erro HTTP ${resposta.status}`;
        const erroCustomizado = new Error(mensagemApi);
        erroCustomizado.status = resposta.status;
        throw erroCustomizado;
    }

    const candidato = jsonBruto?.candidates?.[0];
    const partesTexto = candidato?.content?.parts || [];
    const textoCompleto = partesTexto.map((p) => p.text || '').join('\n').trim();

    if (!textoCompleto) {
        throw new Error('A IA não retornou dados para esta consulta. Tente especificar melhor o nome do produto.');
    }

    const dadosEstruturados = extrairEAnalisarJson(textoCompleto);
    const metadadosGrounding = candidato?.groundingMetadata || null;

    return {
        dados: dadosEstruturados,
        metadadosGrounding,
    };
}

/**
 * Extrai e faz o parse seguro de JSON a partir do texto retornado pelo modelo,
 * lidando com possíveis cercas de código Markdown (```json ... ```) ou texto residual.
 *
 * @param {string} textoBruto - Resposta textual do Gemini.
 * @returns {Object} Objeto JSON validado.
 */
function extrairEAnalisarJson(textoBruto) {
    // 1. Remove cercas markdown comuns
    let textoLimpo = textoBruto
        .replace(/```json\s*/gi, '')
        .replace(/```\s*/g, '')
        .trim();

    // 2. Tenta parse direto primeiro
    try {
        return JSON.parse(textoLimpo);
    } catch (_) {
        // 3. Fallback: localiza o primeiro bloco '{ ... }' válido dentro do texto
        const inicioObjeto = textoLimpo.indexOf('{');
        const fimObjeto = textoLimpo.lastIndexOf('}');

        if (inicioObjeto !== -1 && fimObjeto > inicioObjeto) {
            const trechoJson = textoLimpo.slice(inicioObjeto, fimObjeto + 1);
            try {
                return JSON.parse(trechoJson);
            } catch (erroInterno) {
                throw new Error('Não foi possível interpretar os dados estruturados da resposta da IA.');
            }
        }

        throw new Error('A resposta da IA veio em formato inesperado. Tente buscar novamente.');
    }
}

// ============================================================================
// PROCESSAMENTO, ORDENAÇÃO E RENDERIZAÇÃO DOS RESULTADOS
// ============================================================================

/**
 * Normaliza valores de preço para número decimal válido, tratando strings como "R$ 19,90".
 * @param {number|string} valorBruto
 * @returns {number|null}
 */
function normalizarPreco(valorBruto) {
    if (typeof valorBruto === 'number' && Number.isFinite(valorBruto) && valorBruto > 0) {
        return valorBruto;
    }

    if (typeof valorBruto === 'string') {
        const apenasNumeros = valorBruto
            .replace(/R\$\s*/gi, '')
            .replace(/\.(?=\d{3}(?:,|$))/g, '') // Remove separador de milhar
            .replace(',', '.')
            .replace(/[^\d.]/g, '');

        const convertido = parseFloat(apenasNumeros);
        if (Number.isFinite(convertido) && convertido > 0) {
            return convertido;
        }
    }

    return null;
}

/**
 * Formata um valor numérico no padrão monetário brasileiro (R$ 0,00).
 * @param {number} valor
 * @returns {string}
 */
function formatarMoedaBRL(valor) {
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    }).format(valor);
}

/**
 * Processa as ofertas retornadas, ordena do menor para o maior preço e renderiza na tela.
 *
 * @param {{dados: Object, metadadosGrounding: Object|null}} resultado
 * @param {string} cidadePesquisada
 * @param {string} produtoPesquisado
 */
function renderizarResultados(resultado, cidadePesquisada, produtoPesquisado) {
    const { dados, metadadosGrounding } = resultado;
    const listaBruta = Array.isArray(dados?.ofertas) ? dados.ofertas : [];

    // Normaliza preços e filtra ofertas sem preço numérico válido
    const ofertasValidas = listaBruta
        .map((item) => ({
            nome_produto: String(item.nome_produto || produtoPesquisado).trim(),
            marca: String(item.marca || 'Não informada').trim(),
            especificacao: String(item.especificacao || 'Padrão').trim(),
            preco: normalizarPreco(item.preco),
            loja: String(item.loja || 'Loja Local').trim(),
            endereco_bairro: String(item.endereco_bairro || 'Consulte disponibilidade na região').trim(),
            validade: String(item.validade || 'Enquanto durarem os estoques / Não informado').trim(),
            link: sanitizarUrl(item.link),
        }))
        .filter((item) => item.preco !== null);

    // Se nenhuma oferta válida foi encontrada, exibe mensagem amigável
    if (ofertasValidas.length === 0) {
        const observacao = dados?.observacao_geral
            ? String(dados.observacao_geral)
            : `Não encontramos ofertas com preço confirmado para "${produtoPesquisado}" em "${cidadePesquisada}". Tente buscar por um termo mais genérico ou selecionar a categoria "Todos".`;

        exibirErroNaTela(
            'Nenhuma oferta encontrada na região',
            observacao,
            'Buscar outro produto',
            () => dom.productInput.focus()
        );
        return;
    }

    // Ordenação obrigatória: menor preço para o maior preço
    ofertasValidas.sort((a, b) => a.preco - b.preco);

    // Cálculo das métricas de resumo
    const menorPreco = ofertasValidas[0].preco;
    const somaPrecos = ofertasValidas.reduce((acc, item) => acc + item.preco, 0);
    const precoMedio = somaPrecos / ofertasValidas.length;

    dom.resultsHeading.textContent = `"${produtoPesquisado}" em ${cidadePesquisada}`;
    dom.resultsSummaryText.textContent = dados?.observacao_geral
        ? String(dados.observacao_geral)
        : `Comparamos ${ofertasValidas.length} oferta(s) encontradas em tempo real para você economizar.`;

    dom.bestPriceStat.textContent = formatarMoedaBRL(menorPreco);
    dom.averagePriceStat.textContent = formatarMoedaBRL(precoMedio);
    dom.offersCountStat.textContent = String(ofertasValidas.length);

    // Limpa grade anterior e renderiza os novos cards
    dom.offersGrid.innerHTML = '';

    ofertasValidas.forEach((oferta, indice) => {
        const ehMelhorPreco = oferta.preco === menorPreco;
        const cardElemento = criarCardOferta(oferta, ehMelhorPreco, cidadePesquisada, indice);
        dom.offersGrid.appendChild(cardElemento);
    });

    // Renderiza fontes verificadas do Google Search Grounding
    renderizarFontesGrounding(metadadosGrounding);

    alternarEstadoTela('results');
}

/**
 * Constrói o elemento HTML de um card de oferta com proteção contra XSS (via escaparHtml).
 *
 * @param {Object} oferta - Dados normalizados da oferta.
 * @param {boolean} ehMelhorPreco - Define se recebe o selo de destaque "MELHOR PREÇO".
 * @param {string} cidadePesquisada - Cidade usada para gerar botão de busca rápida complementar.
 * @param {number} indice - Índice para escalonar suavemente a animação de entrada.
 * @returns {HTMLElement}
 */
function criarCardOferta(oferta, ehMelhorPreco, cidadePesquisada, indice) {
    const card = document.createElement('article');
    card.style.animationDelay = `${Math.min(indice * 60, 420)}ms`;

    const classesBorda = ehMelhorPreco
        ? 'border-2 border-emerald-500 best-price-card ring-4 ring-emerald-500/10'
        : 'border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700';

    card.className = `offer-card-enter bg-white dark:bg-slate-900 rounded-2xl p-5 flex flex-col justify-between transition-all shadow-sm hover:shadow-md ${classesBorda}`;

    // URL de busca rápida no Google caso não exista link direto ou para verificação extra
    const queryBuscaRapida = `${oferta.nome_produto} ${oferta.loja} ${cidadePesquisada}`;
    const urlBuscaGoogle = `https://www.google.com/search?q=${encodeURIComponent(queryBuscaRapida)}`;

    // Monta o HTML dos botões de ação de acordo com a disponibilidade de link direto
    const htmlBotaoAcao = oferta.link
        ? `
            <div class="grid grid-cols-2 gap-2 pt-2">
                <a href="${escaparHtml(oferta.link)}" target="_blank" rel="noopener noreferrer"
                   class="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors text-center">
                    <span>Ver Oferta</span>
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                </a>
                <a href="${escaparHtml(urlBuscaGoogle)}" target="_blank" rel="noopener noreferrer"
                   class="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors text-center">
                    <span>Pesquisar Loja</span>
                </a>
            </div>
        `
        : `
            <div class="pt-2">
                <a href="${escaparHtml(urlBuscaGoogle)}" target="_blank" rel="noopener noreferrer"
                   class="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-900 dark:bg-blue-800 hover:bg-blue-800 dark:hover:bg-blue-700 text-white text-xs font-bold transition-colors">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <span>Pesquisar Oferta / Loja no Google</span>
                </a>
            </div>
        `;

    const seloMelhorPreco = ehMelhorPreco
        ? `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wide bg-emerald-500 text-white shadow-sm">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
                MELHOR PREÇO
            </span>
        `
        : `
            <span class="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                #${indice + 1} no ranking
            </span>
        `;

    card.innerHTML = `
        <div>
            <!-- Topo: Selo e Preço -->
            <div class="flex items-center justify-between gap-2 mb-3">
                ${seloMelhorPreco}
                <span class="text-xs font-semibold text-slate-400 dark:text-slate-500">
                    ${escaparHtml(oferta.marca)}
                </span>
            </div>

            <!-- Nome do Produto e Especificação -->
            <h3 class="text-base font-bold text-slate-900 dark:text-white leading-snug mb-1.5">
                ${escaparHtml(oferta.nome_produto)}
            </h3>
            <p class="inline-block text-xs font-medium px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 mb-4">
                ${escaparHtml(oferta.especificacao)}
            </p>

            <!-- Preço Formatado em Real -->
            <div class="mb-4">
                <span class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Preço encontrado</span>
                <span class="text-3xl font-extrabold tracking-tight ${ehMelhorPreco ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}">
                    ${escaparHtml(formatarMoedaBRL(oferta.preco))}
                </span>
            </div>
        </div>

        <div class="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <!-- Loja e Endereço/Bairro -->
            <div class="flex items-start gap-2.5 text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
                <div>
                    <p class="font-bold text-slate-800 dark:text-slate-200">${escaparHtml(oferta.loja)}</p>
                    <p class="text-slate-500 dark:text-slate-400">${escaparHtml(oferta.endereco_bairro)}</p>
                </div>
            </div>

            <!-- Validade da Promoção -->
            <div class="flex items-start gap-2.5 text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-amber-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p class="text-slate-600 dark:text-slate-300">
                    <strong class="font-semibold">Validade:</strong> ${escaparHtml(oferta.validade)}
                </p>
            </div>

            <!-- Botão(ões) de Ação -->
            ${htmlBotaoAcao}
        </div>
    `;

    return card;
}

/**
 * Renderiza as consultas e os links reais retornados nos metadados de Grounding do Google Search.
 * @param {Object|null} metadados
 */
function renderizarFontesGrounding(metadados) {
    dom.searchQueriesList.innerHTML = '';
    dom.groundingLinksList.innerHTML = '';

    if (!metadados) {
        dom.sourcesSection.classList.add('hidden');
        return;
    }

    const queries = Array.isArray(metadados.webSearchQueries) ? metadados.webSearchQueries : [];
    const chunks = Array.isArray(metadados.groundingChunks) ? metadados.groundingChunks : [];

    const linksValidos = chunks
        .filter((c) => c?.web?.uri)
        .map((c) => ({
            titulo: c.web.title || 'Fonte Web',
            uri: sanitizarUrl(c.web.uri),
        }))
        .filter((l) => Boolean(l.uri));

    if (queries.length === 0 && linksValidos.length === 0) {
        dom.sourcesSection.classList.add('hidden');
        return;
    }

    queries.forEach((query) => {
        const badge = document.createElement('span');
        badge.className = 'text-[11px] px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300';
        badge.textContent = `🔍 ${query}`;
        dom.searchQueriesList.appendChild(badge);
    });

    // Remove duplicatas de URI
    const urisUnicas = new Set();
    linksValidos.forEach((fonte) => {
        if (urisUnicas.has(fonte.uri)) return;
        urisUnicas.add(fonte.uri);

        const ancora = document.createElement('a');
        ancora.href = fonte.uri;
        ancora.target = '_blank';
        ancora.rel = 'noopener noreferrer';
        ancora.className = 'text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-emerald-400 font-medium transition-colors inline-flex items-center gap-1.5';
        ancora.textContent = fonte.titulo;
        dom.groundingLinksList.appendChild(ancora);
    });

    dom.sourcesSection.classList.remove('hidden');
}

// ============================================================================
// CONTROLE DE ESTADOS VISUAIS E TRATAMENTO DE ERROS
// ============================================================================

/**
 * Controla qual container principal está visível ('initial', 'loading', 'error', 'results').
 * @param {'initial'|'loading'|'error'|'results'} estado
 * @param {string} [cidade='']
 * @param {string} [produto='']
 */
function alternarEstadoTela(estado, cidade = '', produto = '') {
    dom.initialState.classList.add('hidden');
    dom.loadingState.classList.add('hidden');
    dom.errorState.classList.add('hidden');
    dom.resultsContainer.classList.add('hidden');

    if (estado === 'initial') {
        dom.initialState.classList.remove('hidden');
    } else if (estado === 'loading') {
        appState.isSearching = true;
        dom.searchBtn.disabled = true;
        dom.loadingState.classList.remove('hidden');
        iniciarAnimacaoTextoLoading(cidade, produto);
    } else if (estado === 'error') {
        dom.errorState.classList.remove('hidden');
    } else if (estado === 'results') {
        dom.resultsContainer.classList.remove('hidden');
    }
}

/**
 * Alterna mensagens informativas durante o carregamento para melhorar a percepção de progresso.
 * @param {string} cidade
 * @param {string} produto
 */
function iniciarAnimacaoTextoLoading(cidade, produto) {
    const mensagens = [
        `Consultando encartes e lojas em ${cidade}...`,
        `Buscando os melhores preços para "${produto}"...`,
        'Verificando validade das promoções e comparando valores...',
        'Ordenando resultados do menor para o maior preço...',
    ];

    let indice = 0;
    dom.loadingStatusText.textContent = mensagens[0];

    pararAnimacaoTextoLoading();
    appState.loadingIntervalId = setInterval(() => {
        indice = (indice + 1) % mensagens.length;
        dom.loadingStatusText.textContent = mensagens[indice];
    }, 2400);
}

/**
 * Interrompe o temporizador de mensagens de carregamento.
 */
function pararAnimacaoTextoLoading() {
    if (appState.loadingIntervalId) {
        clearInterval(appState.loadingIntervalId);
        appState.loadingIntervalId = null;
    }
}

/**
 * Interpreta erros HTTP ou de rede e exibe mensagens claras e acionáveis ao usuário.
 * @param {Error & {status?: number}} erro
 */
function tratarErroBusca(erro) {
    console.error('[CaçaPreço AI] Erro na busca:', erro);

    const status = erro.status;
    const msg = (erro.message || '').toLowerCase();

    if (status === 400 && (msg.includes('api key') || msg.includes('api_key_invalid'))) {
        exibirErroNaTela(
            'Chave da API Inválida',
            'A chave informada foi recusada pelo Google Gemini. Verifique se você copiou a chave completa corretamente no Google AI Studio.',
            'Corrigir Chave API',
            abrirModalApiKey
        );
        return;
    }

    if (status === 403) {
        exibirErroNaTela(
            'Acesso Negado (Erro 403)',
            'Sua chave da API não tem permissão para acessar o modelo gemini-2.5-flash ou está restrita a outro domínio.',
            'Verificar Chave API',
            abrirModalApiKey
        );
        return;
    }

    if (status === 429) {
        exibirErroNaTela(
            'Limite de Requisições Atingido',
            'A cota gratuita da sua API recebeu muitas solicitações em sequência. Aguarde cerca de 30 segundos e tente novamente.',
            'Tentar Novamente',
            () => dom.searchForm.requestSubmit()
        );
        return;
    }

    if (erro instanceof TypeError && msg.includes('fetch')) {
        exibirErroNaTela(
            'Falha de Conexão',
            'Não foi possível conectar aos servidores do Google. Verifique sua conexão com a internet e tente novamente.',
            'Tentar Novamente',
            () => dom.searchForm.requestSubmit()
        );
        return;
    }

    exibirErroNaTela(
        'Não foi possível concluir a busca',
        erro.message || 'Ocorreu um erro inesperado ao consultar as promoções. Tente novamente.',
        'Tentar Novamente',
        () => dom.searchForm.requestSubmit()
    );
}

/**
 * Exibe a tela de erro configurada com título, descrição e ação de botão.
 * @param {string} titulo
 * @param {string} mensagem
 * @param {string} textoBotao
 * @param {Function} callbackBotao
 */
function exibirErroNaTela(titulo, mensagem, textoBotao, callbackBotao) {
    dom.errorTitle.textContent = titulo;
    dom.errorMessage.textContent = mensagem;
    dom.errorActionBtn.textContent = textoBotao;
    dom.errorActionBtn.onclick = callbackBotao;
    alternarEstadoTela('error');
}

// ============================================================================
// FUNÇÕES UTILITÁRIAS DE SEGURANÇA E INTERFACE
// ============================================================================

/**
 * Escapa caracteres especiais HTML para impedir injeção de código (XSS) ao renderizar dados externos.
 * @param {string} texto
 * @returns {string}
 */
function escaparHtml(texto) {
    const mapa = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
    };
    return String(texto ?? '').replace(/[&<>"']/g, (caractere) => mapa[caractere]);
}

/**
 * Valida se uma URL utiliza exclusivamente os protocolos seguros http:// ou https://.
 * Impede vetores de ataque como "javascript:alert(1)".
 * @param {string} urlBruta
 * @returns {string} URL segura ou string vazia.
 */
function sanitizarUrl(urlBruta) {
    if (!urlBruta || typeof urlBruta !== 'string') return '';

    const limpa = urlBruta.trim();
    if (!limpa) return '';

    try {
        const objetoUrl = new URL(limpa);
        if (objetoUrl.protocol === 'http:' || objetoUrl.protocol === 'https:') {
            return objetoUrl.href;
        }
    } catch (_) {
        return '';
    }

    return '';
}

/**
 * Exibe uma notificação temporária (toast) no canto inferior direito da tela.
 * @param {string} mensagem
 */
function exibirToast(mensagem) {
    dom.toastMessage.textContent = mensagem;
    dom.toastNotification.classList.remove('hidden');

    clearTimeout(exibirToast.timer);
    exibirToast.timer = setTimeout(() => {
        dom.toastNotification.classList.add('hidden');
    }, 3200);
}

// Dispara a inicialização após o carregamento do DOM
document.addEventListener('DOMContentLoaded', inicializarAplicacao);