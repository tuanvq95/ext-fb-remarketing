<!-- @format -->

# Contributing to All Web Design Rules and Guidelines

Thank you for your interest in contributing to this project! Contributions of all kinds are welcome — typo fixes, content improvements, and new translations.

---

## HOW TO ADD A TRANSLATION

This guide is written in English, but it can help designers and developers all over the world. If you want to make it accessible in a new language, follow the steps below.

### STEP 1: CHECK FOR AN EXISTING TRANSLATION

Look at the [Translations section](./README.md#translations) in the README to make sure the language you want to add is not already covered.

### STEP 2: CREATE THE TRANSLATION FILE

1. Copy the main `README.md` file and rename it using only the language code, without the `README` prefix: `<language-code>.md`

   **Language code examples:**

   | Language             | File name          |
   | -------------------- | ------------------ |
   | English (original)   | `README.md`        |
   | Spanish              | `es-ES.md`         |
   | French               | `fr-FR.md`         |
   | German               | `de-DE.md`         |
   | Arabic               | `ar.md`            |
   | Japanese             | `ja-JP.md`         |

2. Translate all the content into the target language.

### STEP 3: MATCH THE MAIN ENGLISH VERSION STYLES

To keep every translation consistent, follow the exact same structure and styling as the main English `README.md`:

- Keep the **same section order** and **same heading levels** (`#`, `##`, `###`, `####`)
- Keep the same **tables**, **blockquotes**, and **lists**
- Keep **ALL CAPS headings** (e.g. `## TYPOGRAPHY`, `## COLOR`)
- Keep the `<!-- @format -->` comment at the very top of the file
- Keep all **URLs, image paths, and file links unchanged** (e.g. `./images/...`)
- **Do not** translate:
  - Code snippets and technical terms without a translation (e.g. `border-radius`, `max-width`)
  - Brand names and tools (e.g. Google Fonts, Unsplash, Figma)
  - The image `alt` attributes may be translated to match the new language
- Use **natural, native language** — the goal is text that reads as if it was originally written in that language

### STEP 4: ADD THE TRANSLATION TO THE README

Add your new translation to the [Translations table](./README.md#translations) in `README.md`:

| Language      | File                |
| ------------- | ------------------- |
| Your Language | [`xx-XX.md`](./xx-XX.md) |

### STEP 5: OPEN A PULL REQUEST

Once everything is done, commit your changes and open a pull request with a clear description of the language you added.

---

## OTHER WAYS TO CONTRIBUTE

- Fix typos and grammar mistakes
- Improve the wording of the rules
- Add examples or toolbox resources
- Report issues and suggestions

---

## CODE OF CONDUCT

Be kind and respectful to other contributors. We are all here to learn and share knowledge.
