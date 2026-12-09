const multer = require('multer');

// Limite de tamanho do arquivo (altere aqui se precisar)
const MAX_TAMANHO_MB = 10;

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_TAMANHO_MB * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, cb) => {
        const ehPdf =
            file.mimetype === 'application/pdf' &&
            /\.pdf$/i.test(file.originalname);

        if (!ehPdf) {
            const erro = new Error('Arquivo não é PDF.');
            erro.codigo = 'ARQUIVO_NAO_PDF';
            return cb(erro);
        }

        cb(null, true);
    }
});

// Recebe um único PDF no campo "arquivo" e traduz os erros do multer
function receberPdf(req, res, next) {
    upload.single('arquivo')(req, res, (erro) => {
        if (!erro) {
            return next();
        }

        if (erro.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
                mensagem: `Arquivo muito grande. O limite é de ${MAX_TAMANHO_MB} MB.`
            });
        }

        if (erro.codigo === 'ARQUIVO_NAO_PDF') {
            return res.status(400).json({
                mensagem: 'Envie um arquivo PDF.'
            });
        }

        if (erro instanceof multer.MulterError) {
            return res.status(400).json({
                mensagem: 'Erro no envio do arquivo. Use o campo "arquivo" com um único PDF.'
            });
        }

        console.error('Erro no upload:', erro);
        return res.status(500).json({
            mensagem: 'Erro ao receber o arquivo.'
        });
    });
}

module.exports = {
    receberPdf,
    MAX_TAMANHO_MB
};