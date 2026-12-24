![Alex Yakir — Design Engineer](og.png)

# alexyakir.com

Source for [alexyakir.com](https://alexyakir.com). Plain HTML pages, no dependencies, no build step.

AI agents read [llms.txt](llms.txt) (short) and [index.md](index.md) (the whole page in Markdown). When the text in `index.html` changes, change it there too.

An agent in the visitor's browser can also act on the page: [agent-tools.js](agent-tools.js) gives it a few tools, such as showing a section or switching the theme. [.well-known](.well-known) holds instructions that teach AI coding tools to use my projects, and the list where they find them.

The portrait is a tiny image for each theme, [portrait-dark.png](images/portrait-dark.png) and [portrait-light.png](images/portrait-light.png), where one image pixel is one square of the drawing. The drawing is never resized: only its squares are smaller on the sharper screens of phones. In the light one the skin is drawn too, as ink at a very low opacity. [pixels.js](pixels.js) reads the squares from them, scatters them like particles in space when the top edge of the screen hits the face, and puts the face back together on the way up. Once scattered, each particle has its own lightness.

The icons in the bottom bar are from the free set of [Hugeicons](https://hugeicons.com), under the MIT License.
