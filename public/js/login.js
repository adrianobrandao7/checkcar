(function () {
    const form = document.getElementById('form-login');
    const campoEmail = document.getElementById('email');
    const campoSenha = document.getElementById('senha');
    const botaoEntrar = document.getElementById('botao-entrar');
    const botaoAlternar = document.getElementById('alternar-senha');
    const aviso = document.getElementById('aviso');

    function mostrarAviso(texto) {
        aviso.textContent = texto;
        aviso.classList.remove('d-none');
    }

    function limparAviso() {
        aviso.textContent = '';
        aviso.classList.add('d-none');
    }

    function carregando(sim) {
        botaoEntrar.disabled = sim;
        botaoEntrar.textContent = sim ? 'Entrando...' : 'Entrar';
    }

    // Quem já está logado vai direto para o sistema
    fetch('/api/auth/me', { credentials: 'same-origin' })
        .then((resposta) => {
            if (resposta.ok) {
                window.location.replace('/index.html');
            }
        })
        .catch(() => {});

    botaoAlternar.addEventListener('click', () => {
        const visivel = campoSenha.type === 'text';

        campoSenha.type = visivel ? 'password' : 'text';
        botaoAlternar.textContent = visivel ? 'Mostrar' : 'Ocultar';
        botaoAlternar.setAttribute('aria-pressed', String(!visivel));
    });

    form.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        limparAviso();

        const email = campoEmail.value.trim();
        const senha = campoSenha.value;

        if (!email || !senha) {
            mostrarAviso('Informe o e-mail e a senha.');
            return;
        }

        carregando(true);

        try {
            await api('/api/auth/login', {
                method: 'POST',
                body: { email, senha }
            });

            window.location.href = '/index.html';

        } catch (erro) {
            mostrarAviso(erro.message);
            carregando(false);
            campoSenha.focus();
            campoSenha.select();
        }
    });
})();