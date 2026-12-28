import { useState } from 'react'
import { useDropzone } from 'react-dropzone'
import JSZip from 'jszip'
import jsPDF from 'jspdf'
import logo from './assets/logo.png'
import { XMLParser } from 'fast-xml-parser'
import { supabase } from './supabase'

function App({ perfil, empresaId, empresa, usuario }) {

    function abrirModulo(id) {
    setLabels([])
    setDadosXML(null)
    setVolumesPreview([])
    setTransportadoraEditada('')
    setVolumesEditados('')

    if (id === 'etiquetas') {
      setTipoEtiqueta('xml')
    }

    if (id === 'shopee') {
      setTipoEtiqueta('zpl')
    }

    setModuloAtual(id)
  }

  const [moduloAtual, setModuloAtual] = useState('inicio')
    const modulos = [
    {
      id: 'cadastro',
      titulo: 'Cadastro XML',
      descricao: 'Importar XML e cadastrar notas fiscais.',
      icone: '📄',
      perfis: ['admin', 'cadastro_xml']
    },
    {
      id: 'etiquetas',
      titulo: 'Etiquetas',
      descricao: 'Bipar notas, conferir volumes e imprimir etiquetas.',
      icone: '🏷️',
      perfis: ['admin', 'etiquetas']
    },
    {
      id: 'shopee',
      titulo: 'Conversor Shopee',
      descricao: 'Converter arquivos ZPL/TXT em PDF.',
      icone: '📦',
      perfis: ['admin', 'etiquetas']
    },
    {
      id: 'usuarios',
      titulo: 'Usuários',
      descricao: 'Gerenciar usuários e permissões.',
      icone: '👥',
      perfis: ['admin']
    }
  ]

  const modulosPermitidos = modulos.filter(
    modulo => modulo.perfis.includes(perfil)
  )
  const [labels, setLabels] = useState([])
  const [loading, setLoading] = useState(false)
  const [tipoEtiqueta, setTipoEtiqueta] =
  useState('xml')
  const [dadosXML, setDadosXML] =
  useState(null)
  const [volumesPreview, setVolumesPreview] =
  useState([])
  const [transportadoraEditada,
  setTransportadoraEditada] =
  useState('')
  const [volumesEditados,
  setVolumesEditados] =
  useState('')
  const [chaveBipada, setChaveBipada] = useState('')
  const [notaEncontrada, setNotaEncontrada] = useState(null)
  const [erroBipagem, setErroBipagem] = useState('')
  const [consultandoNota, setConsultandoNota] = useState(false)
  const [importandoXML, setImportandoXML] = useState(false)
  const [resultadoImportacao, setResultadoImportacao] = useState(null)
  const [salvandoNota, setSalvandoNota] = useState(false)
  const [mensagemSalvamento, setMensagemSalvamento] = useState('')

  async function consultarNota() {
  const chave = chaveBipada.replace(/\D/g, '')

  setErroBipagem('')
  setNotaEncontrada(null)
  setMensagemSalvamento('')
  setVolumesPreview([])

  if (chave.length !== 44) {
    setErroBipagem(
      'A chave de acesso deve conter exatamente 44 dígitos.'
    )
    return
  }

  if (!empresaId) {
    setErroBipagem(
      'Não foi possível identificar a empresa.'
    )
    return
  }

  try {
    setConsultandoNota(true)

    const { data, error } = await supabase
      .from('notas_fiscais')
      .select(`
        id,
        chave_acesso,
        emitente,
        numero_nota,
        destinatario,
        bairro,
        cidade,
        uf,
        transportadora,
        quantidade_volumes,
        numero_pedido,
        status,
        updated_at
      `)
      .eq('empresa_id', empresaId)
      .eq('chave_acesso', chave)
      .maybeSingle()

    if (error) {
      throw error
    }

    if (!data) {
      setErroBipagem(
        'Nota fiscal não encontrada na base de dados.'
      )
      return
    }

    if (data.status === 'cancelada') {
      setErroBipagem(
        'Esta nota fiscal está cancelada e não pode gerar etiquetas.'
      )
      return
    }

    setNotaEncontrada(data)
    setTransportadoraEditada(data.transportadora || '')
    setVolumesEditados(String(data.quantidade_volumes || 1))
    const dadosDaNota = {
      emitente: data.emitente || '',
      destinatario: data.destinatario || '',
      pedido: data.numero_pedido || '',
      bairro: data.bairro || '',
      cidade: data.cidade || '',
      uf: data.uf || '',
      transportadora: data.transportadora || '',
      volumes: Number(data.quantidade_volumes || 1),
      nota: data.numero_nota || ''
    }

    setDadosXML(dadosDaNota)
    setVolumesPreview(
      Array.from(
        { length: dadosDaNota.volumes },
        (_, indice) => ({
          ...dadosDaNota,
          volumeAtual: indice + 1
        })
      )
    )

  } catch (error) {
    console.error('Erro ao consultar nota:', error)

    setErroBipagem(
      'Não foi possível consultar a nota. Verifique a conexão e tente novamente.'
    )

  } finally {
    setConsultandoNota(false)
  }
}

  async function processarArquivosXML(arquivos) {
    if (!empresaId || !usuario?.id) {
      setResultadoImportacao({
        cadastradas: 0,
        duplicadas: 0,
        invalidas: 0,
        ignoradas: 0,
        erros: ['Não foi possível identificar a empresa ou o usuário autenticado.']
      })
      return
    }

    setImportandoXML(true)
    setResultadoImportacao(null)

    const resultado = {
      cadastradas: 0,
      duplicadas: 0,
      invalidas: 0,
      ignoradas: 0,
      erros: []
    }

    try {
      const xmlsParaProcessar = []

      for (const arquivo of arquivos) {
        const nome = arquivo.name || 'arquivo sem nome'

        if (nome.toLowerCase().endsWith('.xml')) {
          xmlsParaProcessar.push({
            nome,
            lerTexto: () => arquivo.text()
          })
          continue
        }

        if (nome.toLowerCase().endsWith('.zip')) {
          try {
            const zip = await JSZip.loadAsync(arquivo)
            const entradas = Object.values(zip.files)

            for (const entrada of entradas) {
              if (entrada.dir) continue

              if (entrada.name.toLowerCase().endsWith('.xml')) {
                xmlsParaProcessar.push({
                  nome: entrada.name,
                  lerTexto: () => entrada.async('string')
                })
              } else {
                resultado.ignoradas++
              }
            }
          } catch (error) {
            resultado.erros.push(`${nome}: não foi possível abrir o ZIP.`)
          }
          continue
        }

        resultado.ignoradas++
      }

      if (xmlsParaProcessar.length === 0) {
        resultado.erros.push('Nenhum arquivo XML foi encontrado nos arquivos selecionados.')
      }

      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_'
      })

      for (const arquivoXML of xmlsParaProcessar) {
        try {
          const textoXML = await arquivoXML.lerTexto()
          const documento = parser.parse(textoXML)
          const nfe = documento.nfeProc?.NFe || documento.NFe
          const infNFe = nfe?.infNFe

          if (!infNFe) {
            throw new Error('O arquivo não contém uma estrutura de NF-e reconhecida.')
          }

          const chaveInformada =
            infNFe['@_Id'] ||
            documento.nfeProc?.protNFe?.infProt?.chNFe ||
            documento.protNFe?.infProt?.chNFe ||
            ''

          const chaveAcesso = String(chaveInformada).replace(/^NFe/i, '').replace(/\D/g, '')

          if (chaveAcesso.length !== 44) {
            throw new Error('Não foi possível identificar uma chave de acesso válida de 44 dígitos.')
          }

          const endereco = infNFe.dest?.enderDest || {}
          const detalhes = Array.isArray(infNFe.det)
            ? infNFe.det
            : (infNFe.det ? [infNFe.det] : [])
          const itemComPedido = detalhes.find(item => item?.prod?.xPed)
          const volumesXML = Number(infNFe.transp?.vol?.qVol || 1)
          const quantidadeVolumes = Number.isInteger(volumesXML) && volumesXML > 0
            ? volumesXML
            : 1

          const registro = {
            empresa_id: empresaId,
            chave_acesso: chaveAcesso,
            emitente: infNFe.emit?.xNome || null,
            numero_nota: infNFe.ide?.nNF ? String(infNFe.ide.nNF) : null,
            destinatario: infNFe.dest?.xNome || null,
            bairro: endereco.xBairro || null,
            cidade: endereco.xMun || null,
            uf: endereco.UF || null,
            transportadora: infNFe.transp?.transporta?.xNome || null,
            quantidade_volumes: quantidadeVolumes,
            numero_pedido: itemComPedido?.prod?.xPed || null,
            status: 'cadastrada',
            created_by: usuario.id
          }

          const { data: notaExistente, error: erroConsulta } = await supabase
            .from('notas_fiscais')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('chave_acesso', chaveAcesso)
            .maybeSingle()

          if (erroConsulta) {
            throw new Error(`Falha ao verificar duplicidade: ${erroConsulta.message}`)
          }

          if (notaExistente) {
            resultado.duplicadas++
            continue
          }

          const { error: erroInsercao } = await supabase
            .from('notas_fiscais')
            .insert(registro)

          if (erroInsercao) {
            if (erroInsercao.code === '23505') {
              resultado.duplicadas++
            } else {
              throw new Error(erroInsercao.message)
            }
          } else {
            resultado.cadastradas++
          }
        } catch (error) {
          resultado.invalidas++
          resultado.erros.push(`${arquivoXML.nome}: ${error.message || 'não foi possível processar o XML.'}`)
        }
      }
    } catch (error) {
      console.error('Erro na importação dos XMLs:', error)
      resultado.erros.push('Ocorreu um erro inesperado durante a importação.')
    } finally {
      setResultadoImportacao(resultado)
      setImportandoXML(false)
    }
  }

  async function renderZPL(zplText) {

    const response = await fetch(
      'https://api.labelary.com/v1/printers/8dpmm/labels/4x6/0/',
      {
        method: 'POST',
        headers: {
          'Content-Type':
            'application/x-www-form-urlencoded'
        },
        body: zplText
      }
    )

    if (!response.ok) {
      throw new Error('Erro ao gerar etiqueta')
    }

    const blob = await response.blob()

    return URL.createObjectURL(blob)
  }

  function extrairDadosXML(xmlText) {

  const parser = new XMLParser()

  const dados = parser.parse(xmlText)

  const infNFe =
    dados.nfeProc.NFe.infNFe

  return {

  emitente:
    infNFe.emit?.xNome || '',

  destinatario:
    infNFe.dest?.xNome || '',

  pedido:
    Array.isArray(infNFe.det)
      ? infNFe.det[0]?.prod?.xPed || ''
      : infNFe.det?.prod?.xPed || '',

  bairro:
    infNFe.dest?.enderDest?.xBairro || '',

  cidade:
    infNFe.dest?.enderDest?.xMun || '',

  uf:
    infNFe.dest?.enderDest?.UF || '',

  transportadora:
    infNFe.transp?.transporta?.xNome || '',

  volumes:
    infNFe.transp?.vol?.qVol || 1,

  nota:
    infNFe.ide?.nNF || ''
} 
}

  async function processFiles(files) {

    try {

      setLoading(true)

      if (tipoEtiqueta === 'xml') {

  let texto = ''

const arquivo = files[0]

if (
  arquivo.name
    .toLowerCase()
    .endsWith('.zip')
) {

  const zip =
    await JSZip.loadAsync(
      arquivo
    )

  const xmlFile =
    Object.values(zip.files)
      .find(
        file =>
          file.name
            .toLowerCase()
            .endsWith('.xml')
      )

  if (!xmlFile) {

    alert(
      'Nenhum XML encontrado no ZIP'
    )

    return
  }

  texto =
    await xmlFile.async(
      'string'
    )

} else {

  texto =
    await arquivo.text()
}

const dados =
  extrairDadosXML(texto)

  setDadosXML(dados)

  setTransportadoraEditada(
  dados.transportadora
)

setVolumesEditados(
  dados.volumes
)

  const totalVolumes =
  Number(dados.volumes || 1)

const listaVolumes = []

for (
  let i = 1;
  i <= totalVolumes;
  i++
) {

  listaVolumes.push({
    ...dados,
    volumeAtual: i
  })
}

setVolumesPreview(listaVolumes)

  setLoading(false)

  return
}

      let extractedFiles = []

      for (const file of files) {

        if (
          file.name.toLowerCase().endsWith('.zip')
        ) {

          const zip =
            await JSZip.loadAsync(file)

          for (const filename of Object.keys(zip.files)) {

            const zipFile =
              zip.files[filename]

            if (zipFile.dir) {
              continue
            }

            if (
              filename.toLowerCase().endsWith('.txt') ||
              filename.toLowerCase().endsWith('.zpl')
            ) {

              const content =
                await zipFile.async('string')

              if (!content.trim()) {
                continue
              }

              extractedFiles.push({
                name: filename,
                content
              })
            }
          }

        } else {

          if (
            file.name.toLowerCase().endsWith('.txt') ||
            file.name.toLowerCase().endsWith('.zpl')
          ) {

            const text = await file.text()

            if (!text.trim()) {
              continue
            }

            extractedFiles.push({
              name: file.name,
              content: text
            })
          }
        }
      }

      extractedFiles =
        extractedFiles.slice(0, 10)

      const renderedLabels = []

      for (const file of extractedFiles) {

        try {

          const image =
            await renderZPL(file.content)

          renderedLabels.push({
  id: crypto.randomUUID(),
  name: file.name,
  image
})

        } catch {

          console.log(
            `Erro ao gerar: ${file.name}`
          )
        }
      }

      setLabels(renderedLabels)

    } catch (error) {

      console.error(error)

      alert('Erro ao processar arquivos')

    } finally {

      setLoading(false)
    }
  }

  function downloadPDF(image, fileName) {

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [152, 101]
    })

    pdf.addImage(
      image,
      'PNG',
      0,
      0,
      101,
      152
    )

    pdf.save(`${fileName}.pdf`)
  }

  function limitarTexto(texto, limite) {

  if (!texto) return ''

  if (texto.length <= limite) {
    return texto
  }

  return texto
    .substring(0, limite)
    .split(' ')
    .slice(0, -1)
    .join(' ')
}

  function downloadPDF(image, fileName) {

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [152, 101]
  })

  pdf.addImage(
    image,
    'PNG',
    0,
    0,
    101,
    152
  )

  pdf.save(`${fileName}.pdf`)
}

function limitarTexto(texto, limite) {

  if (!texto) return ''

  if (texto.length <= limite) {
    return texto
  }

  return texto
    .substring(0, limite)
    .split(' ')
    .slice(0, -1)
    .join(' ')
}

async function salvarAlteracoesNota() {
  if (!notaEncontrada) return

  const transportadora = transportadoraEditada.trim()
  const quantidade = Number(volumesEditados)

  if (!transportadora) {
    setErroBipagem('Informe a transportadora.')
    return
  }

  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999) {
    setErroBipagem('A quantidade de volumes deve ser um número inteiro entre 1 e 999.')
    return
  }

  setErroBipagem('')
  setSalvandoNota(true)
  setMensagemSalvamento('')

  try {
    let consulta = supabase
      .from('notas_fiscais')
      .update({
        transportadora,
        quantidade_volumes: quantidade
      })
      .eq('id', notaEncontrada.id)
      .eq('empresa_id', empresaId)

    // Evita sobrescrever alterações feitas por outro operador desde a consulta.
    if (notaEncontrada.updated_at) {
      consulta = consulta.eq('updated_at', notaEncontrada.updated_at)
    }

    const { data, error } = await consulta
      .select(`
        id,
        chave_acesso,
        emitente,
        numero_nota,
        destinatario,
        bairro,
        cidade,
        uf,
        transportadora,
        quantidade_volumes,
        numero_pedido,
        status,
        updated_at
      `)
      .maybeSingle()

    if (error) throw error

    if (!data) {
      setErroBipagem('Esta nota foi alterada por outro operador ou não está mais disponível. Consulte a nota novamente antes de salvar.')
      return
    }

    setNotaEncontrada(data)

    const dadosAtualizados = {
      emitente: data.emitente || '',
      destinatario: data.destinatario || '',
      pedido: data.numero_pedido || '',
      bairro: data.bairro || '',
      cidade: data.cidade || '',
      uf: data.uf || '',
      transportadora: data.transportadora || '',
      volumes: Number(data.quantidade_volumes || 1),
      nota: data.numero_nota || ''
    }

    setDadosXML(dadosAtualizados)

    const novosVolumes = Array.from(
      { length: dadosAtualizados.volumes },
      (_, indice) => ({
        ...dadosAtualizados,
        volumeAtual: indice + 1
      })
    )

    setVolumesPreview(novosVolumes)
    setTransportadoraEditada(data.transportadora || '')
    setVolumesEditados(String(data.quantidade_volumes || 1))
    setMensagemSalvamento('Alterações salvas com sucesso.')
  } catch (error) {
    console.error('Erro ao salvar conferência:', error)
    setErroBipagem(
      error.code === 'P0001'
        ? 'Seu perfil não tem permissão para alterar estes dados.'
        : `Não foi possível salvar as alterações: ${error.message || 'erro desconhecido.'}`
    )
  } finally {
    setSalvandoNota(false)
  }
}

function downloadXMLPDF() {

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [50, 100]
  })

  volumesPreview.forEach((volume, index) => {

    const destinatario =
      limitarTexto(
        volume.destinatario,
        46
      )

    const transportadora =
      limitarTexto(
        volume.transportadora,
        26
      )

    const emitente =
      limitarTexto(
        volume.emitente,
        35
      )

    if (index > 0) {
      pdf.addPage([100, 50], 'landscape')
    }

    pdf.setFont('helvetica', 'bold')

    // Cabeçalho
    pdf.setFontSize(12)

    pdf.text(
      emitente,
      50,
      5,
      {
        align: 'center'
      }
    )

    // Destinatário
    pdf.setFontSize(10)
    pdf.text('DESTINATÁRIO:', 3, 12)

    pdf.setFont('helvetica', 'normal')
    pdf.text(
      destinatario,
  3,
  16
)

    // Bairro
    pdf.setFont('helvetica', 'bold')

pdf.text(
  'BAIRRO:',
  3,
  21
)

pdf.setFont('helvetica', 'normal')

pdf.text(
  volume.bairro || '',
  19,
  21
)

    // Cidade
    pdf.setFont('helvetica', 'bold')

pdf.text(
  'CIDADE:',
  3,
  25
)

pdf.setFont('helvetica', 'normal')

pdf.text(
  `${volume.cidade || ''} - ${volume.uf || ''}`,
  19,
  25
)

    // Transportadora
    pdf.setFont('helvetica', 'bold')

pdf.text(
  'TRANSPORTADORA:',
  3,
  30
)

pdf.setFont('helvetica', 'normal')

pdf.text(
  transportadora,
  40,
  30
)

    pdf.line(
  2,
  32,
  98,
  32
)
  pdf.line(
  2,
  45,
  98,
  45
)
    pdf.line(
  67,
  32,
  67,
  45
)

    // Pedido
    pdf.setFont('helvetica', 'bold')
pdf.setFontSize(9)

pdf.text(
  `PEDIDO: ${volume.pedido || ''}`,
  3,
  40
)

    // Nota
pdf.setFontSize(14)

pdf.text(
  `NF: ${volume.nota || ''}`,
  38,
  40
)

    // Volume
    pdf.setFontSize(12)

pdf.text(
  'VOL:',
  73,
  37,
  {
    align: 'center'
  }
)

    pdf.setFontSize(17)

    pdf.text(
      `${String(volume.volumeAtual).padStart(2, '0')}/${String(volume.volumes).padStart(2, '0')}`,
      83,
      44,
      {
        align: 'center'
      }
    )

    pdf.setFontSize(8)

pdf.setFont(
  'helvetica',
  'bold'
)

pdf.text(
  'FAVOR CONFERIR A MERCADORIA NO ATO DA ENTREGA',
  50,
  49,
  {
    align: 'center'
  }
)

  })

  pdf.save('etiquetas-volumes.pdf')

  // Limpa a consulta para preparar a próxima bipagem.
  setChaveBipada('')
  setNotaEncontrada(null)
  setErroBipagem('')
  setDadosXML(null)
  setVolumesPreview([])
  setTransportadoraEditada('')
  setVolumesEditados('')
  setMensagemSalvamento('')
}

  const {
    getRootProps,
    getInputProps
  } = useDropzone({

    onDrop: processFiles,

    multiple: true,

    maxFiles: 10,

    accept: {
  'text/plain': ['.txt', '.zpl'],
  'text/xml': ['.xml'],
  'application/xml': ['.xml'],
  'application/zip': ['.zip']
}
  })

  const {
    getRootProps: getXMLRootProps,
    getInputProps: getXMLInputProps,
    isDragActive: isXMLDragActive
  } = useDropzone({
    onDrop: processarArquivosXML,
    multiple: true,
    accept: {
      'text/xml': ['.xml'],
      'application/xml': ['.xml'],
      'application/zip': ['.zip'],
      'application/x-zip-compressed': ['.zip']
    }
  })

    if (moduloAtual === 'inicio') {
    return (
      <div style={{
        minHeight: '100vh',
        backgroundColor: '#f4f6f8',
        padding: '30px',
        fontFamily: 'Arial'
      }}>

        <div style={{
          maxWidth: '1100px',
          margin: '0 auto'
        }}>

          <img
            src={logo}
            alt="Sumay"
            style={{ width: '280px', maxWidth: '100%' }}
          />

          <h1>Painel principal</h1>

          <p>
            Empresa: <b>{empresa?.razao_social}</b>
          </p>

          <p>
            Perfil: <b>{perfil}</b>
          </p>

          <h2 style={{ marginTop: '35px' }}>
            Selecione um módulo
          </h2>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '20px',
            marginTop: '20px'
          }}>

            {modulosPermitidos.map(modulo => (
              <button
                key={modulo.id}
                onClick={() => abrirModulo(modulo.id)}
                style={{
                  backgroundColor: '#fff',
                  border: '1px solid #ddd',
                  borderRadius: '12px',
                  padding: '25px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  minHeight: '150px'
                }}
              >
                <div style={{ fontSize: '32px' }}>
                  {modulo.icone}
                </div>

                <h3>{modulo.titulo}</h3>

                <p style={{ color: '#666' }}>
                  {modulo.descricao}
                </p>
              </button>
            ))}

          </div>
        </div>
      </div>
    )
  }

    // MÓDULO ETIQUETAS
  if (moduloAtual === 'etiquetas') {
    return (
      <div style={{
        minHeight: '100vh',
        backgroundColor: '#f4f6f8',
        padding: '14px 18px',
        fontFamily: 'Arial'
      }}>

        <div style={{
          maxWidth: '1050px',
          margin: '0 auto'
        }}>

          <button
            onClick={() => setModuloAtual('inicio')}
            style={estiloBotaoVoltar}
          >
            ← Voltar ao painel
          </button>

          <h1 style={{ margin: '0 0 8px', lineHeight: '1.2' }}>Etiquetas</h1>

          <p style={{ margin: '0 0 12px' }}>
            Bipagem e conferência de notas fiscais.
          </p>

          <div style={{
            backgroundColor: '#fff',
            padding: '18px 22px',
            borderRadius: '12px',
            marginTop: '12px'
          }}>

            <h2 style={{ margin: '0 0 5px', fontSize: '22px' }}>Bipagem da Nota Fiscal</h2>

            <p style={{ margin: '0 0 10px' }}>
              Bipe ou digite a chave de acesso da NF-e.
            </p>

              <input
  type="text"
  value={chaveBipada}
  onChange={(e) => {
    setChaveBipada(
      e.target.value.replace(/\D/g, '').slice(0, 44)
    )
    setErroBipagem('')
    setNotaEncontrada(null)
    setMensagemSalvamento('')
    setVolumesPreview([])
  }}
  onKeyDown={(e) => {
    if (e.key === 'Enter') {
      consultarNota()
    }
  }}
  placeholder="Digite ou bipe a chave de acesso"
  maxLength={44}
  disabled={consultandoNota}
  autoFocus
  style={{
    display: 'block',
    width: '100%',
    maxWidth: '620px',
    margin: '0 auto',
    boxSizing: 'border-box',
    padding: '11px 14px',
    fontSize: '18px',
    textAlign: 'center',
    letterSpacing: '0.4px',
    border: '1px solid #ccc',
    borderRadius: '8px'
  }}
/>

<p style={{ color: '#666', margin: '5px 0 7px', fontSize: '14px' }}>
  {chaveBipada.length}/44 dígitos
</p>

<button
  onClick={consultarNota}
  disabled={consultandoNota}
  style={{
    backgroundColor: '#007bff',
    color: '#fff',
    border: 'none',
    padding: '10px 22px',
    borderRadius: '8px',
    cursor: consultandoNota ? 'wait' : 'pointer',
    fontSize: '15px',
    marginTop: '5px'
  }}
>
  {consultandoNota ? 'Consultando...' : 'Consultar Nota'}
</button>

{erroBipagem && (
  <p style={{
    color: '#dc3545',
    fontWeight: 'bold',
    marginTop: '15px'
  }}>
    {erroBipagem}
  </p>
)}

{notaEncontrada && (
  <div style={{
    marginTop: '14px',
    padding: '14px 18px',
    backgroundColor: '#eaf7ee',
    border: '1px solid #b7dfc2',
    borderRadius: '8px',
    textAlign: 'left'
  }}>
    <h3 style={{ color: '#218838', margin: '0 0 8px' }}>
      Nota encontrada!
    </h3>

    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
      columnGap: '22px',
      rowGap: '3px',
      lineHeight: 1.35
    }}>
      <p style={{ margin: 0 }}><b>Emitente:</b> {notaEncontrada.emitente || 'Não informado'}</p>
      <p style={{ margin: 0 }}><b>NF:</b> {notaEncontrada.numero_nota}</p>
      <p style={{ margin: 0 }}><b>Destinatário:</b> {notaEncontrada.destinatario}</p>
      <p style={{ margin: 0 }}><b>Pedido:</b> {notaEncontrada.numero_pedido || 'Não informado'}</p>
      <p style={{ margin: 0 }}><b>Bairro:</b> {notaEncontrada.bairro}</p>
      <p style={{ margin: 0 }}><b>Cidade:</b> {notaEncontrada.cidade} - {notaEncontrada.uf}</p>
      <p style={{ margin: 0 }}><b>Status:</b> {notaEncontrada.status}</p>
    </div>

    <div style={{
      marginTop: '12px',
      paddingTop: '11px',
      borderTop: '1px solid #c9dfd0'
    }}>
      <h3 style={{ margin: '0 0 10px' }}>Conferência da nota</h3>

      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'end',
        gap: '12px 18px'
      }}>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>
            Transportadora
          </label>
          <input
            type="text"
            value={transportadoraEditada}
            onChange={(e) => {
              setTransportadoraEditada(e.target.value)
              setMensagemSalvamento('')
            }}
            disabled={salvandoNota}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '9px 10px',
              fontSize: '15px',
              border: '1px solid #bbb',
              borderRadius: '7px'
            }}
          />
        </div>

        <div style={{ flex: '0 1 170px' }}>
          <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>
            Quantidade de volumes
          </label>
          <input
            type="number"
            min="1"
            max="999"
            step="1"
            value={volumesEditados}
            onChange={(e) => {
              setVolumesEditados(e.target.value)
              setMensagemSalvamento('')
            }}
            disabled={salvandoNota}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '9px 10px',
              fontSize: '15px',
              border: '1px solid #bbb',
              borderRadius: '7px'
            }}
          />
        </div>
      </div>

      <div style={{
        marginTop: '14px',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '12px',
        flexWrap: 'wrap'
      }}>
        <button
          onClick={salvarAlteracoesNota}
          disabled={salvandoNota}
          style={{
            backgroundColor: '#007bff',
            color: '#fff',
            border: 'none',
            padding: '10px 18px',
            borderRadius: '8px',
            cursor: salvandoNota ? 'wait' : 'pointer',
            fontSize: '15px',
            fontWeight: 'bold'
          }}
        >
          {salvandoNota ? 'Salvando...' : 'Salvar alterações'}
        </button>

        {notaEncontrada && (() => {
          const existemAlteracoesNaoSalvas =
            transportadoraEditada.trim() !== (notaEncontrada.transportadora || '').trim() ||
            !Number.isInteger(Number(volumesEditados)) ||
            Number(volumesEditados) < 1 ||
            Number(volumesEditados) > 999 ||
            Number(volumesEditados) !== Number(notaEncontrada.quantidade_volumes || 1)

          const pdfBloqueado = salvandoNota || existemAlteracoesNaoSalvas || volumesPreview.length === 0

          return (
            <button
              onClick={downloadXMLPDF}
              disabled={pdfBloqueado}
              style={{
                backgroundColor: pdfBloqueado ? '#9ca3af' : '#28a745',
                color: '#fff',
                border: 'none',
                padding: '10px 18px',
                borderRadius: '8px',
                cursor: pdfBloqueado ? 'not-allowed' : 'pointer',
                fontSize: '15px',
                fontWeight: 'bold'
              }}
            >
              Gerar PDF das etiquetas
            </button>
          )
        })()}
      </div>

      {notaEncontrada && (
        <p style={{ textAlign: 'center', fontWeight: 'bold', margin: '8px 0 0' }}>
          {volumesPreview.length} etiqueta(s) pronta(s) para gerar.
        </p>
      )}

      {notaEncontrada && (() => {
        const existemAlteracoesNaoSalvas =
          transportadoraEditada.trim() !== (notaEncontrada.transportadora || '').trim() ||
          !Number.isInteger(Number(volumesEditados)) ||
          Number(volumesEditados) < 1 ||
          Number(volumesEditados) > 999 ||
          Number(volumesEditados) !== Number(notaEncontrada.quantidade_volumes || 1)

        return existemAlteracoesNaoSalvas ? (
          <p style={{ color: '#9a6700', fontSize: '13px', textAlign: 'center', margin: '8px 0 0' }}>
            Salve as alterações de transportadora ou volumes para liberar a geração do PDF.
          </p>
        ) : null
      })()}

      {mensagemSalvamento && (
        <p style={{ color: '#218838', fontWeight: 'bold', marginTop: '12px', textAlign: 'center' }}>
          {mensagemSalvamento}
        </p>
      )}
    </div>
  </div>
)}

          </div>

        </div>
      </div>
    )
  }

  // MÓDULO CADASTRO XML
  if (moduloAtual === 'cadastro') {
    return (
      <div style={{
        minHeight: '100vh',
        backgroundColor: '#f4f6f8',
        padding: '30px',
        fontFamily: 'Arial'
      }}>

        <div style={{
          width: '100%',
          maxWidth: '1000px',
          margin: '0 auto'
        }}>
          <div style={{ textAlign: 'left' }}>
            <button
              onClick={() => setModuloAtual('inicio')}
              style={estiloBotaoVoltar}
            >
              ← Voltar ao painel
            </button>
          </div>

          <h1 style={{ textAlign: 'center', marginTop: '28px', marginBottom: '8px' }}>
            Cadastro XML
          </h1>

          <p style={{ textAlign: 'center', marginTop: 0 }}>
            Importe uma ou várias notas fiscais. Arquivos que não sejam XML serão ignorados.
          </p>

          <div
          {...getXMLRootProps()}
          style={{
            width: '100%',
            maxWidth: '850px',
            boxSizing: 'border-box',
            margin: '30px auto 0',
            padding: '45px 25px',
            border: '2px dashed #007bff',
            borderRadius: '12px',
            backgroundColor: '#fff',
            textAlign: 'center',
            cursor: importandoXML ? 'wait' : 'pointer',
            opacity: importandoXML ? 0.65 : 1
          }}
        >
          <input {...getXMLInputProps()} disabled={importandoXML} />
          <div style={{ fontSize: '38px', marginBottom: '10px' }}>📄</div>
          <h3>
            {isXMLDragActive
              ? 'Solte os arquivos aqui'
              : 'Arraste os XMLs ou arquivos ZIP para cá'}
          </h3>
          <p style={{ color: '#666' }}>
            Ou clique para selecionar vários arquivos XML e ZIP.
          </p>
          <p style={{ color: '#666', fontSize: '14px' }}>
            Dentro dos ZIPs, somente arquivos com extensão .xml serão processados.
          </p>
        </div>

        {importandoXML && (
          <p style={{ marginTop: '20px', fontWeight: 'bold', textAlign: 'center' }}>
            Processando arquivos e cadastrando notas. Aguarde...
          </p>
        )}

        {resultadoImportacao && (
          <div style={{
            width: '100%',
            maxWidth: '850px',
            boxSizing: 'border-box',
            margin: '25px auto 0',
            padding: '22px',
            backgroundColor: '#fff',
            border: '1px solid #ddd',
            borderRadius: '12px',
            textAlign: 'left'
          }}>
            <h2 style={{ marginTop: 0 }}>Resultado da importação</h2>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: '12px'
            }}>
              <div><b style={{ color: '#218838', fontSize: '24px' }}>{resultadoImportacao.cadastradas}</b><br />Notas cadastradas</div>
              <div><b style={{ color: '#b7791f', fontSize: '24px' }}>{resultadoImportacao.duplicadas}</b><br />Duplicadas</div>
              <div><b style={{ color: '#dc3545', fontSize: '24px' }}>{resultadoImportacao.invalidas}</b><br />XMLs inválidos</div>
              <div><b style={{ fontSize: '24px' }}>{resultadoImportacao.ignoradas}</b><br />Arquivos ignorados</div>
            </div>

            {resultadoImportacao.erros.length > 0 && (
              <div style={{ marginTop: '20px' }}>
                <h3>Observações</h3>
                <ul>
                  {resultadoImportacao.erros.map((mensagem, indice) => (
                    <li key={indice} style={{ marginBottom: '7px' }}>{mensagem}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        </div>
      </div>
    )
  }

  // MÓDULO USUÁRIOS
  if (moduloAtual === 'usuarios') {
    return (
      <div style={{
        minHeight: '100vh',
        backgroundColor: '#f4f6f8',
        padding: '30px',
        fontFamily: 'Arial'
      }}>

        <button
          onClick={() => setModuloAtual('inicio')}
          style={estiloBotaoVoltar}
        >
          ← Voltar ao painel
        </button>

        <h1>Usuários</h1>

        <p>
          Gerenciamento de usuários e permissões.
        </p>

        <p>
          Este módulo será implementado posteriormente.
        </p>

      </div>
    )
  }

  return (
  <div
    style={{
      minHeight: '100vh',
      backgroundColor: '#f4f6f8',
      padding: '5px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      fontFamily: 'Arial'
    }}
  >
    <div
      style={{
        width: '100%',
        maxWidth: '1200px',
        textAlign: 'left',
        marginBottom: '10px'
      }}
    >
      <button
        onClick={() => setModuloAtual('inicio')}
        style={estiloBotaoVoltar}
      >
        ← Voltar ao painel
      </button>
    </div>

    <div
      style={{
        maxWidth: '1200px',
        margin: '0 auto',
        paddingTop: '0px',
        textAlign: 'center'
      }}
    >
        <img
          src={logo}
          alt="Logo"
          style={{
            width: '500px',
            maxWidth: '100%',
            marginTop: '0px',
            marginBottom: '5px'
          }}
        />

        <h1
          style={{
            marginTop: '0px',
            marginBottom: '5px',
            fontSize: '24px'
          }}
>
  Seja bem-vindo(a).
</h1>

        <p
        style={{
           marginTop: '0px',
           marginBottom: '10px'
          }}
>
      Escolha seus arquivos e baixe em PDF
      prontos para impressora térmica.
        </p>
        <div
  style={{
    marginBottom: '30px'
  }}
>

  <h3
  style={{
    marginTop: '5px',
    marginBottom: '5px'
  }}
>
  Tipo de Etiqueta
</h3>

  <select
    value={tipoEtiqueta}
  onChange={(e) => {

    const novoTipo =
      e.target.value

    setTipoEtiqueta(
      novoTipo
    )

    setLabels([])

    setDadosXML(null)

    setVolumesPreview([])

    setTransportadoraEditada('')

    setVolumesEditados('')
  }}
    style={{
      padding: '5px',
      fontSize: '16px'
    }}
  >

    <option value="xml">
      Etiqueta de volumes de Nota Fiscal
    </option>

    <option value="zpl">
      Etiqueta Shopee (ZPL/TXT)
    </option>

  </select>

</div>

<div
  {...getRootProps()}
          style={{
            border: '2px dashed #007bff',
            padding: '40px',
            borderRadius: '12px',
            backgroundColor: '#fff',
            cursor: 'pointer',
            marginTop: '30px'
          }}
        >

          <input {...getInputProps()} />

          <p>
            Arraste ou clique para subir seus arquivos TXT, ZPL, XML ou ZIP aqui
          </p>

          <p>
            Máximo: 10 arquivos
          </p>

        </div>

        {
  dadosXML && (

    <div
      style={{
        backgroundColor: '#fff',
        padding: '20px',
        borderRadius: '12px',
        marginTop: '30px',
        marginBottom: '30px'
      }}
    >

      <h3
  style={{
    fontSize: '32px',
    marginBottom: '30px'
  }}
>
  Conferência da Etiqueta
</h3>

      <div
  style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '15px',
    marginBottom: '20px',
    fontSize: '22px'
  }}


  
>

  <b>Transportadora:</b>

  <input
    type="text"
    value={transportadoraEditada}
    onChange={(e) =>
      setTransportadoraEditada(
        e.target.value
      )
    }
    style={{
      width: '400px',
      fontSize: '18px',
      padding: '8px'
    }}
  />

</div>

      <div
  style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '15px',
    marginBottom: '25px',
    fontSize: '22px'
  }}
>

  <b>Quantidade de Volumes:</b>

  <input
    type="number"
    value={volumesEditados}
    onChange={(e) =>
      setVolumesEditados(
        e.target.value
      )
    }
    style={{
      width: '120px',
      fontSize: '18px',
      padding: '8px'
    }}
  />

</div>

    <button
    onClick={atualizarEtiqueta}
    style={{
      backgroundColor: '#007bff',
      color: '#fff',
      border: 'none',
      padding: '12px 30px',
      borderRadius: '8px',
      cursor: 'pointer',
      fontSize: '18px',
      fontWeight: 'bold'
    }}
  >
    Atualizar Etiqueta
  </button>
    </div>
)
}

{
  volumesPreview.length > 0 && (

    <div
      style={{
        marginTop: '20px',
        textAlign: 'center'
      }}
    >

      <button
        onClick={downloadXMLPDF}
        style={{
          backgroundColor: '#28a745',
          color: '#fff',
          border: 'none',
          padding: '12px 25px',
          borderRadius: '8px',
          cursor: 'pointer',
          fontSize: '16px',
          fontWeight: 'bold'
        }}
      >
        Baixar PDF das Etiquetas
      </button>

    </div>
  )
}

        {
  volumesPreview.length > 0 && (

    <>
      {volumesPreview.map((volume) => (

    <div
  key={volume.volumeAtual}
  style={{
    width: '600px',
    minHeight: '260px',
    backgroundColor: '#fff',
    padding: '20px',
    borderRadius: '12px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
    color: '#000',
    fontSize: '14px',
    textAlign: 'left',
    marginTop: '60px',
    marginBottom: '30px'
  }}
>
        <div
          style={{
            textAlign: 'center',
            fontWeight: 'bold',
            fontSize: '20px',
            borderBottom: '1px solid #000',
            paddingBottom: '5px'
          }}
          >
            {volume.emitente}
        </div>

        <div
        style={{
          marginTop: '8px',
          fontSize: '17px'
          }}
>
        <b>DESTINATÁRIO:</b><br />
{volume.destinatario}
        </div>

        <div
        style={{
          marginTop: '8px',
          fontSize: '16px'
          }}
>
        <b>BAIRRO:</b> {volume.bairro}
        </div>

        <div
        style={{
          fontSize: '16px'
        }}
>
        <b>CIDADE:</b> {volume.cidade} - {volume.uf}
        </div>

        <div
        style={{
          marginTop: '8px',
          fontSize: '16px'
          }}
>
          <b>TRANSPORTADORA:</b><br />
          {volume.transportadora}
          </div>

        <div
          style={{
            display: 'flex',
            marginTop: '10px',
            borderTop: '1px solid #000',
            borderBottom: '1px solid #000'
          }}
        >

          <div
            style={{
              flex: 1,
              padding: '10px'
            }}
          >
            <div
  style={{
    fontWeight: 'bold',
    fontSize: '20px',
    display: 'flex',
    gap: '70px'
  }}
>
  <span>
    PEDIDO: {dadosXML.pedido}
  </span>

  <span>
    NOTA FISCAL: {dadosXML.nota}
  </span>
</div>
          </div>

          <div
            style={{
              width: '220px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderLeft: '1px solid #000'
            }}
          >
            <div
              style={{
                fontSize: '34px',
                fontWeight: 'bold',
                lineHeight: '1'
              }}
            >
              VOL. {String(volume.volumeAtual).padStart(2, '0')}/{String(volume.volumes).padStart(2, '0')}
            </div>
          </div>

        </div>

        <div
          style={{
            textAlign: 'center',
            fontWeight: 'bold',
            fontSize: '20px',
            marginTop: '8px'
          }}
        >
          FAVOR CONFERIR A MERCADORIA
          NO ATO DA ENTREGA
        </div>

      </div>

  ))}

</>

)
}



        {loading && (

          <p
            style={{
              marginTop: '20px'
            }}
          >
            Gerando etiquetas...
          </p>

        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '20px',
            marginTop: '40px'
          }}
        >

          {labels.map((label, index) => (

            <div
              key={label.id}
  style={{
    backgroundColor: '#fff',
    padding: '20px',
    borderRadius: '12px',
    boxShadow:
      '0 2px 8px rgba(0,0,0,0.1)',

    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center'
              }}
            >

              <p>{label.name}</p>

              <img
                src={label.image}
                alt="Etiqueta"
                style={{
                  width: '280px',
    border: '1px solid #ddd',
    borderRadius: '8px'
                }}
              />

              <button
                onClick={() =>
                  downloadPDF(
                    label.image,
                    label.name
                  )
                }
                style={{
                  marginTop: '15px',
                  backgroundColor: '#28a745',
                  color: '#fff',
                  border: 'none',
                  padding: '12px 20px',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
              >
                Baixar PDF
              </button>

            </div>

          ))}

        </div>

      </div>
    </div>
  )
}
const estiloBotaoVoltar = {
  padding: '10px 18px',
  backgroundColor: '#007bff',
  color: '#fff',
  border: 'none',
  borderRadius: '8px',
  cursor: 'pointer',
  fontSize: '15px',
  fontWeight: 'bold',
  marginBottom: '20px'
}
export default App