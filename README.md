# IDML Online Viewer & Editor

![Prova — editing a book with threaded text frames](docs/editor.png)

**Languages / Idiomas / Langues:** [🇬🇧 English](#-english) · [🇵🇹 Português](#-português) · [🇫🇷 Français](#-français) · [🇪🇸 Español](#-español)

---

## 🇬🇧 English

A fast, private, 100% client-side viewer for Adobe InDesign **IDML** files. Drop a `.idml` file in your browser and see pages, threaded text frames, columns, master pages, tables and images — nothing is uploaded; everything stays on your device.

### Features
- Page-by-page rendering with spreads, master pages and columns
- Threaded text frames, tables, footnotes and images
- Text search, zoom, page navigation, guides overlay and printing
- Optional drag-and-drop of fonts (`.otf`, `.ttf`) and linked files (PDF, JPG, PNG, SVG)
- No server, no tracking, works offline

### Online editor
Press **Edit** (*Editar*) on any open file, or start a **new document**. Edits are made on the original IDML XML, so everything you do not touch is written back unchanged.
- **Text:** type directly on the page, paragraph and character styles, fonts, colours, lists, drop caps, footnotes, tables, find & replace
- **Threaded frames:** link and unlink text frames from their ports, overset warnings, and *autoflow*, which adds pages until the whole story fits
- **Layout:** image frames, shapes, move/resize/rotate, snapping, alignment, groups, stacking order, text wrap, columns
- **Books:** facing pages, add/remove/reorder pages, margins, master pages, automatic page numbers
- **Import** `.txt` and `.docx`; **save** as IDML; print or save as PDF
- Undo/redo, keyboard shortcuts and a local recovery copy

| Key | Action | Key | Action |
|---|---|---|---|
| `V` | Select | `T` | Text |
| `N` | Link frames | `F` | Image frame |
| `M` / `L` / `\` | Rectangle / ellipse / line | `Space` | Pan |
| `Ctrl+Z` | Undo | `Ctrl+S` | Save IDML |

### Usage
- **Standalone:** open [`dist/idml-viewer.html`](dist/idml-viewer.html) in a modern browser (single self-contained file).
- **Source version:** open [`src/index.html`](src/index.html) (or serve the folder, e.g. `python3 -m http.server`).

### Project structure
```
├── dist/idml-viewer.html   # single-file build (everything embedded)
├── src/                    # readable source
│   ├── index.html
│   ├── estilos.css, editor.css
│   ├── leitor.js           # IDML reading and page composition
│   ├── modelo.js           # XML editing, undo/redo, IDML writing
│   ├── novo.js             # new documents, .txt/.docx import
│   ├── editor.js           # tools, selection, text cursor, panels
│   └── vendor/             # pdf.js (Apache-2.0)
├── scripts/build.mjs      # rebuilds dist/ (node scripts/build.mjs, no dependencies)
├── LICENSE
└── THIRD_PARTY_LICENSES.txt
```

### Limitations
Approximate typesetting: no GREP/nested styles or effects. Line breaks can differ from InDesign, so check the final file there before printing. The interface is in Portuguese. Fonts and linked files depend on the files you provide. INDD files must first be exported to IDML.

### License
MIT — see [LICENSE](LICENSE). Uses [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla, Apache-2.0).

---

## 🇵🇹 Português

Um visualizador rápido, privado e 100% local para ficheiros **IDML** do Adobe InDesign. Arraste um ficheiro `.idml` para o navegador e veja páginas, caixas de texto encadeadas, colunas, páginas-mestre, tabelas e imagens — nada é enviado para servidores; tudo permanece no seu dispositivo.

### Funcionalidades
- Composição página a página, com spreads, páginas-mestre e colunas
- Caixas de texto encadeadas, tabelas, notas de rodapé e imagens
- Pesquisa de texto, zoom, navegação, guias e impressão
- Arrastar fontes (`.otf`, `.ttf`) e ficheiros ligados (PDF, JPG, PNG, SVG)
- Sem servidor, sem rastreamento, funciona offline

### Editor online
Carregue em **Editar** num ficheiro aberto ou comece um **documento novo**. As alterações são feitas no XML original do IDML: o que não editar é gravado tal como estava.
- **Texto:** escrever directamente na página, estilos de parágrafo e de carácter, fontes, cores, listas, capitulares, notas de rodapé, tabelas, localizar e substituir
- **Caixas encadeadas:** ligar e desligar caixas de texto, aviso de texto em excesso e *fluir automaticamente*, que cria páginas até caber toda a história
- **Paginação:** quadros de imagem, formas, mover/redimensionar/rodar, alinhamento magnético, grupos, ordem, contorno de texto, colunas
- **Livros:** páginas opostas, acrescentar/eliminar/reordenar páginas, margens, páginas-mestre, numeração automática
- **Importar** `.txt` e `.docx`; **gravar** em IDML; imprimir ou guardar em PDF
- Anular/refazer, atalhos de teclado e cópia de recuperação local

### Utilização
- **Autónomo:** abra [`dist/idml-viewer.html`](dist/idml-viewer.html) num navegador moderno (ficheiro único).
- **Código-fonte:** abra [`src/index.html`](src/index.html) (ou sirva a pasta, p. ex. `python3 -m http.server`).

### Limitações
Composição aproximada: sem estilos GREP/aninhados ou efeitos. As quebras de linha podem diferir das do InDesign: confirme lá o ficheiro final antes de imprimir. Os ficheiros INDD têm de ser exportados para IDML.

### Licença
MIT — ver [LICENSE](LICENSE). Usa [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla, Apache-2.0).

---

## 🇫🇷 Français

Un visualiseur rapide, privé et 100 % local pour les fichiers **IDML** d'Adobe InDesign. Déposez un fichier `.idml` dans votre navigateur pour voir les pages, blocs de texte chaînés, colonnes, gabarits, tableaux et images — rien n'est envoyé sur un serveur ; tout reste sur votre appareil.

### Fonctionnalités
- Rendu page par page avec planches, gabarits et colonnes
- Blocs de texte chaînés, tableaux, notes de bas de page et images
- Recherche de texte, zoom, navigation, repères et impression
- Glisser-déposer de polices (`.otf`, `.ttf`) et de fichiers liés (PDF, JPG, PNG, SVG)
- Sans serveur, sans suivi, fonctionne hors ligne

### Éditeur en ligne
Cliquez sur **Editar** dans un fichier ouvert ou créez un **nouveau document**. Les modifications portent sur le XML d'origine : ce que vous ne touchez pas est enregistré à l'identique.
- **Texte :** saisie directe dans la page, styles de paragraphe et de caractère, polices, couleurs, listes, lettrines, notes, tableaux, rechercher/remplacer
- **Blocs chaînés :** lier et délier les blocs, alerte de texte en excès et *flux automatique*, qui ajoute des pages jusqu'à placer tout le texte
- **Mise en page :** blocs image, formes, déplacer/redimensionner/pivoter, magnétisme, alignement, groupes, habillage, colonnes
- **Livres :** pages en vis-à-vis, ajout/suppression/réorganisation de pages, marges, gabarits, folios automatiques
- **Import** `.txt` et `.docx` ; **enregistrement** en IDML ; impression ou PDF
- Annuler/rétablir, raccourcis clavier et copie de récupération locale

### Utilisation
- **Autonome :** ouvrez [`dist/idml-viewer.html`](dist/idml-viewer.html) dans un navigateur récent (fichier unique).
- **Code source :** ouvrez [`src/index.html`](src/index.html) (ou servez le dossier, p. ex. `python3 -m http.server`).

### Limites
Composition approximative : pas de styles GREP/imbriqués ni d'effets. Les coupures de ligne peuvent différer d'InDesign : vérifiez-y le fichier final avant impression. L'interface est en portugais. Les fichiers INDD doivent d'abord être exportés en IDML.

### Licence
MIT — voir [LICENSE](LICENSE). Utilise [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla, Apache-2.0).

---

## 🇪🇸 Español

Un visor rápido, privado y 100 % local para archivos **IDML** de Adobe InDesign. Arrastre un archivo `.idml` al navegador y vea páginas, marcos de texto enlazados, columnas, páginas maestras, tablas e imágenes — nada se envía a servidores; todo permanece en su dispositivo.

### Características
- Maquetación página a página con pliegos, páginas maestras y columnas
- Marcos de texto enlazados, tablas, notas al pie e imágenes
- Búsqueda de texto, zoom, navegación, guías e impresión
- Arrastrar fuentes (`.otf`, `.ttf`) y archivos vinculados (PDF, JPG, PNG, SVG)
- Sin servidor, sin rastreo, funciona sin conexión

### Editor en línea
Pulse **Editar** en un archivo abierto o cree un **documento nuevo**. Los cambios se hacen sobre el XML original: lo que no edite se guarda tal como estaba.
- **Texto:** escribir directamente en la página, estilos de párrafo y de carácter, fuentes, colores, listas, capitulares, notas al pie, tablas, buscar y reemplazar
- **Marcos enlazados:** enlazar y desenlazar marcos, aviso de texto desbordado y *flujo automático*, que añade páginas hasta que quepa todo el texto
- **Maquetación:** marcos de imagen, formas, mover/redimensionar/rotar, ajuste magnético, alineación, grupos, contorneo de texto, columnas
- **Libros:** páginas opuestas, añadir/eliminar/reordenar páginas, márgenes, páginas maestras, numeración automática
- **Importar** `.txt` y `.docx`; **guardar** en IDML; imprimir o guardar en PDF
- Deshacer/rehacer, atajos de teclado y copia de recuperación local

### Uso
- **Independiente:** abra [`dist/idml-viewer.html`](dist/idml-viewer.html) en un navegador moderno (archivo único).
- **Código fuente:** abra [`src/index.html`](src/index.html) (o sirva la carpeta, p. ej. `python3 -m http.server`).

### Limitaciones
Maquetación aproximada: sin estilos GREP/anidados ni efectos. Los saltos de línea pueden diferir de InDesign: compruebe allí el archivo final antes de imprimir. La interfaz está en portugués. Los archivos INDD deben exportarse primero a IDML.

### Licencia
MIT — ver [LICENSE](LICENSE). Usa [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla, Apache-2.0).

---

## 📬 Contact · Contacto · Contato

| | |
|---|---|
| Instagram | [@jorgeedvaldo](https://www.instagram.com/jorgeedvaldo) |
| LinkedIn | [linkedin.com/in/jorgeedvaldo](https://www.linkedin.com/in/jorgeedvaldo/) |
| Linktree | [linktr.ee/jorgeedvaldo](https://linktr.ee/jorgeedvaldo) |

## ☕ Support · Apoio · Soutien · Apoyo

If this project helps you, consider buying me a coffee!
Se este projeto lhe é útil, ofereça-me um café! · Si ce projet vous aide, offrez-moi un café ! · ¡Si este proyecto le ayuda, invíteme a un café!

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-PayPal-00457C?logo=paypal&logoColor=white)](https://paypal.me/jorgeedvaldo)

👉 **https://paypal.me/jorgeedvaldo**
