const pool = require('../db');
const { lerPaginacao, lerTexto } = require('../utils/busca');
const relatorioService = require('../services/relatorioService');
const { gerarPdf } = require('../services/relatorioPdf');

const { TIPOS, SITUACOES, LIMITE_PDF } = relatorioService;

const NOMES_ITEM = {
    CRLV: 'CRLV',
    LAUDO_TECNICO: 'Laudo técnico',
    LICENCA_VIAGEM: 'Licença de viagem',
    APOLICE: 'Apólice',
    VISTORIA: 'Vistoria'
};

const ROTULO_SITUACAO = {
    VENCIDO: 'Com item vencido',
    A_VENCER: 'Com item vencendo em até 30 dias',
    SEM_CADASTRO: 'Com item sem cadastro',
    EM_DIA: 'Tudo em dia'
};

function idValido(id) {
    return /^\d+$/.test(String(id));
}

// Lê e valida os filtros. Usuário da transportadora vê SEMPRE só a própria empresa,
// seja qual for o filtro enviado.
function lerFiltros(req) {
    const filtros = {
        busca: lerTexto(req.query.busca),
        tipo: lerTexto(req.query.tipo, 20),
        situacao: lerTexto(req.query.situacao, 20),
        transportadoraId: lerTexto(req.query.transportadora_id, 20)
    };

    if (req.usuario.perfil === 'TRANSPORTADORA') {
        if (!idValido(req.usuario.transportadora_id)) {
            return { erro: 'Acesso sem transportadora vinculada.', status: 403 };
        }

        filtros.transportadoraId = String(req.usuario.transportadora_id);
    }

    if (filtros.transportadoraId && !idValido(filtros.transportadoraId)) {
        return { erro: 'Transportadora inválida.', status: 400 };
    }

    if (filtros.tipo && !TIPOS.includes(filtros.tipo)) {
        return { erro: 'Item inválido.', status: 400 };
    }

    if (filtros.situacao && !SITUACOES.includes(filtros.situacao)) {
        return { erro: 'Situação inválida.', status: 400 };
    }

    return { filtros };
}

// GET /api/relatorio
// Filtros: ?transportadora_id=&busca=&tipo=&situacao=&pagina=&limite=
async function listar(req, res) {
    try {
        const { filtros, erro, status } = lerFiltros(req);

        if (erro) {
            return res.status(status).json({ mensagem: erro });
        }

        const { pagina, limite } = lerPaginacao(req.query);
        const dados = await relatorioService.consultar(filtros, { pagina, limite });

        return res.json(dados);

    } catch (error) {
        console.error('Erro ao consultar o relatório:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar o relatório.'
        });
    }
}

// GET /api/relatorio/pdf  (mesmos filtros, sem paginação)
async function pdf(req, res) {
    try {
        const { filtros, erro, status } = lerFiltros(req);

        if (erro) {
            return res.status(status).json({ mensagem: erro });
        }

        const dados = await relatorioService.consultar(filtros, {
            pagina: 1,
            limite: LIMITE_PDF + 1,
            ordem: 'transportadora'
        });

        if (dados.veiculos.length > LIMITE_PDF) {
            return res.status(400).json({
                mensagem: `O relatório tem mais de ${LIMITE_PDF} veículos. Filtre por transportadora para gerar o PDF.`
            });
        }

        let nomeTransportadora = 'Todas';

        if (filtros.transportadoraId) {
            const resultado = await pool.query(
                'SELECT nome FROM transportadora WHERE id = $1',
                [filtros.transportadoraId]
            );

            if (resultado.rows.length === 0) {
                return res.status(404).json({ mensagem: 'Transportadora não encontrada.' });
            }

            nomeTransportadora = resultado.rows[0].nome;
        }

        const descricaoFiltros = [
            `Transportadora: ${nomeTransportadora}`,
            `Item: ${filtros.tipo ? NOMES_ITEM[filtros.tipo] : 'Todos'}`,
            `Situação: ${filtros.situacao ? ROTULO_SITUACAO[filtros.situacao] : 'Todas'}`
        ];

        if (filtros.busca) {
            descricaoFiltros.push(`Busca: ${filtros.busca}`);
        }

        const agora = new Date();
        const dataArquivo = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Fortaleza'
        }).format(agora);

        gerarPdf(res, {
            nomeArquivo: `relatorio-vencimentos-${dataArquivo}.pdf`,
            emitidoEm: new Intl.DateTimeFormat('pt-BR', {
                timeZone: 'America/Fortaleza',
                dateStyle: 'short',
                timeStyle: 'short'
            }).format(agora),
            filtros: descricaoFiltros,
            total: dados.total,
            resumo: dados.resumo,
            veiculos: dados.veiculos
        });

    } catch (error) {
        console.error('Erro ao gerar o PDF do relatório:', error);

        if (!res.headersSent) {
            return res.status(500).json({
                mensagem: 'Erro ao gerar o PDF.'
            });
        }

        res.end();
    }
}

module.exports = {
    listar,
    pdf
};