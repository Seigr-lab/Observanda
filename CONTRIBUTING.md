# Contributing to Observanda

Thank you for helping. Observanda is a desktop application for keeping lab books and turning them into websites and PDFs, and every contribution, from a clear bug report to a translation fix, makes it better for the people who use it.

Please read the [code of conduct](CODE_OF_CONDUCT.md) first. Security problems are never reported in public: follow [SECURITY.md](SECURITY.md).

## Ways to help

- **Report a bug.** Open an [issue](https://github.com/Seigr-lab/Observanda/issues/new/choose) with the bug report form. Say what you did, what you expected and what happened, with your Observanda version and operating system.
- **Suggest an improvement.** Use the feature request form and describe the work you are trying to do, not only the change you have in mind. That helps find the solution that fits the whole product.
- **Report an accessibility barrier.** Use the accessibility form; see [ACCESSIBILITY.md](ACCESSIBILITY.md).
- **Improve a translation.** The interface and Help exist in English, Catalan, Spanish, Norwegian Bokmål and Norwegian Nynorsk. Wording that sounds unnatural to a native speaker is worth reporting or fixing.
- **Contribute code or documentation** through a pull request, as described below.

Whatever you post is public. Use examples that contain no private work, personal data or credentials.

## Before you write code

For anything larger than a small fix, open an issue first and describe what you want to change. Observanda is one product: a lab book record can become a website page and a PDF, so a change in one place often affects others. Agreeing on the approach first saves you work.

## Set up

Observanda runs on the exact Node.js version in `.nvmrc`, and needs PostgreSQL 16, 17 or 18 when running from source. The [README](README.md#install-and-run) explains how to install both.

```
npm ci              # install the locked dependencies
npm start           # open Observanda in your browser
npm run desktop     # open the desktop app
npm run check       # run the checks
```

## Tests

Tests live in `test/`: native tests are `test/*.test.js` and browser tests are `test/browser/*.spec.js`. Run the tests that cover your change, one file at a time:

```
node scripts/test.js test/<name>.test.js
node scripts/test.js --browser test/browser/<name>.spec.js
```

Each run starts its own PostgreSQL database in the git-ignored `test/run/work` folder and never touches your own workspaces. The full suite also runs in GitHub Actions on every pull request; some of its tests take a long time, so there is no need to run all of it locally.

Add or update tests with every change in behaviour, and read an existing test before relying on it.

## How the code is written

- **All visible text comes from the locale files** in `src/web/locales/<language>/`, in all five languages (`ca`, `en`, `es`, `nb`, `nn`). Never write user-facing text directly in code. A new catalogue is registered in `src/web/locales/catalogues.json`. `test/localization.test.js` checks that every language is complete.
- **The app's colours, fonts and spacing come from theme tokens** (`--ui-*` CSS variables), so every user theme applies everywhere. Never hard-code a colour or font in the app's interface.
- **Private content stays private.** Lab book content reaches a website or PDF only through the publication rules that respect each record's sharing choice. Never read lab book material for an output any other way.
- **Stored formats are read tolerantly.** Data written by one version must stay readable by others: keep unknown fields, never rewrite stored data silently.
- **Fix in place.** Extend and correct existing modules instead of adding a second way to do the same thing.
- **Text in the product is general.** It speaks to anyone who installs Observanda, in plain words.

## Pull requests

1. Fork the repository and create a branch from `development`.
2. Keep each pull request to one purpose. Unrelated fixes go in separate pull requests.
3. Write commit messages in plain words that say what changed and why.
4. Update the in-app Help (`src/web/locales/<language>/guide.json`) and the README when the change affects what users see or do.
5. Open the pull request against `development` and fill in the template.

A maintainer reviews every pull request. You may be asked for changes; a pull request may also be declined if it does not fit the product's direction. Please don't take that personally.

## License of contributions

Observanda is licensed under the [Hippocratic License 3.0](LICENSE.md). By contributing, you agree that your contribution is licensed under the same terms, and you confirm that you have the right to contribute it.
