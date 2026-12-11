const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

// Logo opcional: se o arquivo existir, aparece no cabeçalho do PDF
const LOGO = path.join(__dirname, '../assets/logo.png');

const MARGEM = 36;
const ALTURA_LINHA = 36;
const ALTURA_GRUPO = 22;
const ALTURA_CABECALHO_TABELA = 22;

const COR = {
    azulNoite: '#0C2566',
    tinta: '#12203A',
    cinza: '#5B6577',
    linha: '#DCE1EA',
    VENCIDO: { fundo: '#FBE0DC', texto: '#8F1D14' },
    A_VENCER: { fundo: '#FCEFD2', texto: '#7A4A05' },
    EM_DIA: { fundo: '#DDF3E8', texto: '#0F5C3A' },
    SEM_CADASTRO: { fundo: '#E7EAF0', texto: '#3E4757' }
};

const COLUNAS = [
    { tipo: 'CRLV', titulo: 'CRLV' },
    { tipo: 'LAUDO_TECNICO', titulo: 'Laudo técnico' },
    { tipo: 'LICENCA_VIAGEM', titulo: 'Licença de viagem' },
    { tipo: 'APOLICE', titulo: 'Apólice' },
    { tipo: 'VISTORIA', titulo: 'Vistoria' }
];

function formatarData(iso) {
    const [ano, mes, dia] = String(iso).split('-');

    return `${dia}/${mes}/${ano}`;
}

function descrever(item) {
    const dias = item.dias_para_vencer;
    const dia = (n) => `${n} dia${n === 1 ? '' : 's'}`;

    if (item.status === 'SEM_CADASTRO') {
        return 'Sem cadastro';
    }

    if (item.status === 'VENCIDO') {
        return `Vencido há ${dia(Math.abs(dias))}`;
    }

    if (item.status === 'A_VENCER') {
        return dias === 0 ? 'Vence hoje' : `Vence em ${dia(dias)}`;
    }

    return 'Em dia';
}

// dados: { nomeArquivo, emitidoEm, filtros: [texto], total, resumo, veiculos }
function gerarPdf(res, dados) {
    const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: MARGEM,
        bufferPages: true,
        info: {
            Title: 'Relatório de vencimentos - CHECKCAR',
            Author: 'CHECKCAR'
        }
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${dados.nomeArquivo}"`);
    res.setHeader('Cache-Control', 'no-store');

    doc.on('error', (error) => {
        console.error('Erro ao gerar o PDF:', error);
        res.end();
    });

    doc.pipe(res);

    const largura = doc.page.width - MARGEM * 2;
    const larguraPlaca = 100;
    const larguraItem = (largura - larguraPlaca) / COLUNAS.length;
    const limiteY = doc.page.height - MARGEM - 22; // deixa espaço para o rodapé
    let y = MARGEM;

    // Quantos veículos há em cada transportadora (para o título de cada grupo)
    const porGrupo = new Map();

    dados.veiculos.forEach((v) => {
        porGrupo.set(v.transportadora_id, (porGrupo.get(v.transportadora_id) || 0) + 1);
    });

    function cabecalhoDocumento() {
        let x = MARGEM;

        if (fs.existsSync(LOGO)) {
            try {
                doc.image(LOGO, MARGEM, y, { fit: [120, 40] });
                x = MARGEM + 130;
            } catch (erro) {
                // Logo inválida: segue sem ela
            }
        }

        doc.fillColor(COR.azulNoite).font('Helvetica-Bold').fontSize(18)
            .text('Relatório de vencimentos', x, y, { lineBreak: false });
        doc.fillColor(COR.cinza).font('Helvetica').fontSize(9)
            .text(`CHECKCAR - emitido em ${dados.emitidoEm}`, x, y + 24, { lineBreak: false });

        y += 48;

        doc.fillColor(COR.tinta).font('Helvetica').fontSize(9)
            .text(dados.filtros.join('     '), MARGEM, y, { width: largura });
        y = doc.y + 4;

        const r = dados.resumo;

        doc.font('Helvetica-Bold').fontSize(9).text(
            `${dados.total} veículo${dados.total === 1 ? '' : 's'}. ` +
            `Itens: ${r.vencidos} vencido${r.vencidos === 1 ? '' : 's'}, ` +
            `${r.a_vencer} a vencer em até 30 dias, ${r.em_dia} em dia, ` +
            `${r.sem_cadastro} sem cadastro.`,
            MARGEM, y, { width: largura }
        );
        y = doc.y + 12;
    }

    function cabecalhoTabela() {
        doc.rect(MARGEM, y, largura, ALTURA_CABECALHO_TABELA).fill(COR.azulNoite);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9);
        doc.text('Veículo', MARGEM + 8, y + 7, { lineBreak: false });

        COLUNAS.forEach((coluna, i) => {
            doc.text(coluna.titulo, MARGEM + larguraPlaca + i * larguraItem + 8, y + 7, { lineBreak: false });
        });

        y += ALTURA_CABECALHO_TABELA;
    }

    function linhaGrupo(veiculo, continuacao) {
        const qtd = porGrupo.get(veiculo.transportadora_id) || 0;
        const rotulo = `${veiculo.transportadora_nome} - ${qtd} veículo${qtd === 1 ? '' : 's'}` +
            (continuacao ? ' (continuação)' : '');

        doc.rect(MARGEM, y, largura, ALTURA_GRUPO).fill('#E8EEFB');
        doc.fillColor(COR.azulNoite).font('Helvetica-Bold').fontSize(10)
            .text(rotulo, MARGEM + 8, y + 6, { width: largura - 16, height: 12, ellipsis: true });

        y += ALTURA_GRUPO;
    }

    function linhaVeiculo(veiculo) {
        doc.fillColor(COR.tinta).font('Helvetica-Bold').fontSize(11)
            .text(veiculo.placa, MARGEM + 8, y + 7, { lineBreak: false });
        doc.fillColor(COR.cinza).font('Helvetica').fontSize(7.5)
            .text(`${veiculo.qtd_passageiros} passageiros`, MARGEM + 8, y + 22, { lineBreak: false });

        COLUNAS.forEach((coluna, i) => {
            const item = (veiculo.itens && veiculo.itens[coluna.tipo]) || { status: 'SEM_CADASTRO' };
            const cor = COR[item.status] || COR.SEM_CADASTRO;
            const x = MARGEM + larguraPlaca + i * larguraItem;

            doc.roundedRect(x + 2, y + 2, larguraItem - 4, ALTURA_LINHA - 4, 3).fill(cor.fundo);
            doc.fillColor(cor.texto).font('Helvetica-Bold').fontSize(9)
                .text(item.data_validade ? formatarData(item.data_validade) : '-', x + 8, y + 8, { lineBreak: false });
            doc.font('Helvetica').fontSize(7.5)
                .text(descrever(item), x + 8, y + 22, { lineBreak: false });
        });

        doc.moveTo(MARGEM, y + ALTURA_LINHA)
            .lineTo(MARGEM + largura, y + ALTURA_LINHA)
            .lineWidth(0.5)
            .strokeColor(COR.linha)
            .stroke();

        y += ALTURA_LINHA;
    }

    // ----- Montagem do documento -----

    cabecalhoDocumento();

    if (dados.veiculos.length === 0) {
        doc.fillColor(COR.cinza).font('Helvetica').fontSize(11)
            .text('Nenhum veículo encontrado com os filtros escolhidos.', MARGEM, y, { width: largura });
    } else {
        cabecalhoTabela();

        let grupoAtual = null;

        dados.veiculos.forEach((veiculo) => {
            const novoGrupo = veiculo.transportadora_id !== grupoAtual;
            const necessario = (novoGrupo ? ALTURA_GRUPO : 0) + ALTURA_LINHA;

            if (y + necessario > limiteY) {
                doc.addPage();
                y = MARGEM;
                cabecalhoTabela();

                if (!novoGrupo) {
                    linhaGrupo(veiculo, true);
                }
            }

            if (novoGrupo) {
                linhaGrupo(veiculo, false);
                grupoAtual = veiculo.transportadora_id;
            }

            linhaVeiculo(veiculo);
        });
    }

    // Rodapé com a numeração, depois de saber quantas páginas existem
    const intervalo = doc.bufferedPageRange();

    for (let i = 0; i < intervalo.count; i += 1) {
        doc.switchToPage(intervalo.start + i);

        const margemInferior = doc.page.margins.bottom;

        doc.page.margins.bottom = 0;
        doc.fillColor(COR.cinza).font('Helvetica').fontSize(8);
        doc.text('CHECKCAR - Relatório de vencimentos', MARGEM, doc.page.height - 28, { lineBreak: false });
        doc.text(`Página ${i + 1} de ${intervalo.count}`, MARGEM, doc.page.height - 28, {
            width: largura,
            align: 'right',
            lineBreak: false
        });
        doc.page.margins.bottom = margemInferior;
    }

    doc.end();
}

module.exports = {
    gerarPdf
};