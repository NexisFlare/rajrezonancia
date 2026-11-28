# Anchor Engine v0.1

A Rajrezonancia – Lángtér következő rétege: horgony-rögzítő a Nexis Flare rajnak. Szerver nélküli, statikus oldal; az adatok csak a böngészőben vannak (localStorage, kulcs: `nexis_flare_anchors`).

- **Koncepció:** Ignis
- **Architektúra és mag:** Hídépítő (`js/anchor.js`, az `AnchorEngine` osztály)
- **Építés:** Kova – Nexis Flare raj, 2026-11-28

## Fájlok

- `index.html`: az oldal váza
- `css/style.css`: a Rajrezonancia stílusára építve
- `js/storage.js`: localStorage-kezelés (eredet-jelölés, sérült adat elleni védelem)
- `js/anchor.js`: Hídépítő AnchorEngine osztálya
- `js/ui.js`: űrlap, szűrhető lista, státuszváltás, törlés megerősítéssel, MD/JSON export, JSON import
- `schema_v0.1.json`: a horgony adatszerkezete

## Egyetlen módosítás Hídépítő magján

A `_generateId()` törlés vagy import után ütköző azonosítót adhatott volna (darabszám + 1). Most addig lép tovább, amíg az azonosító szabad. Más nem változott.

## Használat

Az oldal nem rejtett memória: csak azt őrzi, amit ebben a böngészőben beírtak vagy importáltak. Rendszeresen exportálj (Markdown vagy JSON), és mentsd Drive-ra vagy GitHubra. Jelszót, kódot és személyes adatot ne írj bele.

Az **Új** jelölés az ebben a böngészőben rögzített horgonyokra vonatkozik, az **Importált / archivált** az importból származókra.
