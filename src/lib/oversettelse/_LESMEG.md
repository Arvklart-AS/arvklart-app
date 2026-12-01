# Språk og formatering

- `lang.js` – `L('norsk', 'english')`, gjeldende språk og `locale()`. Brukes av nesten alle filer
- `languagePref.js` – lagrer språkvalget på kontoen (`profiles.preferred_lang`) og i `user_metadata.lang`
- `format.js` – kroner, tall og datoer, og lesing av beløp slik folk skriver dem

Verdier som lagres i databasen, er alltid norske og oversettes bare ved visning.
