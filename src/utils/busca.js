// Escapa % e _ para a busca por texto não tratá-los como curinga
function textoLike(texto) {
    return `%${String(texto).replace(/[\\%_]/g, '\\$&')}%`;
}

// Lê ?pagina= e ?limite= com valores seguros (limite máximo de 100)
function lerPaginacao(query, limitePadrao = 20) {
    const pagina = Math.max(parseInt(query.pagina, 10) || 1, 1);
    const limite = Math.min(Math.max(parseInt(query.limite, 10) || limitePadrao, 1), 100);

    return { pagina, limite };
}

// Aceita só texto simples vindo da URL (ignora listas e objetos)
function lerTexto(valor, maximo = 60) {
    return typeof valor === 'string' ? valor.trim().slice(0, maximo) : '';
}

module.exports = {
    textoLike,
    lerPaginacao,
    lerTexto
};