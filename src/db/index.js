
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD
});

// Verifica erros inesperados na conexão
pool.on('error', (err) => {
    console.error('Erro inesperado no PostgreSQL:', err);
});

module.exports = pool;
