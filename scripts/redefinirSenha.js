const readline = require('readline');
const bcrypt = require('bcrypt');
const pool = require('../src/db');

// E-mail do usuário: pode ser passado como argumento; se não, usa o admin
const EMAIL = process.argv[2] || 'adriano@checkcar.tec.br';

// Lê a senha sem mostrar o que é digitado
function perguntarSenha(pergunta) {
    return new Promise((resolve) => {
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
            terminal: true
        });

        rl._writeToOutput = function (texto) {
            if (!rl.mudo) {
                rl.output.write(texto);
            }
        };

        rl.question(pergunta, (resposta) => {
            rl.close();
            process.stdout.write('\n');
            resolve(resposta);
        });

        rl.mudo = true;
    });
}

async function main() {
    try {
        const existente = await pool.query(
            'SELECT id, nome, email FROM usuario WHERE LOWER(email) = LOWER($1)',
            [EMAIL]
        );

        if (existente.rows.length === 0) {
            console.log(`Nenhum usuário encontrado com o e-mail ${EMAIL}. Nada foi alterado.`);
            return;
        }

        const usuario = existente.rows[0];
        console.log(`Redefinindo a senha de: ${usuario.nome} (${usuario.email})`);

        const senha = await perguntarSenha('Nova senha (mín. 8 caracteres): ');
        const confirmacao = await perguntarSenha('Repita a nova senha: ');

        if (senha.length < 8) {
            console.log('Senha muito curta. Nada foi alterado.');
            return;
        }

        if (senha !== confirmacao) {
            console.log('As senhas não conferem. Nada foi alterado.');
            return;
        }

        const senhaHash = await bcrypt.hash(senha, 10);

        await pool.query(
            `UPDATE usuario
             SET senha_hash = $1,
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [senhaHash, usuario.id]
        );

        console.log('Senha redefinida com sucesso.');
    } catch (error) {
        console.error('Erro ao redefinir a senha:', error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

main();