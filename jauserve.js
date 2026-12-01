// jauserve.js - Jaú Serve (HTML do site, Salesforce Commerce).
// O site só devolve produtos depois que uma LOJA é escolhida na sessão. Este coletor:
//  1. guarda os cookies da sessão (o axios sozinho não guarda);
//  2. escolhe a loja de Leme (Loja 27, Av. 7 de Setembro, 214) tentando os endereços usados pelo site;
//  3. só então busca os produtos (com foto, link e preço da loja de Leme).
// Se o site mudar e nenhuma tentativa funcionar, o log mostra "NÃO FOI POSSÍVEL ESCOLHER A LOJA" e o index.js
// mantém os preços anteriores. Para corrigir sem mexer no código, defina no GitHub (Settings → Secrets → Actions)
// o segredo JAU_LOJA_URL com o endereço que o site chama ao escolher a loja (veja o README).
const axios = require('axios');
const cheerio = require('cheerio');

const BASE_PIPELINE = 'https://www.jauserve.com.br/on/demandware.store/Sites-JauServe-Site/pt_BR';
const LOJA_LEME = { id: '27', cep: '13615060', lat: -22.17951, lng: -47.38262 };

const client = axios.create({
  baseURL: BASE_PIPELINE,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    'Referer': 'https://www.jauserve.com.br/'
  },
  timeout: 20000,
  maxRedirects: 5,
  validateStatus: s => s >= 200 && s < 400,
});

// ---- cookies da sessão (dwsid, dwanonymous_*, etc.) ----
const cookies = new Map();
client.interceptors.request.use(cfg => {
  if (cookies.size) cfg.headers.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  return cfg;
});
client.interceptors.response.use(res => {
  const sc = res.headers['set-cookie'];
  if (sc) for (const c of sc) {
    const [par] = c.split(';');
    const i = par.indexOf('=');
    if (i > 0) cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
  }
  return res;
});

// Endereços que o site pode usar para escolher a loja. O primeiro que fizer a busca devolver produtos é o usado.
function tentativasDeLoja() {
  const { id, cep, lat, lng } = LOJA_LEME;
  const lista = [];
  if (process.env.JAU_LOJA_URL) lista.push({ metodo: 'get', url: process.env.JAU_LOJA_URL.replace('{id}', id).replace('{cep}', cep) });
  for (const ctrl of ['Delivery-SelectStore', 'Delivery-SetStore', 'Delivery-SelectPickupStore', 'Delivery-SetPickupStore',
                      'Delivery-ChooseStore', 'Stores-SelectStore', 'Stores-SetStore', 'Stores-SetPreferredStore', 'Store-SelectStore']) {
    for (const campo of ['storeId', 'storeID', 'store', 'id']) {
      lista.push({ metodo: 'get', url: `/${ctrl}?${campo}=${id}` });
      lista.push({ metodo: 'post', url: `/${ctrl}`, dados: { [campo]: id, postalCode: cep } });
    }
  }
  for (const ctrl of ['Delivery-SetPostalCode', 'Delivery-CheckPostalCode', 'Delivery-SetZipCode', 'Delivery-Submit', 'Delivery-Select']) {
    for (const campo of ['postalCode', 'zipCode', 'cep']) {
      lista.push({ metodo: 'post', url: `/${ctrl}`, dados: { [campo]: cep, storeId: id, deliveryType: 'pickup', lat, lng } });
    }
  }
  return lista;
}

async function contarProdutosTeste() {
  try {
    const r = await client.get('/Search-UpdateGrid', { params: { q: 'arroz', start: 0, sz: 12, pmin: '0.01' } });
    return extrairProdutosDoHtml(r.data).length;
  } catch (_) { return 0; }
}

async function escolherLoja() {
  try { await client.get('https://www.jauserve.com.br/'); } catch (_) {} // abre a sessão
  if (await contarProdutosTeste() > 0) { console.log('[Jaú Serve] A busca já devolve produtos sem escolher loja.'); return true; }
  for (const t of tentativasDeLoja()) {
    try {
      if (t.metodo === 'get') await client.get(t.url);
      else await client.post(t.url, new URLSearchParams(Object.entries(t.dados).map(([k, v]) => [k, String(v)])).toString(),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' } });
    } catch (_) { continue; }
    if (await contarProdutosTeste() > 0) {
      console.log(`[Jaú Serve] Loja de Leme escolhida com: ${t.metodo.toUpperCase()} ${t.url}`);
      return true;
    }
    await new Promise(r => setTimeout(r, 250));
  }
  console.log('[Jaú Serve] ⚠️ NÃO FOI POSSÍVEL ESCOLHER A LOJA. Os preços anteriores serão mantidos. Veja "Jaú Serve" no README.');
  return false;
}

function removerAcentos(texto) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const categoriasJauServe = [

    // MERCEARIA
    { dep: 'Mercearia', name: 'Arroz', q: 'arroz' },
    { dep: 'Mercearia', name: 'Feijão', q: 'feijao' },
    { dep: 'Mercearia', name: 'Açúcar', q: 'acucar' },
    { dep: 'Mercearia', name: 'Café', q: 'cafe' },
    { dep: 'Mercearia', name: 'Óleo', q: 'oleo' },
    { dep: 'Mercearia', name: 'Azeite', q: 'azeite' },
    { dep: 'Mercearia', name: 'Macarrão', q: 'macarrao' },
    { dep: 'Mercearia', name: 'Farinha', q: 'farinha' },
    { dep: 'Mercearia', name: 'Biscoito', q: 'biscoito' },
    { dep: 'Mercearia', name: 'Achocolatado', q: 'achocolatado' },
    { dep: 'Mercearia', name: 'Molho', q: 'molho' },
    { dep: 'Mercearia', name: 'Maionese', q: 'maionese' },
    { dep: 'Mercearia', name: 'Ketchup', q: 'ketchup' },
    { dep: 'Mercearia', name: 'Mostarda', q: 'mostarda' },
    { dep: 'Mercearia', name: 'Tempero', q: 'tempero' },
    { dep: 'Mercearia', name: 'Sal', q: 'sal' },
    { dep: 'Mercearia', name: 'Vinagre', q: 'vinagre' },
    { dep: 'Mercearia', name: 'Milho', q: 'milho' },
    { dep: 'Mercearia', name: 'Ervilha', q: 'ervilha' },
    { dep: 'Mercearia', name: 'Atum', q: 'atum' },
    { dep: 'Mercearia', name: 'Sardinha', q: 'sardinha' },

    // BEBIDAS
    { dep: 'Bebidas', name: 'Refrigerante', q: 'refrigerante' },
    { dep: 'Bebidas', name: 'Cerveja', q: 'cerveja' },
    { dep: 'Bebidas', name: 'Suco', q: 'suco' },
    { dep: 'Bebidas', name: 'Água', q: 'agua' },
    { dep: 'Bebidas', name: 'Energético', q: 'energetico' },
    { dep: 'Bebidas', name: 'Chá', q: 'cha' },

    // LIMPEZA
    { dep: 'Limpeza', name: 'Sabão em Pó', q: 'sabao' },
    { dep: 'Limpeza', name: 'Sabão em Barra', q: 'sabao em barra' },
    { dep: 'Limpeza', name: 'Amaciante', q: 'amaciante' },
    { dep: 'Limpeza', name: 'Detergente', q: 'detergente' },
    { dep: 'Limpeza', name: 'Desinfetante', q: 'desinfetante' },
    { dep: 'Limpeza', name: 'Água Sanitária', q: 'agua sanitaria' },
    { dep: 'Limpeza', name: 'Multiuso', q: 'multiuso' },
    { dep: 'Limpeza', name: 'Esponja', q: 'esponja' },
    { dep: 'Limpeza', name: 'Saco de Lixo', q: 'saco de lixo' },
    { dep: 'Limpeza', name: 'Papel Higiênico', q: 'papel higienico' },
    { dep: 'Limpeza', name: 'Papel Toalha', q: 'papel toalha' },

    // FRIOS E LATICÍNIOS
    { dep: 'Frios e Laticínios', name: 'Leite', q: 'leite' },
    { dep: 'Frios e Laticínios', name: 'Queijo', q: 'queijo' },
    { dep: 'Frios e Laticínios', name: 'Presunto', q: 'presunto' },
    { dep: 'Frios e Laticínios', name: 'Mussarela', q: 'mussarela' },
    { dep: 'Frios e Laticínios', name: 'Manteiga', q: 'manteiga' },
    { dep: 'Frios e Laticínios', name: 'Margarina', q: 'margarina' },
    { dep: 'Frios e Laticínios', name: 'Iogurte', q: 'iogurte' },
    { dep: 'Frios e Laticínios', name: 'Requeijão', q: 'requeijao' },
    { dep: 'Frios e Laticínios', name: 'Creme de Leite', q: 'creme de leite' },
    { dep: 'Frios e Laticínios', name: 'Leite Condensado', q: 'leite condensado' },

    // HIGIENE
    { dep: 'Higiene', name: 'Sabonete', q: 'sabonete' },
    { dep: 'Higiene', name: 'Shampoo', q: 'shampoo' },
    { dep: 'Higiene', name: 'Condicionador', q: 'condicionador' },
    { dep: 'Higiene', name: 'Creme Dental', q: 'creme dental' },
    { dep: 'Higiene', name: 'Desodorante', q: 'desodorante' },
    { dep: 'Higiene', name: 'Hidratante', q: 'hidratante' },
    { dep: 'Higiene', name: 'Escova de Dentes', q: 'escova de dentes' },

    // CONGELADOS
    { dep: 'Congelados', name: 'Pizza', q: 'pizza' },
    { dep: 'Congelados', name: 'Hambúrguer', q: 'hamburguer' },
    { dep: 'Congelados', name: 'Batata', q: 'batata congelada' },
    { dep: 'Congelados', name: 'Nuggets', q: 'nuggets' },
    { dep: 'Congelados', name: 'Sorvete', q: 'sorvete' },
    { dep: 'Congelados', name: 'Picolé', q: 'picole' },

    // HORTIFRUTI
    { dep: 'Hortifruti', name: 'Banana', q: 'banana' },
    { dep: 'Hortifruti', name: 'Maçã', q: 'maca' },
    { dep: 'Hortifruti', name: 'Laranja', q: 'laranja' },
    { dep: 'Hortifruti', name: 'Limão', q: 'limao' },
    { dep: 'Hortifruti', name: 'Tomate', q: 'tomate' },
    { dep: 'Hortifruti', name: 'Batata', q: 'batata' },
    { dep: 'Hortifruti', name: 'Cebola', q: 'cebola' },
    { dep: 'Hortifruti', name: 'Alho', q: 'alho' },
    { dep: 'Hortifruti', name: 'Cenoura', q: 'cenoura' },
    { dep: 'Hortifruti', name: 'Alface', q: 'alface' },

    // PET
    { dep: 'Pet Shop', name: 'Ração para Cães', q: 'racao cachorro' },
    { dep: 'Pet Shop', name: 'Ração para Gatos', q: 'racao gato' },
    { dep: 'Pet Shop', name: 'Petisco', q: 'petisco' },

    // OUTROS
    { dep: 'Bazar', name: 'Pilha', q: 'pilha' },
    { dep: 'Bazar', name: 'Lâmpada', q: 'lampada' },
    { dep: 'Bazar', name: 'Papel Alumínio', q: 'papel aluminio' },
    { dep: 'Bazar', name: 'Filme Plástico', q: 'filme plastico' }
];

const BASE_JAU = 'https://www.jauserve.com.br';

// URL absoluta e https (o site entrega caminhos relativos e "//host/…")
function urlAbsoluta(u) {
  if (!u) return null;
  u = String(u).trim().split(/\s+/)[0]; // em srcset, vale o primeiro candidato
  if (!u || /^data:/i.test(u)) return null;
  if (u.startsWith('//')) u = 'https:' + u;
  else if (u.startsWith('/')) u = BASE_JAU + u;
  u = u.replace(/^http:\/\//, 'https://');
  return /^https:\/\/[^\s]+$/.test(u) ? u : null;
}

// Foto do cartão do produto. O tema usa imagem "preguiçosa": a URL real pode estar em data-src/data-lazy/srcset,
// e src costuma ser um pixel transparente ou um "placeholder". As fotos de produto do site ficam em /dw/image/
// ou demandware.static; selos ("Oferta", "Cliente Plus") e ícones também são <img>, então eles são preteridos.
function fontesDaImg(img) {
  const ss = v => v && String(v).split(',')[0];
  return [img.attr('data-src'), img.attr('data-lazy'), img.attr('data-original'), ss(img.attr('data-srcset')), ss(img.attr('srcset')), img.attr('src')];
}
function imagemDoCard(el, $) {
  const candidatas = [];
  el.find('img').each((_, i) => { for (const f of fontesDaImg($(i))) { const u = urlAbsoluta(f); if (u) candidatas.push(u); } });
  el.find('picture source').each((_, s) => { const u = urlAbsoluta(($(s).attr('srcset') || '').split(',')[0]); if (u) candidatas.push(u); });
  const boas = candidatas.filter(u => !/placeholder|spacer|blank|loading|pixel|\.svg(\?|$)|selo|badge|icon|logo/i.test(u));
  return boas.find(u => /\/dw\/image\/|demandware\.static/i.test(u)) || boas[0] || null;
}

function linkDoCard(el, $) {
  const hrefs = el.find('a[href]').map((_, a) => $(a).attr('href')).get();
  const prod = hrefs.find(h => /\.html(\?|#|$)/i.test(h) && !/wishlist|login|cart|carrinho/i.test(h));
  return urlAbsoluta(prod || hrefs[0]);
}

// Código de barras: no Jaú Serve o link do produto é o próprio código (…/7896086420312.html),
// e a foto também costuma ter o código no nome do arquivo. Sem ele, as fotos que faltam não podem ser completadas.
function gtinDoCard(el, link, imagem) {
  const tentativas = [
    link && (link.match(/\/(\d{8,14})\.html/) || [])[1],
    el.attr('data-pid'), el.find('[data-pid]').first().attr('data-pid'),
    imagem && (imagem.match(/\/(\d{8,14})\.(?:png|jpe?g|webp)/i) || [])[1],
  ];
  for (const t of tentativas) if (t && /^\d{8,14}$/.test(String(t).trim())) return String(t).trim();
  return null;
}

function extrairProdutosDoHtml(html) {
  const $ = cheerio.load(html);
  const produtos = [];
  // Só o cartão de fora: .product contém .product-tile, e os dois tinham sido lidos (um deles sem foto/link).
  let cards = $('.product');
  if (!cards.length) cards = $('.product-tile');
  if (!cards.length) cards = $('[data-pid]').filter((_, e) => !$(e).parents('[data-pid]').length);

  cards.each((_, element) => {
    const el = $(element);

    let nome = el.find('.pdp-link a, .product-name, .tile-body .link, .name').first().text().trim();
    if (!nome) {
      nome = el.find('a[title]').attr('title') || el.find('img[alt]').attr('alt') || '';
    }

    // Preço de venda (quando há desconto, o antigo fica em .strike-through e é ignorado)
    let precoTexto = el.find('.price .sales .value, .sales .value').first().attr('content')
      || el.find('.price .sales .value, .sales .value, .price .value, .formatted-price').not('.strike-through .value, .list .value').last().text().trim();

    let precoNum = 0;
    if (precoTexto) {
      const t = String(precoTexto);
      const valorLimpo = /^\d+(\.\d+)?$/.test(t) ? t : t.replace(/[^\d,]/g, '').replace(',', '.');
      precoNum = parseFloat(valorLimpo) || 0;
    }

    nome = nome.replace(/\s+/g, ' ');

    if (nome && nome.length > 3 && precoNum > 0) {
      const imagem = imagemDoCard(el, $), link = linkDoCard(el, $);
      produtos.push({ nome, preco: precoNum, imagem, link, gtin: gtinDoCard(el, link, imagem) });
    }
  });

  return produtos;
}

async function buscarProdutosPagina(q, start = 0, sz = 36) {
  try {
    const response = await client.get('/Search-UpdateGrid', {
      params: {
        q: removerAcentos(q), // o axios já codifica os parâmetros
        start: start,
        sz: sz,
        pmin: '0.01'
      }
    });

    return response.data;
  } catch (error) {
    return null;
  }
}

async function buscarJauServe() {
  console.log('=== INICIANDO SCRAPER JAÚ SERVE ===\n');
  const todosOsProdutos = [];
  if (!(await escolherLoja())) return todosOsProdutos;
  const coletadoEm = new Date().toISOString();
  let categoriasComSucesso = 0;

  for (const cat of categoriasJauServe) {
    console.log(`[+] [${cat.dep}] Buscando: ${cat.name}...`);
    let start = 0;
    const sz = 36;
    let temMais = true;
    let totalCat = 0;

    while (temMais) {
      const html = await buscarProdutosPagina(cat.q, start, sz);

      if (html) {
        const produtosFiltrados = extrairProdutosDoHtml(html);

        if (produtosFiltrados.length > 0) {
          produtosFiltrados.forEach(p => {
    todosOsProdutos.push({
        preco: p.preco,
        nome: p.nome,
        mercado: "Jaú Serve",
        link: p.link || BASE_JAU,
        imagem_url: p.imagem || null,
        imagem_fonte: p.imagem ? "Jaú Serve" : null,
        gtin: p.gtin || null,
        coletado_em: coletadoEm
    });
          });

          totalCat += produtosFiltrados.length;

          if (produtosFiltrados.length >= 10 && start < 180) {
            start += sz;
          } else {
            temMais = false;
          }
        } else {
          temMais = false;
        }
      } else {
        temMais = false;
      }

      await new Promise(resolve => setTimeout(resolve, 400));
    }

    if (totalCat > 0) {
      categoriasComSucesso++;
      console.log(`    ✓ Total capturado: ${totalCat} produtos\n`);
    } else {
      console.log(`    [-] Nenhum produto retornado para "${cat.name}"\n`);
    }
  }

  // A mesma busca pode trazer o mesmo produto em várias palavras-chave: fica um por link (ou nome)
  const vistos = new Set();
  const unicos = todosOsProdutos.filter(p => { const k = p.link && p.link !== BASE_JAU ? p.link : p.nome; if (vistos.has(k)) return false; vistos.add(k); return true; });
  todosOsProdutos.length = 0; todosOsProdutos.push(...unicos);
  const comFoto = todosOsProdutos.filter(p => p.imagem_url).length;
  console.log(`[Jaú Serve] ${comFoto} de ${todosOsProdutos.length} produtos com foto do site (as que faltarem são completadas pelo código de barras/Open Food Facts).`);
  console.log(`=== JAÚ SERVE CONCLUÍDO: ${todosOsProdutos.length} produtos coletados. ===\n`);
  return todosOsProdutos;
}

module.exports = buscarJauServe;
module.exports.extrairProdutosDoHtml = extrairProdutosDoHtml; // usado nos testes