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

// Só os números de um texto
function apenasDigitos(texto) {
    return String(texto ?? '').replace(/\D/g, '');
}

// Minúsculas e sem acento, para a busca
function normalizar(texto) {
    return String(texto ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

// 11222333000181 vira 11.222.333/0001-81 (também enquanto digita)
function formatarCnpj(valor) {
    return apenasDigitos(valor)
        .slice(0, 14)
        .replace(/^(\d{2})(\d)/, '$1.$2')
        .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
        .replace(/\.(\d{3})(\d)/, '.$1/$2')
        .replace(/(\d{4})(\d)/, '$1-$2');
}

// 85999998888 vira (85) 99999-8888 (também enquanto digita)
function formatarWhatsapp(valor) {
    const d = apenasDigitos(valor);

    if (d.length > 11) {
        return d;
    }

    if (d.length === 0) {
        return '';
    }

    if (d.length <= 2) {
        return `(${d}`;
    }

    if (d.length <= 6) {
        return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    }

    if (d.length <= 10) {
        return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    }

    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

// 52120 vira "51 KB"; 1500000 vira "1,4 MB"
function formatarTamanho(bytes) {
    const n = Number(bytes);

    if (!Number.isFinite(n) || n < 0) {
        return '';
    }

    if (n < 1024) {
        return `${n} B`;
    }

    if (n < 1024 * 1024) {
        return `${Math.round(n / 1024)} KB`;
    }

    return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}