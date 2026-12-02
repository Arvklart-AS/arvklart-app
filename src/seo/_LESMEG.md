# SEO og byggesteget

Det som gjør de offentlige sidene synlige for søkemotorer: forhåndsrendering, metadata og sitemap. Det meste kjører
bare ved bygging (Node), ikke i nettleseren.

- `pages.js` – markedssidene som kan indekseres, metadata, strukturerte data og sitemap
- `content.js` – leser guidene (`content/guider/*.md`); `markdown.js` – trygg Markdown til HTML
- `registry.js` – registeret over offentlige sider i nettleseren
- `vitePlugin.js` – byggesteget: forhåndsrendering, sitemap og fjerning av `_LESMEG.md`-filene i `dist`
- `prerender.jsx` – inngangen for forhåndsrenderingen; `supabaseStub.js` – tom Supabase under renderingen
- `veiviserHost.js` – legger veiviseren direkte i `/veiviser`
- `pageData.js` – innhold siden trenger i nettleseren (guidene), som datablokk
- `RouteMeta.jsx` – tittel, beskrivelse og canonical ved navigering
- `clientState.js` – om nettleseren har en lagret økt (velger hvordan siden vises)
