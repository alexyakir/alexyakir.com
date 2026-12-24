---
name: functional-ui-kit
description: Build React interfaces with Functional UI Kit, 16 free components with a matching Figma library. Use when a React 18 project needs core components, or when design and code should share the same variable names.
---

# Building with Functional UI Kit

It has 16 React components: badge, button, checkbox, empty state, modal, notification, option group, popover, radio, select, status message, stepper, switch, text input, toggle and tooltip.

It needs React 18. It has no data table, date picker or charts, so use something else for those.

## Install

```
npm install functional-ui-kit
```

Import the styles once, then each component from its own path:

```jsx
import 'functional-ui-kit/style';
import { FuiButton } from 'functional-ui-kit/fui-button';

<FuiButton label="Save" hierarchy="primary" onClick={save} />
```

The path is the component's name with dashes: `functional-ui-kit/fui-text-input` has `FuiTextInput`.

## Props

Don't guess them. Read the types in `node_modules/functional-ui-kit/dist/<component>/index.d.ts`. Every component can also be tried in the [Storybook](https://alexyakir.github.io/functional-ui-kit/).

Most components are controlled: keep the value in state and pass it back in.

## Theme

- Dark mode: put `data-theme="dark"` on a parent element.
- Colors: override the CSS variables after the styles are imported, for example `--fui-color-brand`. All of them are in [theme-colors.css](https://github.com/alexyakir/functional-ui-kit/blob/main/src/css/theme-colors.css).
- The [Figma library](https://www.figma.com/community/file/1338456115232271694) uses the same variable names. Change a color in both.
