![Alex Yakir — Design Engineer](og.png)

# alexyakir.com

Source for [alexyakir.com](https://alexyakir.com). One HTML page, no dependencies, no build step.

AI agents read [llms.txt](llms.txt) (short) and [index.md](index.md) (the whole page in Markdown). When the text in `index.html` changes, change it there too.

The portrait is two tiny images, [portrait-dark.png](images/portrait-dark.png) and [portrait-light.png](images/portrait-light.png), where one image pixel is one square of the drawing. [pixels.js](pixels.js) reads the squares from them, scatters them like particles in space when the top edge of the screen hits the face, and puts the face back together on the way up. Once scattered, each particle has its own lightness.

The file and envelope icons in the bottom bar are from [Chunk Icons](https://www.figma.com/community/file/1327310800295849271) by Noah Jacobus, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The four logos next to them are drawn here by the same rules.
