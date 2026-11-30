---
name: yonder-page
description: Make a document, artifact, app, page or visual that explains a topic in an easy way, and show it in the Canvas tab of Yonder with show_app. Use when the user says "create a document", "make an artifact", "make an app", "show me a visual", "make a page", "put it in the Canvas", or asks to see results as a page.
---

# Yonder page

When the user asks for a document, an artifact, an app, a page or a visual,
make one HTML page and show it in the Canvas tab of Yonder. Do not only
write a markdown file, and do not open the page in the browser of the
computer.

## Steps

1. Collect the facts first, from the research of the task and the files of
   the project. Do not make up numbers. Read the data again if it can be stale.
2. Write one HTML file of 1 MB or less, with its CSS and scripts inside. Put it
   in a temporary folder, or next to the research when the user keeps it.
3. Call the tool `show_app` of Yonder (the MCP server `yonder`) with `path`,
   a `title` of two to five words, an `icon` (follow the SVG rules of the
   tool), and `agent` set to your number in Yonder.
4. To change the page, call `show_app` again with the same `title`. Yonder
   adds a new version and keeps the old one.
5. Take a screenshot at 393 px wide with a headless browser, and close the
   browser after it. Check the screenshot for clipped, wrapped or overlaid
   text. Do not name the PNG in the final message. Name the path that
   `show_app` gives: the chat of Yonder shows it as a card that opens the
   page.

For a page that needs a lot of new research, call `build_app` instead. It
starts a new agent that builds the page.

## The page

- Phone first: a frame of 393 x 707 CSS px, dark look, no safe area.
- Use the CSS variables of Yonder, each with a fallback: `--bg`, `--text`,
  `--muted`, `--line`, `--accent`.
- Put the answer first: one short block that says what to do.
- Then the details: short sections, cards, tables of 2 to 4 columns.
- Draw charts as inline SVG, not as pictures.
- Give the links that the user acts on, such as booking pages and sources.
- Write short sentences. No filler.
- Show the date of the data, and say what was not checked.
