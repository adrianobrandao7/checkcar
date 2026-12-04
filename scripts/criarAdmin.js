const readline = require('readline');
const bcrypt = require('bcrypt');
const pool = require('../src/db');

const NOME = 'Adriano Brandão';
const EMAIL = 'adriano@checkcar.tec.br';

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
            'SELECT id FROM usuario WHERE LOWER(email) = LOWER($1)',
            [EMAIL]
        );

        if (existente.rows.length > 0) {
            console.log(`Já existe um usuário com o e-mail ${EMAIL}. Nada foi alterado.`);
            return;
        }

        const senha = await perguntarSenha('Senha do admin (mín. 8 caracteres): ');
        const confirmacao = await perguntarSenha('Repita a senha: ');

        if (senha.length < 8) {
            console.log('Senha muito curta. Nada foi gravado.');
            return;
        }

        if (senha !== confirmacao) {
            console.log('As senhas não conferem. Nada foi gravado.');
            return;
        }

        const senhaHash = await bcrypt.hash(senha, 10);

        const resultado = await pool.query(
            `INSERT INTO usuario (nome, email, senha_hash, perfil, transportadora_id)
             VALUES ($1, $2, $3, 'ADMIN_SUPER', NULL)
             RETURNING id, nome, email, perfil`,
            [NOME, EMAIL, senhaHash]
        );

        console.log('Admin criado com sucesso:', resultado.rows[0]);
    } catch (error) {
        console.error('Erro ao criar admin:', error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

main();