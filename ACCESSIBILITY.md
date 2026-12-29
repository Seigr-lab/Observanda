# Accessibility

Observanda should be usable by everyone who keeps a lab book, and the websites and PDFs it makes should be usable by everyone who reads them. This statement says what is in place today, what is known to be missing, and how to report a barrier.

## The app

Observanda is a desktop application for Windows, Ubuntu and macOS. Its window can be made as small as 800 × 600 pixels.

- **Text size and spacing.** Under **Preferences**, you can set the app's text size and line spacing.
- **Themes.** You can choose an app theme or make your own, with your own colours and fonts, for example for higher contrast. The app's interface uses the theme everywhere.
- **Languages.** The interface and Help are available in English, Catalan, Spanish, Norwegian Bokmål and Norwegian Nynorsk.
- **Keyboard and screen readers.** The app starts with a "Skip to main content" link, and its controls are standard web controls with labels.

## Websites and PDFs you make

- **Website checks.** The website editor's review checks the saved pages and stylesheets for accessibility problems, such as text contrast below the minimum and accessibility references to missing elements.
- **Image descriptions.** You can give each picture a description for people who cannot see it.
- **PDFs.** PDFs are checked automatically against PDF/UA-1, the accessibility standard for PDF.

Automatic checks find only some problems. A website or PDF still needs a person to review it with the tools its readers use, such as a screen reader or keyboard alone.

## Known limitations

- The app has not yet been audited as a whole with screen readers, keyboard-only use or speech input, so barriers are likely, especially in the visual editors for websites and PDFs.
- The app follows its own theme rather than the operating system's high-contrast mode.
- Observanda has no published release yet, so this statement describes the current development version.

## Report a barrier

If something in Observanda, or in a website or PDF it made, is hard or impossible for you to use, please tell us: open an [accessibility issue](https://github.com/Seigr-lab/Observanda/issues/new?template=accessibility.yml). Say what you were trying to do, what got in the way, and which assistive technology, operating system and Observanda version you use. Barriers are treated as defects, not as wishes.
