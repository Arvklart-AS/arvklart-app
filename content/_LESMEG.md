# Innhold

Tekstinnhold som blir egne sider ved bygging.

- `guider/` – guidene på `/guider/<slug>`, én Markdown-fil per guide. Formatet og metadataene står i
  [guider/_LESMEG.md](guider/_LESMEG.md); `mal-for-guide.md` er et utkast å starte fra.

Guidene leses av `src/seo/content.js` og forhåndsrendres av `src/seo/vitePlugin.js`. Testene bruker eget innhold i
`test/testdata/content/`.
