# Verdianslag

- `market.ts` – markedsmotoren: søk, matching og verdi fra sammenlignbare gjenstander
- `marketProviders.ts` – adapter for automatiske markedskilder (ingen er koblet på ennå)
- `valuation.ts` – det veiledende AI-anslaget, bygget på bildeanalysen, og metallverdien som gulv
- `metalValue.ts` – metallverdien ut fra finhet og vekt; delt med appen, som re-eksporterer den
- `metalPrices.ts` – spotprisen; lages bare av `scripts/metal-price.mjs`, fornyes omtrent hver måned
