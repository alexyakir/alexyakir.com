---
name: shadow-stack-css
description: Give an interface smooth CSS box shadows that match each other, using Shadow Stack. Use when someone wants shadows, elevation tokens or a sense of depth, or when the shadows in a design look inconsistent.
---

# Matching CSS shadows with Shadow Stack

Shadow Stack has 16 ready-made sets of CSS box shadows. Each set has four variables, `--shadow-1` to `--shadow-4`, all cast by one light. The number is how high a surface sits above the page.

## Get the CSS

With MCP tools: connect to `https://shadowstack.alexyakir.com/mcp` (Streamable HTTP, no key).

- `list_shadow_sets` says how each set looks.
- `get_shadow_set` returns the CSS of one set.
- `compute_shadow_set` computes a new set from a light position, a strength and a color.

Without MCP: open `https://shadowstack.alexyakir.com/llms.txt`, choose a set, and open its page, for example `https://shadowstack.alexyakir.com/stack/neutral-default.md`. The full CSS is in it. For a light, strength or color of your own, open `https://shadowstack.alexyakir.com/api/shadows?light_x=-120&light_y=-120&strength=0.2`. All its options are in `https://shadowstack.alexyakir.com/openapi.json`.

If the person didn't describe a look, use `neutral-default`.

## Add it to the project

1. Paste the variables, unchanged, where the project keeps its design tokens. The four shadows are computed together, so changing one by hand breaks the match.
2. Give each raised surface the shadow for its height:

| Surface | Shadow |
| --- | --- |
| Lies flat on the page | none |
| Header or toolbar | `var(--shadow-1)` |
| Main panel or card | `var(--shadow-2)` |
| Widget on top of a panel, dropdown | `var(--shadow-3)` |
| Dialog or floating card | `var(--shadow-4)` |

3. Remove the old `box-shadow` values on those surfaces, so there is one light on the page.

## Check

- A surface on top of another has a higher number than the one under it.
- No raised surface still has a shadow written by hand.
- The background is light enough for the shadow to show. On a very dark page, shadows are hard to see.
