// Aceita só datas reais no formato AAAA-MM-DD
function dataValida(texto) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
        return false;
    }

    const data = new Date(`${texto}T00:00:00Z`);

    return !Number.isNaN(data.getTime()) &&
        data.toISOString().slice(0, 10) === texto;
}

module.exports = {
    dataValida
};