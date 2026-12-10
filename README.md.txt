# 🏷️ CaçaPreço AI

**CaçaPreço AI** é um buscador e comparador inteligente de promoções locais construído com arquitetura **Zero-Backend** (HTML5, Tailwind CSS e JavaScript Vanilla ES6+), utilizando a API do **Google Gemini (`gemini-2.5-flash`)** com **Google Search Grounding** em tempo real.

## ✨ Funcionalidades

- **Filtro por Cidade e Estado:** Varredura regionalizada de preços (ex: `Barra Mansa, RJ`).
- **Busca Multi-segmento:** Funciona para supermercado, farmácia, eletrônicos, casa & construção e muito mais.
- **Ordenação Automática:** Exibe resultados do **menor para o maior preço**, destacando o campeão com selo **MELHOR PREÇO**.
- **Fontes Verificadas:** Mostra as buscas e referências reais consultadas pelo Google Search.
- **Segurança Client-Side:** A chave da API do Google Gemini é inserida pelo próprio usuário e armazenada apenas no `localStorage` do navegador, sem exposição no código-fonte.
- **Modo Claro/Escuro e Responsivo:** Interface adaptada para celulares, tablets e desktops.

## 🚀 Como usar localmente

Basta abrir o arquivo `index.html` no seu navegador ou rodar um servidor estático simples (como a extensão *Live Server* no VS Code).