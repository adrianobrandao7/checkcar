// Funções compartilhadas por todas as telas

// Protege o HTML contra texto digitado por usuários (nomes, placas etc.)
function escapar(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[c]));
}

// '2027-01-10' vira '10/01/2027' (sem converter fuso horário)
function formatarData(iso) {
    const [ano, mes, dia] = String(iso).split('-');
    return `${dia}/${mes}/${ano}`;
}

const NOMES_ITEM = {
    CRLV: 'CRLV',
    LAUDO_TECNICO: 'Laudo técnico',
    LICENCA_VIAGEM: 'Licença de viagem',
    APOLICE: 'Apólice',
    VISTORIA: 'Vistoria'
};

function descreverValidade(dias) {
    if (dias < 0) {
        const n = Math.abs(dias);
        return `Venceu há ${n} dia${n === 1 ? '' : 's'}`;
    }

    if (dias === 0) {
        return 'Vence hoje';
    }

    return `Vence em ${dias} dia${dias === 1 ? '' : 's'}`;
}