// lib/imagens.js - completa as imagens que faltaram na coleta.
//
// Ordem:
//  1. Mesmo produto (mesmo código de barras) em outro mercado que tenha foto.
//  2. Open Food Facts (base aberta, licença CC BY-SA: exige crédito — gravado em `imagem_fonte`).
// Só usa código de barras: busca por nome traria foto de produto errado.
// Regras da API do Open Food Facts: User-Agent identificado e no máximo ~100 consultas/min.

const OFF_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const OFF_FONTE = 'Open Food Facts (CC BY-SA)';
const PAUSA_OFF_MS = 700;          // ~85 consultas por minuto
const MAX_CONSULTAS_OFF = 1500;    // teto por execução (~18 min); o que sobrar fica para o dia seguinte

const esperarImg = ms => new Promise(r => setTimeout(r, ms));

// Escolhe a melhor URL de imagem da resposta do Open Food Facts (null se não houver)
function imagemOff(resposta) {
    const p = resposta && resposta.product;
    if (!p) return null;
    const url = p.image_front_small_url || p.image_front_url || p.image_url;
    return /^https:\/\/images\.openfoodfacts\.org\//.test(url || '') ? url : null;
}

// Etapa 1 (pura): copia a imagem entre mercados quando o código de barras é o mesmo
function compartilharEntreMercados(linhas) {
    const porGtin = new Map();
    for (const l of linhas) {
        if (l.gtin && l.imagem_url && !porGtin.has(l.gtin)) porGtin.set(l.gtin, { url: l.imagem_url, fonte: l.imagem_fonte || l.mercado });
    }
    let n = 0;
    for (const l of linhas) {
        if (!l.imagem_url && l.gtin && porGtin.has(l.gtin)) {
            const img = porGtin.get(l.gtin);
            l.imagem_url = img.url;
            l.imagem_fonte = img.fonte;
            n++;
        }
    }
    return n;
}

// Etapa 2: consulta o Open Food Facts para os códigos que continuam sem imagem.
// `buscar(gtin)` é injetável para testes; por padrão usa fetch (Node 18+).
async function completarComOpenFoodFacts(linhas, opcoes) {
    opcoes = opcoes || {};
    const max = opcoes.max ?? MAX_CONSULTAS_OFF;
    const pausa = opcoes.pausa ?? PAUSA_OFF_MS;
    const buscar = opcoes.buscar || (async gtin => {
        const r = await fetch(`${OFF_URL}${gtin}.json?fields=code,image_front_small_url,image_front_url,image_url`, {
            headers: { 'User-Agent': 'ComparaKi-TCC/1.0 (estudo academico)' },
            signal: AbortSignal.timeout(15000),
        });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
    });
    const faltando = [...new Set(linhas.filter(l => !l.imagem_url && l.gtin).map(l => l.gtin))].slice(0, max);
    const achadas = new Map();
    let erros = 0;
    for (const gtin of faltando) {
        try {
            const url = imagemOff(await buscar(gtin));
            if (url) achadas.set(gtin, url);
        } catch (e) {
            if (++erros >= 20) { console.log('   ⚠️ Open Food Facts instável; parando a busca de imagens por hoje.'); break; }
        }
        if (pausa) await esperarImg(pausa);
    }
    let n = 0;
    for (const l of linhas) {
        if (!l.imagem_url && achadas.has(l.gtin)) {
            l.imagem_url = achadas.get(l.gtin);
            l.imagem_fonte = OFF_FONTE;
            n++;
        }
    }
    return { consultados: faltando.length, encontrados: achadas.size, linhas: n };
}

async function completarImagens(linhas, opcoes) {
    const semAntes = linhas.filter(l => !l.imagem_url).length;
    const compartilhadas = compartilharEntreMercados(linhas);
    console.log(`🖼️ Sem imagem: ${semAntes} · reaproveitadas de outro mercado: ${compartilhadas}`);
    const off = await completarComOpenFoodFacts(linhas, opcoes);
    console.log(`🖼️ Open Food Facts: ${off.consultados} códigos consultados · ${off.encontrados} com foto · ${off.linhas} produtos atualizados`);
    console.log(`🖼️ Continuam sem imagem: ${linhas.filter(l => !l.imagem_url).length} (o app mostra um ícone neutro)`);
    return { compartilhadas, ...off };
}

const apiImagens = { imagemOff, compartilharEntreMercados, completarComOpenFoodFacts, completarImagens, OFF_FONTE };
if (typeof module === 'object' && module.exports) module.exports = apiImagens;
if (typeof globalThis !== 'undefined') globalThis.ColetorImagens = apiImagens;
