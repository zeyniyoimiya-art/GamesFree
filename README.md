# 🎮 GamesFree

Regalos **100% gratis** y ofertas **≥50%** de Steam, Epic Games, GOG, Fanatical, Humble y más — una página que se actualiza sola.

## Cómo funciona

- `scripts/fetch.mjs` jala los datos de [CheapShark](https://www.cheapshark.com/api) (gratis, sin keys) y del endpoint oficial de regalos de Epic Games.
- GitHub Actions lo corre **cada 30 minutos** y guarda `data.json`.
- `index.html` (GitHub Pages) muestra las secciones 🎁 gratis / 🔥 ≥50% por tienda y se refresca solo cada 5 min.

## Personalizar

- Frecuencia: `.github/workflows/update.yml` → `cron` (minuto 13 y 43 de cada hora).
- Ofertas mínimas: en `scripts/fetch.mjs` cambia `savings < 50`.
