![Observanda](observanda_banner.png)

# Observanda

[![Hippocratic License HL3-FULL](https://img.shields.io/static/v1?label=Hippocratic%20License&message=HL3-FULL&labelColor=5e2751&color=bc8c3d)](LICENSE.md)
[![Sponsor Observanda](https://img.shields.io/badge/Sponsor-Observanda-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/Seigr-lab)

**A desktop lab book for documenting your work, keeping the evidence behind it, and publishing the parts you choose as PDFs and websites.**

Observanda keeps everything about a piece of work in one place: written records, original files, measurements and datasets, figures, project tools, and the documents and websites you make from them. It suits an engineering prototype, a research or field notebook, teaching material, a studio or music journal, a historical study or a personal project. You can start with a few notes and photographs. You can also connect methods, repeated attempts, datasets, reviews and results as the work grows.

You decide how much structure you need. A journal can stay a journal: hypotheses, formal criteria and pass/fail outcomes are optional.

## What Observanda does, in short

- **Lab books** with rich records, revisions, drafts and precise links between them.
- **Evidence** kept with the work: original files, datasets, calculations and figures that remember their source.
- **Tools** you switch on when you need them: calculator, stoichiometry, spreadsheet, chemical structures, inventory, planning, timeline.
- **PDF editor** for reports and printed documents, including archival and accessibility checks.
- **Website editor** for independent websites, published to a folder, a ZIP file, GitHub, or your own server (SSH, SFTP, FTP/FTPS).
- **Sharing and review**: encrypted shared lab books, live collaboration between installations, organizations and teams, and signed reviews.
- **Agent API** so local programs and AI agents can read and write your lab books with keys you issue and can revoke.
- **Your own computer, your own data**: no Observanda account or cloud service is needed.

## Your computer, your data

Observanda is a desktop application. Each workspace sits in a folder you choose, and its data stays there. **Everyday work needs no Observanda account, subscription or hosted server.** Nothing leaves your workspace until you share or publish it.

- **Work offline.** After installation you can write, organize records, keep evidence and use the tools without an internet connection.
- **Everything included.** The desktop app comes with its own service and its own PostgreSQL database runtime and manages them for you. Each workspace has its own private database, kept inside the workspace, so there is no separate database server to run. An organization that prefers its own PostgreSQL server can start Observanda with `OBSERVANDA_DATABASE_URL` set to it instead.
- **Encrypted by default.** New workspaces are encrypted. You open one with a password or from computers you authorize, and you keep a separate recovery key.
- **Portable.** Back up and restore workspaces, move or copy a whole workspace, and move or copy single projects and lab books between workspaces, with their records, history and original files. A workspace can travel on an external disk or go to a colleague.
- **You choose what goes out.** Each part of a record, file or result can be marked for websites, for PDFs, or kept private. Published PDFs and websites can be read without Observanda.

You control where the work lives, who can open it, how it is backed up and what is released. Protecting your computer and keeping working backups remain your responsibility.

Network connections are used only for the features you choose, such as a publishing destination, an external calendar, collaboration with another installation, or anonymous problem reports.

## Alpha release

**Observanda is an Alpha release.** It still needs wider testing, and some workflows are unfinished. Expect bugs and changes in behaviour; this is not a stable release.

Testing is incomplete across operating systems, network storage, large workloads and publishing destinations. Shared authoring also has unfinished workflows.

While evaluating the Alpha, work on copies of important material, keep independent backups, and check exported or published material before sharing it.

## How work is organized

**Workspace → Projects → Lab books → Records**

Use separate workspaces for personal work, a studio, a laboratory or an organization. A project holds several lab books, each following its own subject or activity.

A lab book is a collection of related records: a design notebook, field diary, course journal, maintenance log or recipe collection. The name does not limit it to laboratory work.

Start a lab book blank or from one of the lab book types, and adapt the record types and fields. Lab books in the same project can use different structures. The lab book types are:

Analytical and quality control · Arts and creative practice · Audio software and VST · Beekeeping · Biosafety and containment · Clinical and medical · Computing and IT · Crime and forensic · Educational · Environmental and agricultural · Historical and archival research · Music · Physical prototyping · Research and development · Software development

A type provides record structure. It does not provide specialist analysis, clinical governance or regulatory validation.

The side menu holds **Dashboard**, **All records**, **Tools** and **Help**, then your pinned tools, the areas you have turned on (such as **Website editor**, **Publishing** and **PDF editor**), the **Projects** tree, and **Workspaces** and **Preferences**. **Find anything** (Ctrl+K) searches places, settings, tools and records across the workspace.

## Write, read and connect

- **Compose rich records.** Combine formatted writing, headings, tables, equations, code blocks, citations, images and figures.
- **Draft, then save.** A new record or change stays a draft until you save it. Unfinished drafts can be found again under **Review drafts**.
- **Link precisely.** Link records, methods, runs and results, or a particular section, table, equation, figure or citation. Choose the current version or an exact saved revision.
- **Follow the history.** Every saved revision is kept, so you can see how writing, evidence and interpretation developed.
- **Read across a lab book.** Browse whole records without opening the editor, search and filter, and follow related work and incoming references.

## Keep evidence with the work

Keep original images, recordings, instrument output, source documents and other files next to the observations and interpretations they support. Record preparations, methods, conditions, repeated attempts and assessments, including unsuccessful, partial or inconclusive attempts.

The original file, the dataset read from it and the conclusions stay separate but connected:

- **Datasets.** Import tables and typed datasets. Describe columns, units, missing values and exclusions, and keep the original values and their source.
- **Exact numbers.** Large integers and values written in other bases are kept exactly, not silently turned into ordinary floating-point numbers.
- **Calculations.** Derived columns, conditional calculations, joins, reusable calculation recipes and calculation graphs, each with its saved inputs.
- **Statistics and signals.** Grouped summaries, quantiles, Pearson correlation, linear and weighted affine fits, Fourier spectra, cumulative-sum (CUSUM) analyses, and first-order propagation of statistical uncertainty.
- **Frames and clocks.** Coordinate frames with affine transformations, and clock synchronization models.
- **Comparisons.** Compare retained results, showing missing, excluded, unresolved and mismatched observations.
- **Figures.** Multi-panel figures with annotations, intervals and boundaries, drawn from datasets. **Import data from a file** in the figure dialog starts from an original file.
- **3D figures.** Surfaces you can turn, cut and compare, one at a time, superposed or side by side. Import them from a table, a file or a dataset. Readers see which values were measured, calculated or filled in between, and a missing value stays an open place. Websites and PDFs show a picture, and you can let website visitors turn the figure. Once a lab book holds a 3D figure, earlier versions of Observanda cannot open that lab book.
- **External analyses.** Keep their methods, inputs, outputs and tool versions. Observanda never runs imported scripts.

Calculations keep their methods and precision rules. Some operations are exact; others need an explicit approximation. A calculation, a matching file hash or a signed review does not by itself make a result scientifically correct.

### Bring existing work in

- **Attach files** to any record, or import tables and datasets.
- **Import an external logbook** from **Workspaces**. Observanda inspects a declared source inventory, keeps the originals privately, lets you review the mapping, and applies the result with its provenance. It needs a compatible source declaration; it is not a universal importer.
- **Intake for recurring work.** Proposals can add new evidence, analysis results or amendments to a saved record. Preview, staging and applying are separate steps, with saved receipts and resumable jobs. A folder watcher reports proposals but never applies them by itself.

## Tools you switch on

Open **Tools** to enable, pin and open the tools you need. The ones you don't enable stay out of the way.

| Tool | What it does |
| --- | --- |
| Scientific calculator | Expressions, units, statistics, and exact integer and fractional base conversion. |
| Stoichiometry | Molar masses, solutions, limiting reagents and reaction yields. |
| Spreadsheet | Tables and formulas, and delimited-file imports that keep the original values. |
| Chemical structures | SMILES structures and molecular fragments from CDXML drawings, with the original files kept. |
| Inventory | One inventory for the whole workspace: materials, equipment and software, suppliers, purchases and costs, stock movements, reservations and bills of materials. Items entered in the wrong place move, one or many at once, to another project or workspace; items entered by mistake can be deleted. |
| Planning | Calendars, events, tasks, prerequisites and equipment bookings. |
| Timeline | A chronological view across chosen projects and lab books. |
| Organizations & teams | Members, verified invitations, shared lab books and online collaboration. |
| Collaboration | Verified contacts, encrypted review exchange and signed record reviews. |
| Sample analysis | Sample registers, analysis results and result sheets, with readiness rules for lots and equipment. Once turned on, it has its own entry in the side menu. |
| Website editor, Publishing and PDF editor | Described below. |

## PDFs and printed documents

The **PDF editor** makes independent documents that combine your own text with chosen material from projects and lab books: observations, tables, figures and images. Each saved edition is kept, and an earlier edition can be restored.

- **Layout.** Set page size, margins, columns, fonts, headers and footers. Place images with captions and alternative text, add notes and endnotes, and reuse saved layouts.
- **Checks.** Measured overflow, image resolution and link destinations are checked before export.
- **Archival output.** PDF/A-2u output, checked independently before it is saved.
- **Accessibility.** Automated PDF/UA-1 checks. A human accessibility review is still needed.
- **Print.** Trim, bleed and crop marks, and the printer's ICC colour profile kept as the output intent. This is not PDF/X certification.
- **Private or public.** A private edition is for you; a public edition needs each included section reviewed, and any later change needs a new review.

## Websites

The **Website editor** builds independent websites: a personal site, portfolio, field guide, project journal, course, handbook or laboratory site. Each website has its own pages, styles, pictures and files. The editor works on those files even when the lab books themselves are not open.

**Start a website.** Choose **New website**, then:

- **A blank website**, with a starting layout: blank, research journal, project portfolio, handbook or documentation, course, or laboratory.
- **An existing website folder** or **a website ZIP file.** Every page, stylesheet, picture and script is checked before anything is copied, and each file that cannot be accepted is listed.

**Edit visually.** The editor shows the live page, with **Site tools** on one side and the selected part's properties on the other. Site tools are grouped:

- **This page:** **Elements** places text, images, galleries, audio and video, buttons and download links, and ready-made sections. **Layers** shows the page's structure. **Lab book content** places records you have shared for websites. Select a gallery or a recording on the page to change it.
- **Website:** **Website pages**, **Website menu**, **Website logo**, **Header, footer and sidebar**, and **Media library**, which lists every picture, recording and file of the website with where it is used. It deletes what nothing uses, and renames or replaces a file while every page that uses it follows. **Cookies and privacy notice** checks what the website stores on visitors' devices (its pages, the videos, music players and maps from other websites on them, its forms and, at its public address, what its host sets) and sorts it as strictly necessary, preferences, statistics or marketing. It writes a standard notice in the website's language, also for a website with only strictly necessary cookies or none, that you edit like any page and show as a banner, a corner box, a pop-up, a short footer link that opens it, or a page of its own. Visitors accept, reject or choose by kind, and players and maps of a kind not accepted load only when asked. It needs no server code, so it works on GitHub Pages and any server. **Scripts** (with the optional **Website scripts** module turned on in **Preferences → Modules**, under Publishing; off by default): a website's own switch lets its pages load the website's own JavaScript files and scripts from https addresses you list. Inline code, `on…` attributes and `javascript:` addresses are never run, each page's security policy allows exactly the addresses it loads scripts from, and every script passes the same private-text check as other public files. Scripts publish to every destination.
- **Scripts:** off for every website by default. Turn on the optional **Website scripts** module under **Preferences → Modules**, then switch scripts on for one website in its **Scripts** section. Its pages may then load the website's own `.js` files and scripts from https addresses you list; code written inside a page is never run, and each page's security policy allows exactly the addresses it uses. Scripts work with every destination.
- **Design:** **Site appearance**, **Themes**, **Style library** and **Export or import design**.
- **History:** **Version history**.
- You can also edit the HTML and CSS directly.

**Place lab book work safely.** In a record, choose what may appear on websites; anything not chosen stays private, and a record whose progress is still **Draft** is never published. Placed content follows those choices. If you later share a private methods section, it appears in the placed record. If you withdraw a permission, the content leaves the page and the next publication. Edits made in the editor belong to the website and never change the lab book.

**Publish.** The **Publishing** page in the side menu lists every website with its destination, its last publication and whether it has changed since, and every PDF document with its last export. A website's **Publish** button opens its publishing panel:

- **Publishing destination:** GitHub (optionally as GitHub Pages), or your own server over SSH, SFTP or FTP/FTPS, using server logins you set up once under **Preferences → Integrations**.
- **GitHub sign-in:** under **Preferences → Integrations**, **Sign in with GitHub** shows a one-time code to enter on GitHub, which names the app you authorize Observanda, published by Seigr Lab. The app publishes only where you install it (**Choose where Observanda may publish**): on your account or an organization, with all its repositories or only those you choose, and a repository Observanda creates is added to it. The sign-in renews itself and stays encrypted on this computer; Observanda holds no GitHub secret, and Seigr Lab receives nothing. **Other ways to sign in** keeps Git Credential Manager and a temporary token for organizations that allow only those.
- **Before publishing:** **Check website** finds problems such as missing alternative text or an empty gallery. **Review** asks others to approve the exact saved edition, and publishing can require that approval. **Search and sharing** sets the public address, search indexing, sitemap, preview image and language versions. Language links and the sitemap need the public address; when the publishing destination already knows it, one click fills it in.
- **Publish:** **Publish update** sends the changes to the destination. **Publish to folder** writes the site to a local folder. **Download website ZIP** gives you the files.
- **Page security:** in **Publish**, **Let published pages load only what they use** makes each published page tell visitors' browsers to load only the website's own files, the addresses its forms send to, the players and maps it embeds, and the addresses listed in **Scripts**; anything else that gets into a page is blocked. It is on for new websites and off for websites made before it existed, until you turn it on. Websites with Cloudflare settings also allow Cloudflare Web Analytics, and the **Cloudflare** section warns when Rocket Loader or JavaScript detections would break the website's scripts.
- **Publish page:** the first choice in **Publish**, sends only the open page once the whole website has been published, so one change goes live without waiting for the others. Style sheets, scripts or pictures that other published pages also use are named first and sent only if you choose. Published pages it links to that are not live yet, such as its language versions, are named and go with it; a link to a draft or private page stops it. Nothing is removed from the live website.
- **Releases** compares the saved website with the edition last published, lists what an update would add, change or remove, and lets you republish an earlier release. **Withdraw publication** replaces a publication with a withdrawal notice. Only files Observanda wrote are removed.
- **Archive a website:** **Websites → Manage website**, action **Archive**, takes a website out of the list. Websites are archived, never deleted: an archived website keeps its pages, pictures and saved versions, and **Archived websites** brings it back with **Restore**. Archiving leaves the published website as it is, so choose **Withdraw publication** first to take it off the internet. Observanda never deletes a GitHub repository or a folder on a server; delete a repository on GitHub, under the repository's **Settings**, with **Delete this repository**.
- **Cloudflare:** connect your Cloudflare account once under **Preferences → Integrations** with an API token you create. Each website's **Cloudflare** section in Site tools can then clear Cloudflare's cache of exactly the files a publication changed, show cookie-free visitors and Core Web Vitals per page from Web Analytics, compare the DNS records its address needs and add or update one after you confirm it, and name the Cloudflare settings that change its pages. The token stays encrypted on this computer, and Observanda contacts only Cloudflare's own API.

A download is published only while a published page links to it, so a file linked from a private draft stays private. Observanda publishes uploaded files exactly as given and cannot inspect their contents for private information.

Publishing chosen work never publishes the whole workspace, and visitors do not need Observanda. Copies that others have already downloaded cannot be withdrawn.

## Sharing, collaboration and review

- **Shared lab books.** Send an encrypted copy of a lab book to confirmed members of your organization. Members with editing permission return their changes, and you review changes and conflicts before accepting them.
- **Online collaboration.** Connect installations directly. One installation hosts, and must stay open and unlocked while others work with it.
- **Organizations & teams.** Membership and verified invitations. Joining a team does not by itself grant access to any workspace or lab book.
- **Signed reviews.** Ask for digitally signed reviews, including witnessing, of specific saved record revisions. A review records exactly what was examined, and later changes stay distinguishable from it.

Removing someone's access stops what they can do from then on. It cannot erase copies they already hold.

## Agents and automation

Observanda has a local **agent API** so programs and AI agents can work with your lab books.

- **Keys.** Under **Preferences → Agents**, issue agent keys for a whole workspace, one project or one lab book. Each key is read-only or read-write, can have an expiry, and can be revoked.
- **Discovery.** While it runs, the app writes its address to `.observanda/preferences.json.device-key.agents/endpoint.json` in your home folder, and describes its API at `/api/v1/openapi.json` on that address, including a step-by-step guide to its commands. The address changes each time the app starts.
- **Command line.** From a source checkout, `node src/cli.js` opens the app; its other commands are `init`, `validate`, `build`, `inventory`, `intake` and `api` (which prints the running app's API address). `node src/cli.js --help` lists their options. The installed desktop app does not add a command to your system.

## Make it yours

- **Languages.** The interface and Help are available in English, Catalan, Spanish, Norwegian Bokmål and Norwegian Nynorsk. Your own records are never translated.
- **Appearance.** Choose an app theme or make your own (colours, fonts, corner roundness, spacing), and set the app's text size and line spacing. Upload your own fonts. The app's appearance is separate from your website and PDF designs.
- **Modules.** Turn whole areas, such as inventory or planning, on or off for a workspace under **Preferences → Modules**.

## Examples

Each of these can start with one project and one lab book, using only the features that help.

| Project | What you could document | What you could make from it |
| --- | --- | --- |
| Engineering prototype | Design decisions, components, bills of materials, assembly photographs, firmware sources, test conditions and repeated measurements. | A test report, an assembly guide or a website showing chosen development stages. |
| Laboratory method development | Samples, preparation steps, instrument exports, calibration references, unsuccessful attempts and comparisons of results. | A method document with traceable figures and a signed review of a saved revision. |
| Field ecology or an apiary | Seasonal observations, site visits, hive inspections, photographs, recordings and environmental measurements. | A field notebook, a seasonal PDF summary or a public nature journal. |
| Teaching or study | Reading notes, citations, worked examples, practical activities, datasets and reflections. | Course notes, a student project book or a course website. |
| Art, design or music | Material studies, sketches, drafts, recording takes, critiques and equipment settings. | A process journal, an illustrated PDF or a portfolio website, with working notes kept private. |
| Software or instrument development | Requirements, design alternatives, source snapshots, test logs and analysis results. | Technical documentation linking an observation to its source and test evidence. |
| Historical research | Sources, transcriptions, archive references, photographs and interpretations. | A study with citations, or a website presenting chosen sources. |
| Home workshop or hobby | Repairs, parts, recipes, fermentation batches, garden or night-sky notes. | A personal reference, a printable procedure or a small website. |

A small project can stay simple: record a repair, attach before-and-after photographs, note the replacement part and write what worked. Add fields, inventory links or templates only when they become useful.

## Getting started

1. **Create a workspace** in a folder you choose, set how it is opened, and keep the recovery key somewhere safe.
2. **Create a project and a lab book**, blank or from a lab book type.
3. **Write one record**: what you did, what you observed and what is still uncertain. Attach original files when they help.
4. **Connect the next piece of work**: a related record, a method, a dataset or a figure.
5. **Back up, then share deliberately**: make a PDF, a website or a shared lab book with only the intended material.

**Help** in the side menu opens the full guide. It works offline, can be searched, and explains each workflow and its limits. Complete documentation will also be published on a dedicated website.

## Backup and recovery

- **Back up.** Encrypted backup and restore are built in. Keep backups and recovery material apart from the working copy.
- **Test a restore.** Once a backup is verified, restore it into a separate location and check representative records, revisions and original files.
- **Set up recovery early.** Resetting the app's preferences cannot open a workspace whose password and recovery key are lost. Encryption protects stored content, but an unlocked computer still needs protecting.

## Install and run

No packaged release has been published yet. Installers can be built from source, each on the system it is for: Windows x64 (installer), Ubuntu 24.04 x64 (deb package) and macOS x64 or arm64 (dmg). Observanda is a desktop application, and its window is at least 800 × 600 pixels. The installers include their own PostgreSQL 17 runtime.

To run from source, use the Node.js version in `.nvmrc` (24.22.1). With nvm-windows in PowerShell, run `nvm install (Get-Content .nvmrc)` then `nvm use (Get-Content .nvmrc)`. With nvm in a POSIX shell, run `nvm install` then `nvm use`. Check your selection with `node scripts/node-version.js`, then:

```
npm ci              # install the locked dependencies
npm start           # open Observanda in your browser
npm run desktop     # open the desktop app
npm run check       # run the checks
```

Running from source needs PostgreSQL 16, 17 or 18. Observanda uses one it finds on your `PATH` or in the usual installation folders. If there is none, on the first start it downloads PostgreSQL 17 on Windows x64 (checking the archive's checksum), installs `postgresql@17` with Homebrew on macOS, or installs PostgreSQL with `apt-get` or `dnf` on Linux (which asks for `sudo`).

To build the desktop app, run `npm run prepare:desktop`, then `npm run package:desktop`. Installers are written to `dist/installers`. On Linux and macOS, `prepare:desktop` also needs the reviewed media and Git runtimes it bundles, given as `npm run prepare:desktop -- --media <folder> --git-runtime <folder>`.

## Support Observanda's development

You can support development by [becoming a sponsor on GitHub](https://github.com/sponsors/Seigr-lab). Sponsorship pays for development time, testing and documentation.

## Help and feedback

Use **Help** in the app for the offline guide. Report bugs or suggest improvements through [GitHub Issues](https://github.com/Seigr-lab/Observanda/issues). Use examples that contain no private work or credentials. Report security problems privately as [SECURITY.md](SECURITY.md) describes, and accessibility barriers as [ACCESSIBILITY.md](ACCESSIBILITY.md) describes. To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md).

**Anonymous problem reports** are off until you turn them on in **Preferences > General**. When they are on, Observanda sends Seigr Lab's report service a short report when something goes wrong: the kind of error, the place in Observanda's own code where it happened, how often, the day it was first seen, the Observanda version and the type of computer. Reports never hold records, files, names, folders or anything you typed. The service files each problem once as a public GitHub issue labelled *automatic report* and does not keep your internet address. **Show what is sent** lets you read the exact report first, and turning reports off deletes anything still waiting.

A report or suggestion does not guarantee a response, fix or delivery date. There is no support contract or service-level commitment.

## License

Observanda is available under the **Hippocratic License 3.0, full version (HL3-FULL)**, which includes ethical conditions on use and distribution. See [LICENSE.md](LICENSE.md) for the complete terms.

**The software is provided as is, without warranty or guarantees**, as set out in the license.
