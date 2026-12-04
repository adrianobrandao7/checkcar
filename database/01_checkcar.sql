
-- =====================================================
-- CHECKCAR
-- Banco de dados PostgreSQL
-- Versao inicial: 1.0
-- =====================================================

BEGIN;

-- =====================================================
-- 1. TRANSPORTADORAS
-- =====================================================

CREATE TABLE IF NOT EXISTS transportadora (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    razao_social VARCHAR(150) NOT NULL,
    nome_fantasia VARCHAR(150),
    cnpj VARCHAR(14) NOT NULL UNIQUE,

    telefone VARCHAR(20),
    email VARCHAR(150),

    cep VARCHAR(10),
    endereco VARCHAR(200),
    numero VARCHAR(20),
    bairro VARCHAR(100),
    cidade VARCHAR(100),
    estado CHAR(2),

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE transportadora IS
'Cadastro das empresas transportadoras administradas pelo CHECKCAR.';


-- =====================================================
-- 2. USUARIOS
-- ADMIN_SUPER e TRANSPORTADORA
-- =====================================================

CREATE TABLE IF NOT EXISTS usuario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    transportadora_id BIGINT,

    nome VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,

    perfil VARCHAR(20) NOT NULL DEFAULT 'TRANSPORTADORA',

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    ultimo_acesso TIMESTAMP,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_usuario_transportadora
        FOREIGN KEY (transportadora_id)
        REFERENCES transportadora(id),

    CONSTRAINT ck_usuario_perfil
        CHECK (perfil IN ('ADMIN_SUPER', 'TRANSPORTADORA')),

    CONSTRAINT ck_usuario_vinculo
        CHECK (
            (perfil = 'ADMIN_SUPER' AND transportadora_id IS NULL)
            OR
            (perfil = 'TRANSPORTADORA' AND transportadora_id IS NOT NULL)
        ),

    UNIQUE (id, transportadora_id)
);

CREATE INDEX IF NOT EXISTS idx_usuario_transportadora
ON usuario(transportadora_id);


-- =====================================================
-- 3. VEICULOS
-- =====================================================

CREATE TABLE IF NOT EXISTS veiculo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    transportadora_id BIGINT NOT NULL,

    placa VARCHAR(7) NOT NULL UNIQUE,
    renavam_hash TEXT NOT NULL,

    cor VARCHAR(40) NOT NULL,
    passageiros INTEGER NOT NULL,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_veiculo_transportadora
        FOREIGN KEY (transportadora_id)
        REFERENCES transportadora(id),

    CONSTRAINT ck_veiculo_placa
        CHECK (placa ~ '^[A-Z0-9]{7}$'),

    CONSTRAINT ck_veiculo_passageiros
        CHECK (passageiros > 0),

    UNIQUE (id, transportadora_id)
);

CREATE INDEX IF NOT EXISTS idx_veiculo_transportadora
ON veiculo(transportadora_id);

COMMENT ON COLUMN veiculo.renavam_hash IS
'Hash bcrypt do RENAVAM para autenticacao do portal do veiculo.';


-- =====================================================
-- 4. DOCUMENTOS
-- APOLICE, LAUDO_VISTORIA e LICENCA_VIAGEM
-- =====================================================

CREATE TABLE IF NOT EXISTS documento (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    veiculo_id BIGINT NOT NULL
        REFERENCES veiculo(id),

    tipo VARCHAR(30) NOT NULL,

    numero VARCHAR(100),
    emissor VARCHAR(150),

    data_emissao DATE,
    inicio_vigencia DATE,
    fim_vigencia DATE,

    -- Dados complementares de licenca de viagem
    data_viagem DATE,
    origem VARCHAR(150),
    destino VARCHAR(150),

    -- Dados complementares de vistoria
    resultado VARCHAR(20),

    -- Arquivo PDF
    nome_arquivo VARCHAR(255) NOT NULL,
    caminho_arquivo TEXT NOT NULL,
    mime_type VARCHAR(100) NOT NULL DEFAULT 'application/pdf',
    tamanho_bytes BIGINT,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_documento_tipo
        CHECK (tipo IN (
            'APOLICE',
            'LAUDO_VISTORIA',
            'LICENCA_VIAGEM'
        )),

    CONSTRAINT ck_documento_vigencia
        CHECK (
            fim_vigencia IS NULL
            OR inicio_vigencia IS NULL
            OR fim_vigencia >= inicio_vigencia
        ),

    CONSTRAINT ck_documento_resultado
        CHECK (
            resultado IS NULL
            OR resultado IN ('APROVADO', 'REPROVADO', 'PENDENTE')
        ),

    CONSTRAINT ck_documento_tamanho
        CHECK (tamanho_bytes IS NULL OR tamanho_bytes > 0),

    CONSTRAINT ck_documento_pdf
        CHECK (mime_type = 'application/pdf')
);

CREATE INDEX IF NOT EXISTS idx_documento_veiculo
ON documento(veiculo_id);

CREATE INDEX IF NOT EXISTS idx_documento_vencimento
ON documento(fim_vigencia);

CREATE INDEX IF NOT EXISTS idx_documento_tipo
ON documento(tipo);

CREATE INDEX IF NOT EXISTS idx_documento_ativo
ON documento(ativo);


-- =====================================================
-- 5. ALERTAS
-- Registro das notificacoes geradas automaticamente
-- =====================================================

CREATE TABLE IF NOT EXISTS alerta (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    documento_id BIGINT NOT NULL
        REFERENCES documento(id),

    dias_antecedencia INTEGER NOT NULL,

    mensagem TEXT NOT NULL,

    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_alerta_dias
        CHECK (dias_antecedencia IN (30, 15, 7, 1, 0)),

    CONSTRAINT uq_alerta_documento_dias
        UNIQUE (documento_id, dias_antecedencia)
);

CREATE INDEX IF NOT EXISTS idx_alerta_criado
ON alerta(criado_em DESC);


-- =====================================================
-- 6. LEITURA DOS ALERTAS
-- Cada usuario controla suas notificacoes
-- =====================================================

CREATE TABLE IF NOT EXISTS alerta_leitura (
    alerta_id BIGINT NOT NULL
        REFERENCES alerta(id) ON DELETE CASCADE,

    usuario_id BIGINT NOT NULL
        REFERENCES usuario(id) ON DELETE CASCADE,

    visualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (alerta_id, usuario_id)
);

CREATE INDEX IF NOT EXISTS idx_alerta_leitura_usuario
ON alerta_leitura(usuario_id);


-- =====================================================
-- 7. FINALIZACAO
-- =====================================================

COMMIT;

-- =====================================================
-- FIM DA ESTRUTURA INICIAL CHECKCAR
-- =====================================================
