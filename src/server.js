
require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const path = require('path');
const pool = require('./db');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const transportadoraRoutes = require('./routes/transportadoraRoutes');
const veiculoRoutes = require('./routes/veiculoRoutes');
const documentoRoutes = require('./routes/documentoRoutes');
const vistoriaRoutes = require('./routes/vistoriaRoutes');
const alertaRoutes = require('./routes/alertaRoutes');
const painelRoutes = require('./routes/painelRoutes');
const relatorioRoutes = require('./routes/relatorioRoutes');
const alertaService = require('./services/alertaService');


const app = express();

const PORT = process.env.PORT || 3000;

// Middlewares
// Política de segurança de conteúdo: libera só o que o sistema usa
// (Bootstrap via CDN; nada de scripts dentro das páginas)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            'script-src': ["'self'", 'https://cdn.jsdelivr.net'],
                        // Só em desenvolvimento: o DevTools busca o mapa do Bootstrap no CDN
            'connect-src': process.env.NODE_ENV === 'production'
                ? ["'self'"]
                : ["'self'", 'https://cdn.jsdelivr.net'],
            // Em desenvolvimento (http) não força HTTPS; em produção sim
            'upgrade-insecure-requests':
                process.env.NODE_ENV === 'production' ? [] : null
        }
    }
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/transportadoras', transportadoraRoutes);
app.use('/api/admin/veiculos', veiculoRoutes);
app.use('/api/admin/documentos', documentoRoutes);
app.use('/api/admin/vistorias', vistoriaRoutes);
app.use('/api/admin/alertas', alertaRoutes);
app.use('/api/admin/painel', painelRoutes);
app.use('/api/relatorio', relatorioRoutes);

// Arquivos públicos
app.use(express.static(path.join(__dirname, '../public')));

// Rota inicial da API
app.get('/api/health', (req, res) => {
    res.json({
        status: 'online',
        application: 'CHECKCAR',
        timestamp: new Date()
    });
});

// Teste de conexão com PostgreSQL
app.get('/api/health/db', async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT NOW() AS horario, version() AS versao'
        );

        res.json({
            status: 'connected',
            database: 'checkcar_db',
            horario: result.rows[0].horario,
            versao: result.rows[0].versao
        });

    } catch (error) {
        console.error('Erro ao consultar banco:', error);

        res.status(500).json({
            status: 'error',
            message: 'Falha na conexão com o banco de dados.'
        });
    }
});

// Inicialização
async function startServer() {
    try {
        await pool.query('SELECT 1');

        app.listen(PORT, '0.0.0.0', () => {
            console.log('================================');
            console.log('CHECKCAR iniciado com sucesso!');
            console.log(`Servidor: http://localhost:${PORT}`);
            console.log('PostgreSQL conectado!');
            console.log('================================');
            alertaService.iniciarAgendamento();
        });

    } catch (error) {
        console.error('Falha ao iniciar CHECKCAR:', error);
        process.exit(1);
    }
}

startServer();
