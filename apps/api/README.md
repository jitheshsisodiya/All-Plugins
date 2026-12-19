# Firm OS API: the platform server

The first piece of the platform server (Python, FastAPI, per [docs/03](../../docs/03-architecture.md)).
For now it holds one thing: a **read-only Zoho Books connection**.

## Status: built and tested against a recorded stand-in, not yet against real Zoho

| What | State |
|---|---|
| Sign-in to Zoho (OAuth 2.0 code flow, read-only scopes) | Built. Tested against a fake Zoho server only |
| Token storage | Encrypted at rest (Fernet), file readable only by its owner |
| List organisations | Built. Tested against a fake Zoho server only |
| Trial balance as at the time of reading | Built from the chart of accounts. Sign convention checked on one real organisation (see below); this server itself has not yet called real Zoho |
| Disconnect (revokes at Zoho) | Built. Tested against a fake Zoho server only |
| Staff sign-in, per-client permissions | **Not built.** The server refuses to run unless `FIRMOS_ENV=development`, and should only be run on your own computer, bound to `127.0.0.1` |
| Website screen | Built: Integration Hub → Zoho Books. Point it at `http://localhost:8000` and set `FIRMOS_WEB_ORIGIN` to the site's address (for example `https://jitheshsisodiya.github.io` or `http://localhost:5173`) |
| Hosting | **Not done.** Until it is, the website reaches only a server on the same computer |

Nothing here writes to a client's books. The scopes asked for are `ZohoBooks.settings.READ` and
`ZohoBooks.accountants.READ`.

## What Zoho's API offers, and what we do with it

From Zoho's Books v3 OpenAPI spec (downloaded from zoho.com, 46 files):

- **No trial-balance or reports endpoint.** The trial balance is built from
  `GET /chartofaccounts?showbalance=true`, which gives each account's `current_balance`.
  That makes it a balance *as at the time of reading*, not as at a chosen date.
- **The sign of `current_balance` is not documented**, nor whether a parent account's balance includes its
  sub-accounts. The builder tries each reading (positive on the natural side or positive = debit;
  parents included or left out) and keeps one only if it balances. Anything else is reported as
  `not-balanced` or `ambiguous`, never silently "fixed".
- **Checked on 19 December 2026** on one live Zoho Books (India) organisation, read-only through the
  Zoho Books connector linked to the user's Claude account (no figures were saved): 106 accounts,
  31 with a balance, and the trial balance balanced to the paisa only with **positive = the account's
  natural side**. Parent accounts showed a zero balance while their sub-accounts carried the amounts,
  so parents do **not** roll up their sub-accounts. Some asset and liability accounts were negative,
  which the builder moves to the other column. The check stays in the code: one organisation is not proof.
- Every Books call needs `organization_id`; one Zoho login can see several organisations.
- The spec's security scheme shows the implicit flow. This server uses Zoho's code flow for
  server-based clients instead, so the token never reaches a browser and can be refreshed.
- The spec lists only the US host (`www.zohoapis.com`). The India hosts (`accounts.zoho.in`,
  `www.zohoapis.in`) and the others in `dc.py` follow Zoho's published pattern and are untested here.

## Run it on your own computer

1. In the Zoho API Console for your data centre (India: <https://api-console.zoho.in>), add a
   **Server-based Application**. Set the redirect URI to
   `http://localhost:8000/integrations/zoho-books/callback`.
2. Copy `.env.example` to `.env` (git-ignored) and fill it in. Make a token key with
   `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
   Keep the client secret and the token key out of source code, chat and GitHub.
3. Install and start:

```bash
cd apps/api && python3 -m venv .venv && .venv/bin/pip install -e '.[dev]'
```

```bash
cd apps/api && .venv/bin/uvicorn firmos_api.app:app --host 127.0.0.1 --port 8000
```

4. Open <http://localhost:8000/integrations/zoho-books/connect> and approve in Zoho.
   Use a test organisation, or a Zoho user with a read-only role, the first time.
5. Then:
   - `GET /integrations/zoho-books/status`
   - `GET /integrations/zoho-books/organizations`
   - `GET /integrations/zoho-books/organizations/{organization_id}/trial-balance` (amounts in paise)
   - `POST /integrations/zoho-books/disconnect` with `{"confirm": "disconnect"}`

   The API is also browsable at <http://localhost:8000/docs> in development.

## What is kept out of logs and URLs

Tokens, the client secret and Zoho's sign-in code travel only in request bodies and headers.
Outgoing request URLs are not logged, and the access log drops query strings. Errors pass on
Zoho's message but never a token.

## Tests

```bash
cd apps/api && .venv/bin/pytest -q
```

`tests/fake_zoho.py` stands in for Zoho's sign-in and Books servers, answering in the shapes the
spec documents. Passing tests prove this server's side, not Zoho's.
