
const bcrypt = require('bcrypt');

async function gerarHash() {
    const senha = process.argv[2];

    if (!senha) {
        console.log('Informe uma senha.');
        process.exit(1);
    }

    const hash = await bcrypt.hash(senha, 12);

    console.log('\nHash gerado:\n');
    console.log(hash);
}

gerarHash();
