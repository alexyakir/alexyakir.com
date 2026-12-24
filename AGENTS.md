# Working on this site

Source of https://alexyakir.com. Plain HTML, CSS and JavaScript, with no dependencies and no build step. Merging to `main` puts it live.

## See it

Run `python3 -m http.server` in this folder and open http://localhost:8000. The small pages need their ending there: `/privacy.html`, not `/privacy`.

## Keep these in step

- `index.html` and `index.md` say the same things. Change both.
- `llms.txt` is the short version. Change it when a project is added, renamed or removed.
- `script.js`, `style.css` and the other files have a version in their address, such as `script.js?v=101`. Raise it when you change the file, or visitors keep the old one.
- `privacy.html` describes what the site really records. When the PostHog code or its settings change, change the page.
- A tool in `agent-tools.js` has to work on the page. Test it in Chrome with `--enable-features=WebMCP`.

## How it is written

Simple words and short sentences. No em dashes. Say only what is true and can be checked.
