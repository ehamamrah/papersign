# Security Policy

PaperSign handles signed documents and personal data, so security reports are taken seriously.

## Reporting a vulnerability

**Please don't open a public issue.** Report it privately through
[GitHub's private vulnerability reporting](https://github.com/ehamamrah/papersign/security/advisories/new)
(Security tab → "Report a vulnerability").

Please include:

- what an attacker can do, and what they need first (e.g. a member account, a signing link)
- steps or a proof of concept to reproduce it
- the version or commit you tested

You can expect an acknowledgement within a few days. A fix will be developed privately and
released, and you'll be credited in the advisory unless you'd prefer not to be.

## Supported versions

Security fixes go into the latest release and `main`.

## Scope

In scope: the backend API, the web app, the signing flow, the generated PDFs and the provided
Docker/nginx configuration. Out of scope: deployments that expose the backend or database
ports publicly against the [production checklist](README.md#production-deployment), and
volumetric DoS attacks.

How PaperSign protects data is described in the README's [security model](README.md#security-model).
