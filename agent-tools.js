/* What an AI agent in the visitor's browser can do on this page, as WebMCP
   tools. The browser has to support that, and most don't yet, so elsewhere this
   file does nothing. Docs: https://developer.chrome.com/docs/ai/webmcp

   What the tools say comes from index.md, the page in Markdown. */

const modelContext = document.modelContext ?? navigator.modelContext;

const sections = [...document.querySelectorAll(".cv-entry[id]")].map(({ id }) => id);

async function readPage(signal) {
  const response = await fetch("/index.md", { signal });
  if (!response.ok) throw new Error(`Could not read /index.md: ${response.status}`);
  return response.text();
}

/* Splits Markdown at one level of headings: [["Projects", "…"], ["Path", "…"]] */
function splitAt(level, markdown) {
  return markdown
    .split(new RegExp(`^${"#".repeat(level)} `, "m"))
    .slice(1)
    .map((part) => {
      const [title, ...rest] = part.split("\n");
      return [title.trim(), rest.join("\n").trim()];
    });
}

function toProject([name, body]) {
  const lines = body.split("\n").filter(Boolean);
  return {
    name,
    section: name.toLowerCase().replaceAll(" ", "-"),
    description: lines.filter((line) => !line.startsWith("- ")).join(" "),
    links: lines
      .filter((line) => line.startsWith("- "))
      .map((line) => line.slice(2).split(/: (?=https?:)/))
      .map(([label, url]) => ({ label, url })),
  };
}

const tools = [
  {
    name: "list_projects",
    description:
      "List Alex Yakir's projects, each with a description, its links, and the section of this page that shows it.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
    async execute(_input, { signal } = {}) {
      const { Projects } = Object.fromEntries(splitAt(2, await readPage(signal)));
      return JSON.stringify(splitAt(3, Projects).map(toProject));
    },
  },
  {
    name: "read_profile",
    description:
      "Read about Alex Yakir, design engineer: projects, path, teaching, awards, companies and what Alex did there, and contact details. Returns Markdown.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
    execute: (_input, { signal } = {}) => readPage(signal),
  },
  {
    name: "show_section",
    description:
      "Scroll the page to one section, so the person sees it. Use it to show a project, or where Alex worked.",
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", enum: sections, description: "The section to show." },
      },
      required: ["section"],
    },
    /* Scrolling changes nothing on the page. */
    annotations: { readOnlyHint: true },
    execute({ section }) {
      if (!sections.includes(section)) {
        return `There is no section "${section}". The sections are: ${sections.join(", ")}.`;
      }
      document.getElementById(section).scrollIntoView();
      return `The page now shows ${section}.`;
    },
  },
  {
    name: "set_theme",
    description: "Switch this page to its dark or its light look.",
    inputSchema: {
      type: "object",
      properties: { theme: { type: "string", enum: ["dark", "light"], description: "The look to switch to." } },
      required: ["theme"],
    },
    execute({ theme }) {
      if (theme !== "dark" && theme !== "light") return 'The theme is "dark" or "light".';
      /* The portrait is the theme switch (script.js). */
      if (document.documentElement.dataset.theme !== theme) document.querySelector(".portrait").click();
      return `The page is now ${theme}.`;
    },
  },
  {
    name: "add_email_to_form",
    description:
      "Put the person's email address in the form for updates about new tools, and show the form. It does not send it: the person presses the button. Use it only with an address the person gave for this.",
    inputSchema: {
      type: "object",
      properties: { email: { type: "string", format: "email", description: "The address the person gave." } },
      required: ["email"],
    },
    execute({ email }) {
      const field = document.getElementById("signup-email");
      field.value = email;
      field.scrollIntoView({ block: "center" });
      if (!field.checkValidity()) return `The form does not accept this address: ${field.validationMessage}`;
      return 'The address is in the form. The person can press "Get updates" to send it.';
    },
  },
];

if (modelContext?.registerTool) {
  tools.forEach((tool) => modelContext.registerTool(tool));
}
