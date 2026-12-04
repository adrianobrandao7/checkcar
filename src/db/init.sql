-- CHECKCAR - modelo v5

CREATE TABLE transportadora (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome          VARCHAR(150) NOT NULL,
    cnpj          VARCHAR(14)  NOT NULL UNIQUE CHECK (cnpj ~ '^[0-9]{14}$'),
    email         VARCHAR(150),
    whatsapp      VARCHAR(15) CHECK (whatsapp ~ '^[0-9]{10,15}$'),
    numero        VARCHAR(30),
    ativo         BOOLEAN   NOT NULL DEFAULT TRUE,
    criado_em     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE usuario (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome              VARCHAR(150) NOT NULL,
    email             VARCHAR(150) NOT NULL UNIQUE,
    senha_hash        VARCHAR(255) NOT NULL,
    perfil            VARCHAR(20)  NOT NULL
                      CHECK (perfil IN ('ADMIN_SUPER', 'TRANSPORTADORA')),
    transportadora_id BIGINT REFERENCES transportadora(id),
    ativo             BOOLEAN   NOT NULL DEFAULT TRUE,
    criado_em         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        (perfil = 'ADMIN_SUPER'    AND transportadora_id IS NULL) OR
        (perfil = 'TRANSPORTADORA' AND transportadora_id IS NOT NULL)
    )
);

CREATE TABLE veiculo (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transportadora_id BIGINT NOT NULL REFERENCES transportadora(id),
    placa             VARCHAR(7)  NOT NULL UNIQUE CHECK (placa ~ '^[A-Z0-9]{7}$'),
    renavam           VARCHAR(11) NOT NULL UNIQUE CHECK (renavam ~ '^[0-9]{9,11}$'),
    qtd_passageiros   SMALLINT NOT NULL CHECK (qtd_passageiros > 0),
    numero_arce       VARCHAR(30),
    ativo             BOOLEAN   NOT NULL DEFAULT TRUE,
    criado_em         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE documento (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    veiculo_id      BIGINT NOT NULL REFERENCES veiculo(id),
    tipo            VARCHAR(20) NOT NULL
                    CHECK (tipo IN ('CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE')),
    data_emissao    DATE NOT NULL,
    data_validade   DATE NOT NULL,
    arquivo_caminho VARCHAR(255) NOT NULL,
    arquivo_nome    VARCHAR(255) NOT NULL,
    arquivo_tamanho BIGINT NOT NULL,
    situacao        VARCHAR(12) NOT NULL DEFAULT 'VIGENTE'
                    CHECK (situacao IN ('VIGENTE', 'SUBSTITUIDO')),
    criado_em       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (data_validade >= data_emissao)
);

CREATE UNIQUE INDEX uq_documento_vigente
    ON documento (veiculo_id, tipo) WHERE situacao = 'VIGENTE';

CREATE TABLE vistoria (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    veiculo_id    BIGINT NOT NULL REFERENCES veiculo(id),
    data_vistoria DATE NOT NULL,
    data_validade DATE NOT NULL,
    situacao      VARCHAR(12) NOT NULL DEFAULT 'VIGENTE'
                  CHECK (situacao IN ('VIGENTE', 'SUBSTITUIDO')),
    criado_em     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (data_validade >= data_vistoria)
);

CREATE UNIQUE INDEX uq_vistoria_vigente
    ON vistoria (veiculo_id) WHERE situacao = 'VIGENTE';

CREATE TABLE alerta (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    veiculo_id        BIGINT NOT NULL REFERENCES veiculo(id),
    tipo              VARCHAR(20) NOT NULL
                      CHECK (tipo IN ('CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE', 'VISTORIA')),
    data_vencimento   DATE NOT NULL,
    dias_antecedencia SMALLINT NOT NULL CHECK (dias_antecedencia IN (30, 15, 7, 1, 0)),
    criado_em         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (veiculo_id, tipo, data_vencimento, dias_antecedencia)
);

CREATE TABLE alerta_leitura (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alerta_id  BIGINT NOT NULL REFERENCES alerta(id) ON DELETE CASCADE,
    usuario_id BIGINT REFERENCES usuario(id),
    veiculo_id BIGINT REFERENCES veiculo(id),
    lido_em    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((usuario_id IS NOT NULL) <> (veiculo_id IS NOT NULL))
);

CREATE UNIQUE INDEX uq_leitura_usuario ON alerta_leitura (alerta_id, usuario_id) WHERE usuario_id IS NOT NULL;
CREATE UNIQUE INDEX uq_leitura_veiculo ON alerta_leitura (alerta_id, veiculo_id) WHERE veiculo_id IS NOT NULL;