const fs = require('fs');
const path = require('path');

// Pasta privada dos PDFs
const PASTA_DOCUMENTOS = path.resolve(__dirname, '../../storage/documentos');

// Garante que o caminho está dentro da pasta de documentos
function dentroDaPasta(caminho) {
    return caminho.startsWith(PASTA_DOCUMENTOS + path.sep);
}

// Apaga um PDF (caminho relativo, como gravado no banco). Nunca lança erro.
async function removerArquivo(caminhoRelativo) {
    try {
        const caminho = path.resolve(PASTA_DOCUMENTOS, String(caminhoRelativo));

        if (!dentroDaPasta(caminho)) {
            console.error('[arquivos] Caminho fora da pasta permitida:', caminhoRelativo);
            return false;
        }

        await fs.promises.rm(caminho, { force: true });
        return true;

    } catch (error) {
        console.error('[arquivos] Não foi possível apagar o arquivo:', error.message);
        return false;
    }
}

// Remove a pasta do veículo se ela ficou vazia (se não estiver vazia, não faz nada)
async function removerPastaSeVazia(veiculoId) {
    try {
        const pasta = path.resolve(PASTA_DOCUMENTOS, String(veiculoId));

        if (!dentroDaPasta(pasta)) {
            return false;
        }

        await fs.promises.rmdir(pasta);
        return true;

    } catch (error) {
        return false;
    }
}

module.exports = {
    PASTA_DOCUMENTOS,
    removerArquivo,
    removerPastaSeVazia
};