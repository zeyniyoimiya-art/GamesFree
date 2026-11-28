// scripts/fetch.mjs — jala regalos y ofertazos (TODO gratis, sin keys)
// Fuentes: CheapShark (Steam, GOG, Fanatical, Humble, etc.) + Epic Games oficial.
// Corre en GitHub Actions cada 30 min → escribe data.json → la página lo consume.
import fs from 'node:fs/promises';

const CS = 'https://www.cheapshark.com/api/1.0';
const UA = 'GamesFree/1.0 (https://github.com/zeyniyoimiya-art/GamesFree; contacto: zeyniyoimiya-art)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      lastErr = e;
      await sleep(800 * (i + 1));
    }
  }
  throw lastErr;
}

// ── 1) tiendas de CheapShark ─────────────────────────────────────────
let storeMap = {};
try {
  const stores = await getJSON(`${CS}/stores`);
  for (const s of stores) storeMap[String(s.storeID)] = s.storeName;
} catch (e) {
  console.warn('[stores]', e.message);
}

// ── 2) ofertas ≥50% (ordenadas por savings desc → los gratis arriba) ─
const deals = [];
const free = [];
try {
  const MAX_PAGES = 14; // 840 deals tope
  outer: for (let p = 0; p < MAX_PAGES; p++) {
    const page = await getJSON(`${CS}/deals?onSale=1&sortBy=Savings&pageNumber=${p}&pageSize=60`);
    if (!Array.isArray(page) || !page.length) break;
    for (const d of page) {
      const savings = Math.round(Number(d.savings) || 0);
      if (savings < 50) break outer;
      const item = {
        id: d.dealID,
        title: d.title,
        store: storeMap[String(d.storeID)] || `Tienda ${d.storeID}`,
        savings,
        price: Number(d.salePrice) || 0,
        normal: Number(d.normalPrice) || 0,
        thumb: d.thumb,
        link: `https://www.cheapshark.com/redirect?dealID=${d.dealID}`,
        metacritic: Number(d.metacriticScore) || 0,
      };
      if (item.price <= 0.001 && savings >= 99) free.push(item);
      else deals.push(item);
    }
    await sleep(300);
  }
  console.log(`[deals] ${deals.length} ofertas ≥50% · ${free.length} gratis (tiendas)`);
} catch (e) {
  console.warn('[deals]', e.message);
}

// ── 3) Epic Games gratis (oficial, con fallback de país) ─────────────
const epicFree = [];
const epicUpcoming = [];
for (const country of ['BO', 'US']) {
  if (epicFree.length || epicUpcoming.length) break;
  try {
    const url = `https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=${country}`;
    const data = await getJSON(url);
    const els = data?.data?.Catalog?.searchStore?.elements || [];
    const slugOf = (el) =>
      el.catalogNs?.mappings?.[0]?.pageSlug || el.productSlug || el.urlSlug || null;
    const imgOf = (el) => (el.image ? (el.image.startsWith('//') ? `https:${el.image}` : el.image) : null);
    const offerDates = (el, key) => {
      const groups = el.promotions?.[key] || [];
      const flat = groups.flatMap((g) => g.promotionalOffers || []);
      return flat[0] ? { start: flat[0].startDate || null, end: flat[0].endDate || null } : {};
    };
    for (const el of els) {
      const slug = slugOf(el);
      const link = slug ? `https://store.epicgames.com/p/${slug}` : 'https://store.epicgames.com/free-games';
      const price = el.price || {};
      const hasCurrent = (el.promotions?.promotionalOffers || []).length > 0;
      const hasUpcoming = (el.promotions?.upcomingPromotionalOffers || []).length > 0;
      const priceFree = price.discountPrice === 0 && (price.originalPrice || 0) > 0;
      if (hasCurrent || priceFree) {
        const { end } = offerDates(el, 'promotionalOffers');
        epicFree.push({ id: `epic-${el.id}`, title: el.title, store: 'Epic Games', savings: 100, price: 0, normal: price.originalPrice || 0, thumb: imgOf(el), link, metacritic: 0, end });
      } else if (hasUpcoming) {
        const { start, end } = offerDates(el, 'upcomingPromotionalOffers');
        epicUpcoming.push({ title: el.title, store: 'Epic Games', thumb: imgOf(el), link, start, end });
      }
    }
    console.log(`[epic] país=${country} · ${epicFree.length} gratis · ${epicUpcoming.length} próximos`);
  } catch (e) {
    console.warn(`[epic:${country}]`, e.message);
  }
}

// ── 4) data.json (unifica Epic y quita duplicados) ───────────────────
const norm = (d) => ({ ...d, store: d.store === 'Epic Games Store' ? 'Epic Games' : d.store });
const dealsN = deals.map(norm);
const freeN = [...epicFree, ...free].map(norm);
const upcomingN = epicUpcoming.map(norm);
const seenFree = new Set();
const freeDedup = freeN.filter((d) => {
  const k = d.title.toLowerCase();
  if (seenFree.has(k)) return false;
  seenFree.add(k);
  return true;
});
const out = {
  updated: new Date().toISOString(),
  stores: [...new Set([...freeDedup, ...dealsN].map((d) => d.store))].sort(),
  free: freeDedup.sort((a, b) => a.title.localeCompare(b.title)),
  upcoming: upcomingN,
  deals: dealsN.sort((a, b) => b.savings - a.savings || a.price - b.price),
};
await fs.writeFile('data.json', JSON.stringify(out));
console.log(`[data.json] free=${out.free.length} · upcoming=${out.upcoming.length} · deals=${out.deals.length} · tiendas=${out.stores.length}`);
if (!out.free.length && !out.deals.length) {
  console.error('SIN DATOS — no se escribió nada útil');
  process.exit(1);
}
