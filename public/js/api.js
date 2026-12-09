// Chamadas à API do CHECKCAR.
// O login vai no cookie httpOnly, que o navegador envia sozinho.
async function api(url, opcoes = {}) {
    const config = {
        method: opcoes.method || 'GET',
        credentials: 'same-origin',
        headers: { ...(opcoes.headers || {}) }
    };

    if (opcoes.body instanceof FormData) {
        // O navegador define o Content-Type do envio de arquivos
        config.body = opcoes.body;
    } else if (opcoes.body !== undefined) {
        config.headers['Content-Type'] = 'application/json';
        config.body = JSON.stringify(opcoes.body);
    }

    let resposta;

    try {
        resposta = await fetch(url, config);
    } catch (erro) {
        throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão.');
    }

    // Sessão expirada fora da tela de login: volta para o login
    if (resposta.status === 401 && !window.location.pathname.endsWith('/login.html')) {
        window.location.href = '/login.html';
        const sessaoExpirada = new Error('Sessão expirada. Entre novamente.');
        sessaoExpirada.status = 401;
        throw sessaoExpirada;
    }

    let dados = null;

    try {
        dados = await resposta.json();
    } catch (erro) {
        // Resposta sem JSON (por exemplo, um PDF)
    }

    if (!resposta.ok) {
        const falha = new Error(
            (dados && dados.mensagem) || 'Erro inesperado. Tente novamente.'
        );
        falha.status = resposta.status;
        throw falha;
    }

    return dados;
}