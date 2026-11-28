const INDISPONIVEL = 'Consulta indisponível: não há fonte pública e legítima configurada para este tipo de dado. A integração anterior com um fornecedor externo foi removida.';

function somenteDigitos(valor) {
  return String(valor || '').replace(/\D/g, '');
}

async function fazerConsultaAPI() {
  const err = new Error(INDISPONIVEL);
  err.status = 501;
  throw err;
}

function extrairDadosEstruturados(resultado) {
  const dados = {};
  String(resultado || '').split('\n').forEach(linha => {
    if (linha.includes('•')) {
      const partes = linha.split(':');
      if (partes.length > 1) {
        const chave = partes[0].replace('•', '').trim();
        const valor = partes.slice(1).join(':').trim();
        if (chave && valor) dados[chave] = valor;
      }
    }
  });
  return dados;
}

function consultaCPF(tipo) {
  return async (cpf) => {
    if (somenteDigitos(cpf).length !== 11) throw new Error('CPF deve conter exatamente 11 dígitos');
    return fazerConsultaAPI(tipo);
  };
}

function consultaCNPJ(tipo) {
  return async (cnpj) => {
    if (somenteDigitos(cnpj).length !== 14) throw new Error('CNPJ deve conter exatamente 14 dígitos');
    return fazerConsultaAPI(tipo);
  };
}

function consultaNome(tipo) {
  return async (nome) => {
    if (String(nome || '').trim().length < 3) throw new Error('O nome deve conter pelo menos 3 caracteres');
    return fazerConsultaAPI(tipo);
  };
}

async function Extracao() {
  throw new Error(INDISPONIVEL);
}

async function Telefone(telefone) {
  const limpo = somenteDigitos(telefone);
  if (limpo.length < 10 || limpo.length > 11) throw new Error('O telefone deve conter 10 ou 11 dígitos');
  return fazerConsultaAPI('telefone');
}

async function Placa(placa) {
  if (String(placa || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').length !== 7) throw new Error('A placa deve ter 7 caracteres');
  return fazerConsultaAPI('placa');
}

async function Chassi(chassi) {
  if (String(chassi || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').length !== 17) throw new Error('O chassi deve conter 17 caracteres');
  return fazerConsultaAPI('chassi');
}

async function CEP(cep) {
  if (somenteDigitos(cep).length !== 8) throw new Error('CEP deve conter exatamente 8 dígitos');
  return fazerConsultaAPI('cep');
}

async function Email(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim().toLowerCase())) throw new Error('Email inválido');
  return fazerConsultaAPI('email');
}

async function Titulo(titulo) {
  if (somenteDigitos(titulo).length !== 12) throw new Error('Título de eleitor deve conter 12 dígitos');
  return fazerConsultaAPI('titulo');
}

module.exports = {
  Extracao,
  extrairDadosEstruturados,
  CPF: consultaCPF('cpf'),
  Vizinhos: consultaCPF('vizinhos'),
  Proprietario: consultaCPF('proprietario'),
  Empregos: consultaCPF('empregos'),
  Vacinas: consultaCPF('vacinas'),
  Beneficios: consultaCPF('beneficios'),
  Internet: consultaCPF('internet'),
  Parentes: consultaCPF('parentes'),
  Enderecos: consultaCPF('enderecos'),
  Obito: consultaCPF('obito'),
  Score: consultaCPF('score'),
  Compras: consultaCPF('compras'),
  CNH: consultaCPF('cnh'),
  Nome: consultaNome('nome'),
  Pai: consultaNome('pai'),
  Mae: consultaNome('mae'),
  Telefone,
  Placa,
  Chassi,
  CNPJ: consultaCNPJ('cnpj'),
  Funcionarios: consultaCNPJ('funcionarios'),
  CEP,
  Email,
  Titulo
};
