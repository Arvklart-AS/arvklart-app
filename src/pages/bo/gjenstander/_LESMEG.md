# Gjenstander

- `EstateItemsPage.jsx` – alle gjenstandene, med filtre og analyse (`/estate/:id/gjenstander`)
- `ItemDetailPage.jsx` – gjenstandssiden (`/estate/:id/item/:itemId`)
- `AddItemPage.jsx` – legg til én gjenstand med AI (`/estate/:id/add`)
- `AddItemsPage.jsx` – legg til opptil 20 på en gang (`/estate/:id/add-many`)
- `EditItemPage.jsx` – rediger (`/estate/:id/item/:itemId/edit`)
- `AddChoicePage.jsx` – «Hva vil du legge til?»: et helt rom eller én gjenstand (`/estate/:id/legg-til`)
- Å ta stilling (vil ha / nei takk) skjer i gjenstandslisten, også én og én (`?visning=en`); `/estate/:id/swipe` sendes dit
