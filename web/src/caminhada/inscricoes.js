// Inscrições: candidatos simulados (moradores de Taubaté) que chegam ao longo do período de inscrições
// numa curva em U (muita procura na abertura e na última semana), cancelamentos, e validação do formulário
// do jogador (apenas Taubaté, idade mínima, regulamento).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOMES = ['Ana', 'Maria', 'Juliana', 'Fernanda', 'Patrícia', 'Aline', 'Camila', 'Bruna', 'Letícia', 'Beatriz', 'Larissa',
  'Mariana', 'Gabriela', 'Vanessa', 'Renata', 'Cristina', 'Sandra', 'Luciana', 'Tatiane', 'Débora', 'Rosana', 'Helena', 'Sofia',
  'Alice', 'Laura', 'Isabela', 'Lívia', 'Clara', 'Cecília', 'Regina', 'Marta', 'Simone', 'Elaine', 'Daniela', 'Priscila', 'Natália',
  'José', 'João', 'Antônio', 'Carlos', 'Paulo', 'Pedro', 'Lucas', 'Luiz', 'Marcos', 'Gabriel', 'Rafael', 'Daniel', 'Marcelo',
  'Bruno', 'Eduardo', 'Felipe', 'Rodrigo', 'Gustavo', 'Thiago', 'Leonardo', 'André', 'Fábio', 'Ricardo', 'Sérgio', 'Diego',
  'Matheus', 'Vinícius', 'Henrique', 'Murilo', 'Caio', 'Renato', 'Roberto', 'Wagner', 'Benedito', 'Sebastião', 'Davi', 'Arthur',
  'Miguel', 'Heitor', 'Samuel', 'Otávio', 'Igor', 'Júlio', 'Valdir', 'Edson', 'Cláudio', 'Mário', 'Geraldo', 'Adriana', 'Rita',
  'Fátima', 'Aparecida', 'Vera', 'Lúcia', 'Silvana', 'Kátia', 'Joana', 'Yasmin', 'Raquel', 'Tereza', 'Rosa', 'Jéssica', 'Thaís'];
const SOBRENOMES = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Rodrigues', 'Ferreira', 'Alves', 'Pereira', 'Lima', 'Gomes', 'Costa',
  'Ribeiro', 'Martins', 'Carvalho', 'Almeida', 'Lopes', 'Soares', 'Fernandes', 'Vieira', 'Barbosa', 'Rocha', 'Dias', 'Nascimento',
  'Andrade', 'Moreira', 'Nunes', 'Marques', 'Machado', 'Mendes', 'Freitas', 'Cardoso', 'Ramos', 'Gonçalves', 'Santana', 'Teixeira',
  'Moura', 'Cunha', 'Prado', 'Monteiro', 'Toledo', 'Ortiz', 'Siqueira', 'Bueno', 'Leite', 'Camargo', 'Castro', 'Pinto', 'Faria',
  'Moraes', 'Batista', 'Godoy', 'Queiroz', 'Rezende', 'Galvão', 'Pires', 'Brito', 'Azevedo', 'Viana', 'Coelho', 'Peixoto'];
export const CAMISETAS = ['PP', 'P', 'M', 'G', 'GG', 'XG'];

// curva acumulada da procura: pico na abertura, fluxo constante e corrida da última semana
export const curva = (x) => { x = Math.min(1, Math.max(0, x)); return 0.32 * (1 - Math.pow(1 - x, 5)) + 0.42 * x + 0.26 * Math.pow(x, 5); };
function inversa(y) {
  let a = 0, b = 1;
  for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (curva(m) < y) a = m; else b = m; }
  return (a + b) / 2;
}

export const BASE_PROCURA = 2600; // inscrições esperadas com divulgação normal
export const DIVULGACAO = { baixa: 0.55, normal: 1, alta: 1.45 };

// candidato de índice i (determinístico pela semente do evento)
export function candidato(i, semente, bairros) {
  const R = rng(semente * 100003 + i * 7919 + 17);
  const nome = `${NOMES[Math.floor(R() * NOMES.length)]} ${SOBRENOMES[Math.floor(R() * SOBRENOMES.length)]}` +
    (R() < 0.4 ? ` ${SOBRENOMES[Math.floor(R() * SOBRENOMES.length)]}` : '');
  // idade: maioria entre 25 e 60 anos (16 a 78)
  const u = (R() + R() + R()) / 3;
  const idade = Math.round(16 + u * 62);
  // bairros com peso (alguns bairros mais populosos/ativos)
  const bi = Math.floor(Math.pow(R(), 1.25) * bairros.length);
  const bairro = bairros[(bi * 37 + Math.floor(semente)) % bairros.length];
  const treino = R(); // 0 sedentário .. 1 muito preparado
  const preparo = Math.min(1, Math.max(0.05, 0.25 + 0.6 * treino - Math.max(0, idade - 55) * 0.012));
  const camiseta = CAMISETAS[Math.min(5, Math.floor((R() + R()) * 3))];
  const medicacao = R() < 0.18; // usa medicação contínua (leva na mochila)
  return { idx: i, nome, idade, bairro, preparo: Math.round(preparo * 100) / 100, camiseta, medicacao,
    cancela: R() < 0.035 ? 1 + R() * 9 : 0, falta: R(), semente: R() };
}

// esperado até o instante t (com o limite de vagas aplicado por quem chama)
export function esperadas(cfg, t) {
  if (t <= cfg.inscAbre) return 0;
  const x = (Math.min(t, cfg.inscFecha) - cfg.inscAbre) / (cfg.inscFecha - cfg.inscAbre);
  return BASE_PROCURA * (DIVULGACAO[cfg.divulgacao] || 1) * curva(x);
}

// instante em que a k-ésima inscrição chega (inversa da curva)
export function instante(cfg, k) {
  const tot = BASE_PROCURA * (DIVULGACAO[cfg.divulgacao] || 1);
  const y = Math.min(0.999999, k / tot);
  return cfg.inscAbre + inversa(y) * (cfg.inscFecha - cfg.inscAbre);
}

// --------------------------------------------------------------------- formulário do jogador
export const CEP_TAUBATE = [12000, 12119]; // faixa de CEP de Taubaté (12000-000 a 12119-999)

export function validarFormulario(f, ctx) {
  const erros = {};
  const nome = (f.nome || '').trim();
  if (nome.length < 3) erros.nome = 'Informe seu nome (ou apelido) com pelo menos 3 letras.';
  const idade = Number(f.idade);
  if (!Number.isFinite(idade) || idade < 1) erros.idade = 'Informe sua idade.';
  else if (idade < 16) erros.idade = 'A idade mínima para a caminhada de 50 km é 16 anos.';
  else if (idade > 99) erros.idade = 'Confira a idade informada.';
  else if (idade < 18 && !f.autorizacao) erros.autorizacao = 'Menores de 18 anos precisam da autorização de um responsável.';
  if (f.cidade !== 'Taubaté') erros.cidade = 'As inscrições são apenas para moradores de Taubaté.';
  else if (!f.bairro || !ctx.bairros.includes(f.bairro)) erros.bairro = 'Escolha o seu bairro em Taubaté.';
  if (f.cep) {
    const d = String(f.cep).replace(/\D/g, '');
    const n = Number(d.slice(0, 5));
    if (d.length !== 8) erros.cep = 'O CEP tem 8 dígitos (ex.: 12010-000).';
    else if (n < CEP_TAUBATE[0] || n > CEP_TAUBATE[1]) erros.cep = 'Este CEP não é de Taubaté (12000-000 a 12119-999).';
  }
  if (!f.regulamento) erros.regulamento = 'É preciso aceitar o regulamento.';
  if (!f.saude) erros.saude = 'Confirme que treinou e está em condições de caminhar.';
  if (ctx.fase !== 'inscricoes') erros.geral = ctx.fase === 'pre' ? 'As inscrições ainda não abriram.' : 'As inscrições estão encerradas.';
  else if (ctx.vagasRestantes <= 0) erros.geral = 'As vagas estão esgotadas.';
  else if (ctx.jaInscrito) erros.geral = 'Você já está inscrito.';
  return erros;
}
