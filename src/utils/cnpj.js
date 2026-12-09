// Remove tudo que não for número
function limparCnpj(cnpj) {
    return String(cnpj || '').replace(/\D/g, '');
}

// Valida os dígitos verificadores do CNPJ
function validarCnpj(cnpj) {
    const numeros = limparCnpj(cnpj);

    if (numeros.length !== 14 || /^(\d)\1{13}$/.test(numeros)) {
        return false;
    }

    const calcularDigito = (base, pesos) => {
        const soma = base
            .split('')
            .reduce((total, numero, indice) => {
                return total + Number(numero) * pesos[indice];
            }, 0);

        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };

    const primeiro = calcularDigito(
        numeros.substring(0, 12),
        [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    );

    const segundo = calcularDigito(
        numeros.substring(0, 12) + primeiro,
        [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    );

    return numeros === numeros.substring(0, 12) + primeiro + segundo;
}

module.exports = {
    limparCnpj,
    validarCnpj
};