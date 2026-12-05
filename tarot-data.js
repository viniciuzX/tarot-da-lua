// Tarot da Lua — baralho Rider-Waite (78 cartas)
// Dados reconstruídos do zero. Interpretações genéricas, para fins de
// entretenimento e reflexão — o tarot não é uma ciência.
'use strict';

const MAJORS = [
  { n: 0,  name: 'O Louco',        roman: '0',   symbol: '✦', keywords: 'novos começos · liberdade · confiança', upright: 'Um novo ciclo se abre. Confie no primeiro passo, mesmo sem ver o caminho inteiro.', reversed: 'Impulso sem direção. Antes de saltar, olhe onde vai pisar.' },
  { n: 1,  name: 'O Mago',         roman: 'I',   symbol: '✧', keywords: 'vontade · criação · habilidade', upright: 'Você tem as ferramentas e a vontade. É hora de transformar ideia em ação.', reversed: 'Talento disperso ou usado no momento errado. Reúna foco antes de agir.' },
  { n: 2,  name: 'A Sacerdotisa',  roman: 'II',  symbol: '☽', keywords: 'intuição · mistério · escuta interior', upright: 'A resposta já está em você. Silencie o ruído e escute a intuição.', reversed: 'Você está ignorando um sinal interno. Pare de buscar fora o que está dentro.' },
  { n: 3,  name: 'A Imperatriz',   roman: 'III', symbol: '❀', keywords: 'abundância · cuidado · criação', upright: 'Tempo de florescer. Cuide do que está crescendo, em você e ao redor.', reversed: 'Cuidado em excesso ou em falta. Volte a nutrir a si mesmo primeiro.' },
  { n: 4,  name: 'O Imperador',    roman: 'IV',  symbol: '♛', keywords: 'estrutura · autoridade · limites', upright: 'Ordem e firmeza trazem resultado. Assuma o comando com responsabilidade.', reversed: 'Rigidez ou falta de limites. Autoridade sem escuta vira controle.' },
  { n: 5,  name: 'O Hierofante',   roman: 'V',   symbol: '✝', keywords: 'tradição · ensinamento · valores', upright: 'Busque orientação em quem já trilhou esse caminho. Tradição pode ser apoio.', reversed: 'É hora de questionar a regra. Nem todo conselho antigo serve para você.' },
  { n: 6,  name: 'Os Enamorados',  roman: 'VI',  symbol: '♥', keywords: 'escolha · amor · alinhamento', upright: 'Uma escolha pede alinhamento entre coração e razão. Escolha o que é verdadeiro para você.', reversed: 'Dúvida ou desalinhamento. Não decida para agradar os outros.' },
  { n: 7,  name: 'O Carro',        roman: 'VII', symbol: '➤', keywords: 'vitória · direção · determinação', upright: 'Movimento com direção. Segure as rédeas e avance com determinação.', reversed: 'Força sem direção. Ajuste o rumo antes de acelerar.' },
  { n: 8,  name: 'A Força',        roman: 'VIII',symbol: '🦁', keywords: 'coragem · paciência · força interior', upright: 'A força aqui é gentil: paciência e coragem vencem a pressa.', reversed: 'Medo tomando o lugar da coragem. Respire e recupere sua força aos poucos.' },
  { n: 9,  name: 'O Eremita',      roman: 'IX',  symbol: '🏮', keywords: 'introspecção · sabedoria · pausa', upright: 'Um tempo de recolhimento traz clareza. A luz está no seu próprio caminho.', reversed: 'Isolamento demais. A pausa é boa, mas não se esconda da vida.' },
  { n: 10, name: 'A Roda da Fortuna', roman: 'X', symbol: '☸', keywords: 'ciclos · mudança · destino', upright: 'A roda está girando. O que parecia parado começa a se mover.', reversed: 'Resistência à mudança. O ciclo só vira quando você solta o controle.' },
  { n: 11, name: 'A Justiça',      roman: 'XI',  symbol: '⚖', keywords: 'equilíbrio · verdade · consequência', upright: 'Pese os dois lados com honestidade. A decisão justa traz paz.', reversed: 'Injustiça percebida ou decisão adiada. Olhe os fatos sem filtro.' },
  { n: 12, name: 'O Enforcado',    roman: 'XII', symbol: '⟡', keywords: 'pausa · novo olhar · entrega', upright: 'Parar também é um movimento. Olhe de outro ângulo e a resposta muda.', reversed: 'Sacrifício sem sentido ou estagnação. O que você está esperando para soltar?' },
  { n: 13, name: 'A Morte',        roman: 'XIII',symbol: '🥀', keywords: 'transformação · fim · recomeço', upright: 'Um ciclo se encerra para outro nascer. Transformação, não fim.', reversed: 'Medo de deixar ir. Segurar o que acabou só prolonga a dor.' },
  { n: 14, name: 'A Temperança',   roman: 'XIV', symbol: '⚗', keywords: 'equilíbrio · paciência · alquimia', upright: 'Misture com calma: o meio-termo é o caminho. Paciência agora.', reversed: 'Excesso ou falta. Volte ao equilíbrio antes de decidir.' },
  { n: 15, name: 'O Diabo',        roman: 'XV',  symbol: '⛓', keywords: 'desejo · apego · sombra', upright: 'Um apego está pesando. Reconhecer a corrente é o primeiro passo para soltá-la.', reversed: 'Você está se libertando de um padrão. Continue soltando, aos poucos.' },
  { n: 16, name: 'A Torre',        roman: 'XVI', symbol: '⚡', keywords: 'ruptura · revelação · reconstrução', upright: 'Algo precisa cair para algo verdadeiro subir. A ruptura abre espaço.', reversed: 'Uma mudança adiada. Melhor encarar agora do que deixar ruir depois.' },
  { n: 17, name: 'A Estrela',      roman: 'XVII',symbol: '★', keywords: 'esperança · inspiração · cura', upright: 'Esperança renovada. Siga a estrela: o caminho está se clareando.', reversed: 'Esperança abalada. Cuide de você antes de tentar iluminar os outros.' },
  { n: 18, name: 'A Lua',          roman: 'XVIII',symbol: '☾', keywords: 'ilusão · emoção · inconsciente', upright: 'Nem tudo é o que parece. Confie na intuição e vá com calma na névoa.', reversed: 'A névoa está baixando. Uma verdade começa a aparecer.' },
  { n: 19, name: 'O Sol',          roman: 'XIX', symbol: '☀', keywords: 'alegria · clareza · vitalidade', upright: 'Luz e clareza. Um tempo de alegria e verdade chegando.', reversed: 'Alegria adiada, mas não perdida. O sol continua aí, atrás das nuvens.' },
  { n: 20, name: 'O Julgamento',   roman: 'XX',  symbol: '♪', keywords: 'despertar · chamado · recomeço', upright: 'Um chamado para recomeçar com consciência. Perdoe e siga mais leve.', reversed: 'Autocrítica pesada. Você já aprendeu a lição — é hora de seguir.' },
  { n: 21, name: 'O Mundo',        roman: 'XXI', symbol: '◍', keywords: 'conclusão · realização · integração', upright: 'Um ciclo se completa. Celebre o caminho e o que você construiu.', reversed: 'Falta um último passo. Não pare tão perto da linha de chegada.' },
];

const SUITS = {
  Copas:   { symbol: '♥', element: 'Água',  theme: 'emoções, amor e relações' },
  Espadas: { symbol: '♠', element: 'Ar',    theme: 'mente, decisões e desafios' },
  Ouros:   { symbol: '♦', element: 'Terra', theme: 'matéria, trabalho e segurança' },
  Paus:    { symbol: '♣', element: 'Fogo',  theme: 'criação, desejo e movimento' },
};

const RANKS = [
  { rank: 'Ás',        n: 1,  base: 'Início puro, potencial e semente de algo novo.' },
  { rank: 'Dois',      n: 2,  base: 'Escolha, parceria e equilíbrio entre dois lados.' },
  { rank: 'Três',      n: 3,  base: 'Crescimento inicial, colaboração e primeiros frutos.' },
  { rank: 'Quatro',    n: 4,  base: 'Estabilidade, pausa e necessidade de olhar para dentro.' },
  { rank: 'Cinco',     n: 5,  base: 'Conflito, perda ou tensão que pede ajuste.' },
  { rank: 'Seis',      n: 6,  base: 'Harmonia após a tensão, generosidade e troca.' },
  { rank: 'Sete',      n: 7,  base: 'Avaliação, estratégia e paciência antes do próximo passo.' },
  { rank: 'Oito',      n: 8,  base: 'Movimento, progresso e domínio do que se aprende.' },
  { rank: 'Nove',      n: 9,  base: 'Quase lá: persistência e o último esforço.' },
  { rank: 'Dez',       n: 10, base: 'Conclusão de um ciclo no naipe — colheita ou sobrecarga.' },
  { rank: 'Valete',    n: 11, base: 'Mensageiro: curiosidade, aprendizado e novidade.' },
  { rank: 'Cavaleiro', n: 12, base: 'Ação e impulso: avançar com energia e foco.' },
  { rank: 'Rainha',    n: 13, base: 'Maturidade receptiva: cuidado, intuição e domínio interno.' },
  { rank: 'Rei',       n: 14, base: 'Maturidade ativa: liderança, domínio e realização.' },
];

function buildDeck() {
  const deck = [];
  for (const m of MAJORS) {
    deck.push({
      id: `maior-${m.n}`, arcana: 'maior', name: m.name, roman: m.roman,
      suit: null, symbol: m.symbol, keywords: m.keywords,
      upright: m.upright, reversed: m.reversed,
    });
  }
  for (const [suit, s] of Object.entries(SUITS)) {
    for (const r of RANKS) {
      deck.push({
        id: `menor-${suit.toLowerCase()}-${r.n}`, arcana: 'menor',
        name: `${r.rank} de ${suit}`, roman: String(r.n), suit,
        symbol: s.symbol, keywords: `${s.theme} · ${r.rank.toLowerCase()}`,
        upright: `${r.base} No tema de ${s.theme}, essa carta fala de um movimento concreto e presente.`,
        reversed: `${r.base} Invertida, pede revisão: algo em ${s.theme} está pedindo atenção e ajuste antes de avançar.`,
      });
    }
  }
  return deck; // 22 + 56 = 78
}

function drawCards(deck, count) {
  const pool = [...deck];
  const out = [];
  for (let i = 0; i < count && pool.length; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    const card = pool.splice(idx, 1)[0];
    const inverted = Math.random() < 0.3;
    out.push({ ...card, inverted, meaning: inverted ? card.reversed : card.upright });
  }
  return out;
}

module.exports = { MAJORS, SUITS, RANKS, buildDeck, drawCards };
