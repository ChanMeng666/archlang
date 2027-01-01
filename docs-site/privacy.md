# Privacy

ArchLang collects as little as it can. This page says what happens to data.

## Who we are

ArchLang is an open-source project run by Chan Meng. The same publisher offers the npm packages,
these sites, the hosted endpoint at `mcp.archlang.uk` and the ArchLang plugins.

## This site and the playground

The documentation site and the playground are static pages served by Cloudflare. We set no
cookies and run no accounts or sign-in. The playground compiles your plan in your browser.
A full playground link carries the plan after `#`. When you open it, your browser leaves that
part out of the request.

Both sites count visits with Cloudflare Web Analytics, a cookie-free counter that Cloudflare adds
to each page. For each page view it reports the page address and the page you came from, each with
everything after a `?` or `#` removed (so the plan in a full share link never reaches it), your
browser and operating system, and the page's load and responsiveness timings. A short link's
address is counted like any page. Like any request, the report reaches Cloudflare with your IP
address, which it uses for the country. Cloudflare processes these reports under its own privacy
policy. We see totals per page, referring site, country, browser, operating system and device
type, and page-speed figures.

The playground also counts a few things it is used for, to learn which errors people and AI agents
hit. Each count goes to `playground.archlang.uk` and holds only an event from a fixed list: a
compile (whether it had an error, and the catalogued diagnostic codes it raised, such as
`E_PARSE` or `W_DOOR_CLEARANCE`), an export (its format: SVG, PNG, PDF, DXF, TXT, GLB, or a copied
SVG or PNG), opening the 3D preview, making a link (short, full or embed), applying a fix (its code),
with the day. Cloudflare Analytics Engine also records when each of the playground's counts arrived
(these and the ones below), as it does for every point it stores. A compile is counted only once you
stop typing, and the same result at most once in ten seconds.

Two more counts tell us how often a first edit works, each at most once per page load. One is
opening a plan in the editor: the name of the bundled example, such as `first-room`, or just the
word `share` for a plan from a link (a link whose plan is exactly a bundled example counts as that
example's name). The other is the first time a change you typed in the source compiles without
errors, with only where that source came from: `example`, `share`, or `blank` for anything else,
such as a saved draft or a plan a slider, Format or a fix had already changed before you typed. They
carry no link, link token or id, and nothing is stored in your browser for them, so two visits
cannot be joined into one person.

A count carries no plan text, label, room or element id, cookie or account. The
sender's IP address is used transiently as a rate-limit key and not stored by us. Cloudflare
Analytics Engine keeps the counts for three months. None of these counts is sent when your browser
sends Global Privacy Control or Do Not Track, and our server drops any that arrive with either
signal. An automated browser sends none, and the embedded drawing (`embed.html`, on other people's
pages) counts nothing. Two things you ask for are counted whatever your browser sends: a short link
and a contributed plan, below.

The product film on the home page and the how-to films on `/start` are pictures from this site until you press play.
Only then does your browser load YouTube's player, from the privacy-enhanced `youtube-nocookie.com`
address, under YouTube's own privacy policy.

## Links we post

Some links we post elsewhere, such as in a README or a post, go through
`playground.archlang.uk/api/r/<name>`, so we can count how many visits each place brings. The name
comes from a fixed list kept in ArchLang's public repository, and each name leads to one fixed page
on these sites; a name not on the list is not counted and leads to the documentation home. When you
follow such a link, our server counts the name, the day, and a guess at whether the visit came from
a person or a program (a search crawler, a link preview or a script). The guess is made from the
browser description your browser sends (its user agent), whether it sends the headers a current
browser sends when you open a page, and Cloudflare's own mark for a known, verified bot where
Cloudflare gives one, and it can be wrong. Cloudflare Analytics Engine also
records when each count arrived, and keeps the counts for three months. A count holds no IP
address, cookie, user agent, referring page or id, so two visits cannot be joined into one person.
The sender's IP address is used transiently as a rate-limit key and not stored by us. Nothing is
counted when your browser sends Global Privacy Control or Do Not Track; the link takes you to its
page all the same. The counts are for us only and are never shown on a public page.

## Short links

When you choose **Copy short link** in the playground, your browser sends the plan to
`playground.archlang.uk`, which keeps it under a
short id made from the plan's own contents, so anyone with the link can open it. We store the plan
text and its title, with no IP address, account, cookie or expiry date. The sender's IP address is
used transiently as a rate-limit key and not stored by us. For each short link created or opened we
count the event, the id and the day in Cloudflare Analytics Engine, which keeps them for three
months; a created link is counted so even when your browser sends Global Privacy Control or Do Not
Track, because that count is part of making the link you asked for. For **Copy full link**, the
playground counts only that a full link was copied (a `share` count, `full`, as listed above).

## Contributing a plan

When a plan in the playground's editor has an error or a warning, the diagnostics list offers
**Send this plan to improve ArchLang**. The plan is not sent until you confirm it in the dialog that
opens, each time. Then your browser sends the full plan text, which is stored as a short link
exactly as **Copy short link** stores one, so anyone with the link can open it. Our server then
marks that link as a contribution, with one count holding the link's id, the diagnostic codes it
reads from the plan it stored, and the day; your browser sends no count of its own for it. We use a
contributed plan only to improve ArchLang: the language spec, the error messages, the fixes, lint
and a private test corpus. It is never published, and never given to anyone else to train on.
Because you ask for it in the dialog, the plan is stored and marked even if your browser sends
Global Privacy Control or Do Not Track, and the dialog says so. To have a contributed plan deleted,
ask as for any short link (below, with the link); a plan that does not parse cannot be contributed.

## The hosted MCP endpoint

`https://mcp.archlang.uk` compiles the plan text an AI client sends it, in memory, and returns the
result. It keeps no request logs: Workers Logs are off and the Worker logs nothing. It stores no
plan, sign-in or cookie. The one thing it keeps is a rendered drawing in Cloudflare's edge cache for
an `/svg/` link, or the DXF file for a `/dxf/` link, either of which carries the plan's labels; the DXF file also carries each room's id.

Some chat products show a `compile` result in our plan card. Pressing **Use this version** there hands
that chat product, if it accepts it, the plan's text for your next edit, with the time you pressed
it, a fingerprint of the text (its SHA-256), the storey and overlays drawn, and the product's own id
for the call. **Cancel the choice** tells the product that you cancelled, and when. The card sends
neither to us. Your browser tab keeps a record of the choice, not the plan: the fingerprint, the
storey and overlays, and the time. Cancelling replaces that record with the time you cancelled
unless another card recorded a later choice. The record belongs to that tab and never reaches
our server.

The only personal data it handles is the sender's IP address, used transiently as a rate-limit key
and not stored by us. Its tools accept only plan text and a few drawing options. They never ask for
conversation history, credentials, location or any other personal data, so please do not put such
data in a plan.

An `/svg/` link puts the plan in the URL path, so unlike a playground link it reaches Cloudflare's
edge like any URL. So does a `/dxf/` link, the DXF download that the hosted `link` tool returns as
`dxf.url`: opening it sends the plan to the server, which compiles it in memory and answers the file.

## Retention

- A cached `/svg/` drawing is stored under a versioned path with `max-age=31536000` (one year). The
  unversioned `/svg/` path tells clients to reuse a drawing for 300 seconds and revalidate with an
  `ETag`. We cannot list or delete individual entries; Cloudflare may evict them sooner. A cached
  `/dxf/` file is kept the same way, under its own versioned path.
- A short link's plan is kept until someone asks for it to be removed (see below). Its preview image
  is kept in Cloudflare's edge cache with `max-age=31536000`; once the plan is removed, the image is
  no longer served.
- The aggregate counts in Cloudflare Analytics Engine are the request method, the tool name and, for
  a refused request, the reason. For a call of `compile`, `describe`, `lint` or `validate` one more
  count holds the tool, whether the plan compiled clean, had an error or was refused, and up to
  twenty of the catalogued diagnostic codes its result raised (such as `E_PARSE`); never a message,
  a source position, a label or an id. They hold no plan text and no address. Cloudflare keeps them
  for three months. The playground's counts (above) are kept the same way.

## Sharing and your choices

In the playground, you choose who receives your plan.

- **Copy full link** puts the plan after `#`. Opening that link sends no plan text to the playground server.
- [**Copy short link**](#short-links) sends your plan to `playground.archlang.uk` for storage.
- [**Send this plan to improve ArchLang**](#contributing-a-plan) sends it to the same server after
  you confirm. We store it as a short link and mark it as a contribution.
- **Open in Claude** sends the full share link to `claude.ai`. **Open in ChatGPT** sends it to
  `chatgpt.com`. The link, including its `#`, is encoded in the chat URL's `?q=` parameter, so
  the chat service receives the whole plan when the page opens. If the link is too long or
  not ready, the playground tries to copy the prompt for you to paste instead.

We do not sell data or share it with advertisers. Our servers share data only with Cloudflare,
which hosts the service and processes IP addresses under its own privacy policy. We keep no account
or request log. Cloudflare keeps the visit counts described above.

We keep plan text only for short links and contributions. To have one removed, open an issue with
the link, or email chanmeng.dev@gmail.com if the plan should not be named in public. Once deleted,
the short link stops working. To avoid the edge cache, compile in the playground or use the local tools.

## The ArchLang plugins

The Claude Code plugin (and the same plugin read by Codex, ChatGPT and GitHub Copilot) connects to
the hosted endpoint above, `https://mcp.archlang.uk/mcp`, with no sign-in and under the same rate
limit: when the agent calls one of its tools, the plan text and drawing options are sent there and
handled as that section says. Its skills drive the local command line tool, which sends nothing. To
keep plans on your machine, use the local MCP server instead (in Claude Code, `claude mcp add
archlang -- npx -y @chanmeng666/archlang-mcp`, then disable the plugin's server). The Cursor plugin
starts the local server and sends nothing.

## Local tools

The npm packages, the command line tool and the VS Code extension run on your machine and send
nothing anywhere. The `arch-plan` web component fetches only the `.arch` file the page author points
it at.

## Contact

Requests: [open an issue](https://github.com/ChanMeng666/archlang/issues).
