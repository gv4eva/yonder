# site

The shared content of yonder.so. The landing page of yonder.so is in a private repository, and it reads this folder at
build time, so the site, the README and the app say the same thing and nobody keeps a second copy.

| File | What it is | Who reads it |
|---|---|---|
| `faq/en.md` | The questions and answers, in English. | The FAQ of the home page, the question box of the site, and the `about_yonder` tool of the bridge. |
| `faq/<lang>.md` | The same FAQ in each other language of the site: `es`, `fr`, `de`, `pt`, `it`, `ja`, `ko`, `zh`, `hi`. | The FAQ of the home page in that language. |
| `llms.txt` | The summary of Yonder for search engines and LLMs. | Served at https://yonder.so/llms.txt, and read by the question box. |

## Edit the FAQ

1. Edit `faq/en.md`. Each item is a `## question` line, then the bold lead on one line, then the detail on the next
   line. Links are plain markdown. A link to a path, such as `/docs/`, opens that page of yonder.so.
2. Make the same change in each `faq/<lang>.md`, with the items in the same order. A language file with a different
   number of items shows the English FAQ until it is fixed.

## When a change goes live

The site reads this folder on the `dev` branch at its next deploy. A change only in this folder starts no release of
the apps.
