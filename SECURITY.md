# Security policy

Observanda keeps research that people may not want anyone else to read: encrypted workspaces, recovery keys, agent keys, publishing credentials and private lab book content. Security reports are taken seriously and handled before other work.

## Supported versions

Observanda has no published release yet. Security fixes are made on the `development` branch, and each release will include every fix made before it. Once releases are published, only the latest release receives security fixes.

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report it privately through GitHub instead:

1. Open the repository's [Security tab](https://github.com/Seigr-lab/Observanda/security).
2. Choose **Report a vulnerability**.
3. Describe the problem, how to reproduce it, the Observanda version or commit, your operating system, and what someone could do by exploiting it.

Only the maintainers can see the report. Do not include real private records, passwords, recovery keys, agent keys or other credentials; use made-up examples instead.

## What happens next

- You receive an acknowledgement, normally within a week.
- The problem is investigated and, if it is confirmed, fixed. You are kept informed and may be asked for more details.
- When the fix is available, a security advisory describes the problem, the affected versions and what users should do. You are credited in it unless you prefer not to be.

Please give reasonable time for a fix before telling anyone else about the problem.

## In scope

- The Observanda desktop app and its local service, including workspace encryption, sign-in, backup and restore.
- The agent API and agent keys.
- Websites and PDFs that Observanda produces, including anything that could make private content public.
- Publishing to GitHub Pages, FTP, SFTP and other destinations, and the stored credentials they use.
- Observanda's anonymous problem reports.

Problems in third-party services (GitHub, Cloudflare, a web host) should be reported to those services. If Observanda uses one of them in an unsafe way, that is in scope.
