
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import logo from './assets/logo.png'
import App from './App'

export default function AuthGate() {
  const [session, setSession] = useState(null)
  const [verificando, setVerificando] = useState(true)

  const [acesso, setAcesso] = useState(null)
  const [carregandoAcesso, setCarregandoAcesso] = useState(false)
  const [erroAcesso, setErroAcesso] = useState('')

  const [modo, setModo] = useState('login')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [confirmarSenha, setConfirmarSenha] = useState('')

  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')

  useEffect(() => {
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((evento, sessionAtual) => {
      setSession(sessionAtual)

      if (evento === 'PASSWORD_RECOVERY') {
        setModo('novaSenha')
        setErro('')
        setSucesso('')
      }

      setVerificando(false)
    })

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        setErro('Não foi possível verificar sua sessão.')
      }

      setSession(data?.session ?? null)
      setVerificando(false)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user?.id

      useEffect(() => {
    let ativo = true

    async function carregarAcesso() {
      if (!userId) {
        setAcesso(null)
        setErroAcesso('')
        setCarregandoAcesso(false)
        return
      }

      setCarregandoAcesso(true)
      setErroAcesso('')
      setAcesso(null)

      const { data, error } = await supabase
        .from('acessos_empresa')
        .select(`
          empresa_id,
          papel,
          empresas (
            razao_social,
            cnpj
          )
        `)
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle()

      if (!ativo) return

      if (error) {
        console.error('Erro ao consultar acesso:', error)
        setErroAcesso('Não foi possível verificar as permissões do usuário.')
        setCarregandoAcesso(false)
        return
      }

      if (!data) {
        setErroAcesso('Este usuário não possui vínculo com uma empresa. Entre em contato com o administrador.')
        setCarregandoAcesso(false)
        return
      }

      setAcesso(data)
      setCarregandoAcesso(false)
    }

    carregarAcesso()

    return () => {
      ativo = false
    }
  }, [userId])

  async function entrar(e) {
    e.preventDefault()
    setErro('')
    setSucesso('')
    setCarregando(true)

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha
    })

    if (error) {
      setErro('E-mail ou senha inválidos.')
    }

    setCarregando(false)
  }

  async function solicitarRecuperacao(e) {
    e.preventDefault()
    setErro('')
    setSucesso('')
    setCarregando(true)

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: `${window.location.origin}/`
      }
    )

    if (error) {
      setErro('Não foi possível solicitar a recuperação: ' + error.message)
    } else {
      setSucesso('Se o endereço estiver cadastrado, você receberá um e-mail com as instruções para redefinir a senha.')
    }

    setCarregando(false)
  }

  async function salvarNovaSenha(e) {
    e.preventDefault()
    setErro('')
    setSucesso('')

    if (senha.length < 8) {
      setErro('A senha precisa ter pelo menos 8 caracteres.')
      return
    }

    if (senha !== confirmarSenha) {
      setErro('As senhas não coincidem.')
      return
    }

    setCarregando(true)

    const { error } = await supabase.auth.updateUser({
      password: senha
    })

    if (error) {
      setErro('Não foi possível alterar a senha: ' + error.message)
      setCarregando(false)
      return
    }

    await supabase.auth.signOut()

    setSession(null)
    setSenha('')
    setConfirmarSenha('')
    setEmail('')
    setModo('login')
    setSucesso('Senha alterada com sucesso! Entre com sua nova senha.')
    setCarregando(false)
  }

  async function sair() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setErro('Não foi possível sair da conta.')
    }
  }

  if (verificando) {
    return (
      <div style={estilo.centralizado}>
        Verificando acesso...
      </div>
    )
  }

  if (modo === 'novaSenha') {
    return (
      <div style={estilo.centralizado}>
        <form onSubmit={salvarNovaSenha} style={estilo.card}>
          <img src={logo} alt="Logo" style={estilo.logo} />

          <h2>Redefinir senha</h2>
          <p>Cadastre sua nova senha de acesso.</p>

          <input
            type="password"
            placeholder="Nova senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
            style={estilo.input}
          />

          <input
            type="password"
            placeholder="Confirme a nova senha"
            value={confirmarSenha}
            onChange={(e) => setConfirmarSenha(e.target.value)}
            required
            style={estilo.input}
          />

          {erro && <p style={estilo.erro}>{erro}</p>}

          <button
            type="submit"
            disabled={carregando}
            style={estilo.botao}
          >
            {carregando ? 'Salvando...' : 'Salvar nova senha'}
          </button>
        </form>
      </div>
    )
  }

  if (!session) {
    return (
      <div style={estilo.centralizado}>
        <form
          onSubmit={
            modo === 'recuperar'
              ? solicitarRecuperacao
              : entrar
          }
          style={estilo.card}
        >
          <img src={logo} alt="Logo" style={estilo.logo} />

          <h2>
            {modo === 'recuperar'
              ? 'Recuperar senha'
              : 'Acesso ao sistema'}
          </h2>

          <p>
            {modo === 'recuperar'
              ? 'Informe seu e-mail para receber o link de recuperação.'
              : 'Entre com seu e-mail e senha.'}
          </p>

          <input
            type="email"
            placeholder="E-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={estilo.input}
          />

          {modo === 'login' && (
            <input
              type="password"
              placeholder="Senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
              style={estilo.input}
            />
          )}

          {erro && <p style={estilo.erro}>{erro}</p>}
          {sucesso && <p style={estilo.sucesso}>{sucesso}</p>}

          <button
            type="submit"
            disabled={carregando}
            style={estilo.botao}
          >
            {carregando
              ? 'Aguarde...'
              : modo === 'recuperar'
                ? 'Enviar link de recuperação'
                : 'Entrar'}
          </button>

          <button
            type="button"
            onClick={() => {
              setModo(modo === 'recuperar' ? 'login' : 'recuperar')
              setErro('')
              setSucesso('')
            }}
            style={estilo.botaoSecundario}
          >
            {modo === 'recuperar'
              ? 'Voltar ao login'
              : 'Esqueci minha senha'}
          </button>
        </form>
      </div>
    )
  }

    if (carregandoAcesso) {
    return (
      <div style={estilo.centralizado}>
        Verificando permissões do usuário...
      </div>
    )
  }

  if (erroAcesso || !acesso) {
    return (
      <div style={estilo.centralizado}>
        <div style={estilo.card}>
          <img src={logo} alt="Logo" style={estilo.logo} />

          <h2>Acesso não autorizado</h2>

          <p style={estilo.erro}>
            {erroAcesso || 'Não foi possível identificar seu perfil.'}
          </p>

          <button onClick={sair} style={estilo.botaoSair}>
            Sair da conta
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div style={estilo.topo}>
        <div style={{ textAlign: 'right' }}>
          <div>{session.user.email}</div>

          <small>
            Perfil: <b>{acesso.papel}</b>
            {' | '}
            Empresa: {acesso.empresas?.razao_social || 'Não identificada'}
          </small>
        </div>

        <button onClick={sair} style={estilo.botaoSair}>
          Sair
        </button>
      </div>

      <App
        perfil={acesso.papel}
        empresaId={acesso.empresa_id}
        empresa={acesso.empresas}
        usuario={session.user}
      />
    </>
  )
}

const estilo = {
  centralizado: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f4f6f8',
    fontFamily: 'Arial'
  },
  card: {
    width: '350px',
    maxWidth: '90%',
    padding: '30px',
    backgroundColor: '#fff',
    borderRadius: '12px',
    boxShadow: '0 2px 12px rgba(0,0,0,0.1)',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    gap: '15px'
  },
  logo: {
    width: '100%',
    marginBottom: '10px'
  },
  input: {
    padding: '12px',
    fontSize: '16px',
    border: '1px solid #ccc',
    borderRadius: '6px'
  },
  botao: {
    padding: '12px',
    backgroundColor: '#007bff',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    fontSize: '16px',
    cursor: 'pointer'
  },
  botaoSecundario: {
    padding: '10px',
    backgroundColor: 'transparent',
    color: '#007bff',
    border: 'none',
    cursor: 'pointer'
  },
  botaoSair: {
    padding: '8px 16px',
    backgroundColor: '#dc3545',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer'
  },
  topo: {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: '15px',
    padding: '10px 20px',
    backgroundColor: '#fff',
    fontFamily: 'Arial'
  },
  erro: {
    color: '#dc3545',
    fontSize: '14px'
  },
  sucesso: {
    color: '#198754',
    fontSize: '14px'
  }
}
