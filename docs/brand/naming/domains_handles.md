# Domain and social-handle availability for «رقوم» / ".ruqom"

Scope note: the product owner fixed the Latin spelling as **ruqom** (styled ".ruqom" with a leading dot). The verdict below covers ruqom.* domains and ruqom handles. Other spellings (roqum, roghum, ruqum, raqum and a few extra variants) were checked only as defensive/typo registrations.

Method: RDAP lookups (HTTP status + JSON) run directly with curl against Verisign RDAP and rdap.org (rdap.org redirects to the registry's own RDAP server). .io, .co and .ir have no RDAP service on rdap.org (the 404 body says `"No RDAP service is available for this resource"`), so they were checked with port-43 WHOIS on the registry servers (whois.nic.io, whois.registry.co, whois.nic.ir). Every negative result was compared against a known-registered control domain on the same server. Checks ran 2026-10-20 (registry database timestamps 2026-10-20T13:07Z to 13:11Z), with social checks continued 2026-10-21. "Appears available" means the registry has no record. It does not guarantee that a registrar will accept the order (reserved or premium lists, pending registrations, IRNIC policy rules).

## Q1. Status table of every domain and handle checked

### Takeaway
Every ruqom.* domain checked has no registry record (ruqom.com, .ir, .app, .io, .co, .net, .ai, .xyz, .org, .dev, .tech, .online, .cloud, .co.ir, and the Persian IDNs رقوم.ir / رقوم.ایران). On social platforms, @ruqom is taken on X by a dormant account. On Telegram it is a Fragment collectible (minimum bid 120 TON, about $161), not a free handle. The LinkedIn company slug looks free. Instagram could not be checked.

### Cited Findings

**Primary brand: ruqom**

| Domain / handle | Status | Raw evidence | Source |
|---|---|---|---|
| ruqom.com | Appears available | Verisign RDAP `HTTP/1.1 404 Not Found` (control roqum.com returns 200 + JSON). Google DNS-over-HTTPS NS query returns `"Status":3` (NXDOMAIN) | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/ruqom.com); [dns.google](https://dns.google/resolve?name=ruqom.com&type=NS) |
| ruqom.ir | Appears available | IRNIC WHOIS: `%ERROR:101: no entries found`. Control digikala.ir returns a full record (`source: IRNIC`). DoH NS query returns `"Status":3` (NXDOMAIN) | [IRNIC WHOIS](https://whois.nic.ir/) (port 43, whois.nic.ir); [dns.google](https://dns.google/resolve?name=ruqom.ir&type=NS) |
| ruqom.co.ir | Appears available | IRNIC WHOIS: `%ERROR:101: no entries found` (control asiatech.co.ir returns a record) | [IRNIC WHOIS](https://whois.nic.ir/) |
| ruqom.app | Appears available | Redirected to Google Registry RDAP, which answers 404 with `"description":["ruqom.app not found"]`. Control google.app returns 200 | [rdap.org → pubapi.registry.google](https://rdap.org/domain/ruqom.app) |
| ruqom.io | Appears available | whois.nic.io: `Domain not found.` Control google.io returns a full record (MarkMonitor, created 2002-10-01) | [Identity Digital .io WHOIS](https://www.nic.io/) (port 43, whois.nic.io) |
| ruqom.co | Appears available | whois.registry.co: `The queried object does not exist: DOMAIN NOT FOUND`. Control google.co returns a record (created 2010-02-25) | [.CO registry WHOIS](https://www.go.co/) (port 43, whois.registry.co) |
| ruqom.net | Appears available | Verisign .net RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.net) |
| ruqom.ai | Appears available | Identity Digital RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.ai) |
| ruqom.xyz | Appears available | CentralNic RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.xyz) |
| ruqom.org | Appears available | PIR RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.org) |
| ruqom.dev | Appears available | Google Registry RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.dev) |
| ruqom.tech / ruqom.online | Appears available | Radix RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.tech) |
| ruqom.cloud | Appears available | registry.cloud RDAP 404 | [rdap.org](https://rdap.org/domain/ruqom.cloud) |
| getruqom.com | Appears available | Verisign RDAP 404 | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/getruqom.com) |
| ruqomapp.com, ruqomhq.com, useruqom.com | Appear available | Verisign RDAP 404 for each | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/ruqomapp.com) |
| رقوم.ir (xn--wgb8ajl.ir) | No registry record | IRNIC WHOIS (queried in both Unicode and punycode): `no entries found` | [IRNIC WHOIS](https://whois.nic.ir/) |
| رقوم.ایران (xn--wgb8ajl.xn--mgba3a4f16a) | No registry record, not reserved | IRNIC WHOIS: `no entries found`. A Unicode query works for registered names: control ایرنیک.ایران returns a record with `nserver: ns1.nic.ir`. A reserved name answers differently: ایران.ایران returns `This domain is not available for registration` | [IRNIC WHOIS](https://whois.nic.ir/) |
| Telegram @ruqom | **Not free. Fragment collectible open for auction** | t.me/ruqom returns the generic page `og:title "Telegram: Contact @ruqom"` with no name or subscriber count. fragment.com/username/ruqom: `Available … Minimum Bid 120 ~$160.67 … Place bid and start auction … You can buy this collectible username` | [t.me/ruqom](https://t.me/ruqom); [Fragment](https://fragment.com/username/ruqom) |
| Telegram @ruqomapp, @ruqom_app, @ruqom_ir, @ruqomir | Appear unused, no Fragment listing | t.me shows the generic `Telegram: Contact @…` page. fragment.com/username/… redirects to `?query=` (no collectible page) | [t.me/ruqom_app](https://t.me/ruqom_app); [Fragment](https://fragment.com/username/ruqom_app) |
| X @ruqom | **Taken (dormant)** | Third-party mirror api.fxtwitter.com returns `200`: `screen_name "RuQom"`, name "хасан джабиров", joined 2013-04-14, 1 tweet, 0 followers. Controls: @jack returns 200, @roqum returns 404 `User not found`. X handles are case-insensitive, so this blocks "ruqom" | [api.fxtwitter.com/ruqom](https://api.fxtwitter.com/ruqom); profile [x.com/RuQom](https://x.com/RuQom) |
| X @ruqomapp | Appears available | api.fxtwitter.com: `404 User not found` | [api.fxtwitter.com/ruqomapp](https://api.fxtwitter.com/ruqomapp) |
| LinkedIn company/ruqom | Appears available | `HTTP 404` (control company/microsoft returns 200, title "Microsoft \| LinkedIn") | [linkedin.com/company/ruqom](https://www.linkedin.com/company/ruqom) |
| Instagram @ruqom | **Unknown** | Profile API `i.instagram.com/api/v1/users/web_profile_info/?username=ruqom` returns `429` (rate-limited, also 429 for the control @instagram). The HTML page instagram.com/ruqom/ returns `200` with the same generic `<title>Instagram` shell as the control, so the two cannot be told apart | [instagram.com/ruqom](https://www.instagram.com/ruqom/) |

**Defensive / typo spellings (not alternatives)**

| Domain / handle | Status | Raw evidence | Source |
|---|---|---|---|
| roqum.com | Registered, **for sale** | RDAP 200. Registrar Dynadot Inc (IANA 472). Registered 2018-12-26, expires 2027-12-26. NS `NS1/NS2.BRANDBUCKET.COM`. The homepage redirects to `https://www.brandbucket.com/names/roqum` | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/roqum.com) |
| raqum.com | Registered, **for sale** | RDAP 200. Dynadot Inc. Registered 2008-03-09, expires 2027-03-09. NS BRANDBUCKET.COM. The homepage redirects to `https://www.brandbucket.com/names/raqum` | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/raqum.com) |
| ruqum.com | Registered, **active business** | RDAP 200. GoDaddy.com LLC (IANA 146). Registered 2025-10-03, expires 2027-10-03. NS DOMAINCONTROL.COM. Homepage returns 200 with meta description: "Ruqum provides web & app development, branding, printing, packaging, digital marketing and social media management in Kuwait." | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/ruqum.com); [ruqum.com](https://ruqum.com/) |
| roghum.com | Appears available | Verisign RDAP 404 | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/roghum.com) |
| ruqoom.com (extra variant) | Registered, **active business** | Network Solutions. Registered 2019-09-16. Cloudflare NS. Homepage title "PR, Media Relations, Video & Digital Marketing Agency in Dubai \| Ruqoom". Meta: "…agency based in Dubai, UAE — serving the UAE and Saudi Arabia since 2018" | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/ruqoom.com); [ruqoom.com](https://ruqoom.com/) |
| roqom.com (extra variant) | Registered, **active site** | GoDaddy. Registered 2013-05-05. Homepage title "اتقان · Itqan", a language-learning signup page (CEFR levels A1 to C1, prices "payment stays in OMR") | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/roqom.com); [roqom.com](https://roqom.com/) |
| roqoom.com, roghoom.com, raqoom.com, roghoum.com | Appear available | Verisign RDAP 404 for each | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/roqoom.com) |
| roqum.ir, roghum.ir, ruqum.ir, raqum.ir, roqoom.ir, roghoom.ir, ruqoom.ir, roqom.ir | Appear available | IRNIC WHOIS `%ERROR:101: no entries found` for each | [IRNIC WHOIS](https://whois.nic.ir/) |
| roqum.app, roqum.io | Appear available | Google RDAP 404 / whois.nic.io `Domain not found.` | [rdap.org](https://rdap.org/domain/roqum.app) |
| Telegram @roqum | Taken (channel) | t.me: `og:title "@roqum"`, `1 subscriber`, "Preview channel". Fragment: `Taken … Someone already claimed this username on Telegram` | [t.me/roqum](https://t.me/roqum); [Fragment](https://fragment.com/username/roqum) |
| Telegram @ruqum | Taken (channel). Sources conflict | t.me/s/ruqum shows a channel "ruqum", 1 subscriber, "Channel created 14:07". Fragment still shows `Available … Minimum Bid 50 ~$66.94`, probably stale | [t.me/s/ruqum](https://t.me/s/ruqum); contradicted by [Fragment](https://fragment.com/username/ruqum) |
| Telegram @raqum, @roghum | Appear unused | Generic `Telegram: Contact @…` page. Fragment redirects to `?query=` | [t.me/raqum](https://t.me/raqum) |
| X @ruqum, @raqum, @roghum | Taken | fxtwitter 200 for each. @ruqum: name "uqur", joined 2010-08-07, 0 tweets | [api.fxtwitter.com/ruqum](https://api.fxtwitter.com/ruqum) |
| X @roqum | Appears available | fxtwitter `404 User not found` | [api.fxtwitter.com/roqum](https://api.fxtwitter.com/roqum) |
| LinkedIn company/roqum, ruqum, raqum, roghum | Appear available | HTTP 404 each (control microsoft 200) | [linkedin.com/company/ruqum](https://www.linkedin.com/company/ruqum) |

- A web search for the exact string "ruqom" found no existing brand, product or company. The results were only near-misses (Qom rug, Ruqʿah script, the Ruqola chat client). — [WebSearch results incl. Wikipedia "Qom rug"](https://en.wikipedia.org/wiki/Qom_rug), [Ruqʿah script](https://en.wikipedia.org/wiki/Ruq%CA%BFah_script)

### Inferences
- ruqom is unusually clean at the domain level. The .com, .ir, .co.ir, .app, .io and both Persian IDNs all appear unregistered, and the search found no existing "ruqom" brand. The only conflicts are look-alike Arabic-market businesses on nearby spellings: Ruqum (Kuwait, web/marketing, ruqum.com) and Ruqoom (Dubai, PR agency, ruqoom.com). They are in different industries and countries, but they show that "Ruqum/Ruqoom" spellings are already used by Gulf marketing agencies.
- roqum.com and raqum.com are parked at BrandBucket, a brandable-name marketplace. They can be bought, but price is unknown and typically premium. They are not needed as defensive registrations unless budget allows.

### Gaps
- BrandBucket prices for roqum.com / raqum.com could not be read: both curl and WebFetch got `403` (Cloudflare "Attention Required!").
- Registry-level "no record" does not prove a name is orderable. Premium or reserved status (for example on .app/.io/.ai) only shows at a registrar checkout. No registrar cart check was performed.

## Q2. Is there a live website on the registered domains?

### Takeaway
None of the ruqom.* domains resolve: ruqom.com and ruqom.ir both return NXDOMAIN. Among the defensive spellings, two are parked at BrandBucket for sale (roqum.com, raqum.com) and three host active, unrelated businesses (ruqum.com in Kuwait, ruqoom.com in Dubai, roqom.com for Itqan language learning).

### Cited Findings
- roqum.com → HTTP redirect to `https://www.brandbucket.com/names/roqum` (final 403 Cloudflare challenge). raqum.com → `https://www.brandbucket.com/names/raqum`. Both use NS1/NS2.BRANDBUCKET.COM. — [Verisign RDAP roqum](https://rdap.verisign.com/com/v1/domain/roqum.com), [Verisign RDAP raqum](https://rdap.verisign.com/com/v1/domain/raqum.com)
- ruqum.com: live site "Ruqum | Web, Design & Digital Marketing Services", Kuwait. The domain was registered only 2025-10-03. — [ruqum.com](https://ruqum.com/)
- ruqoom.com: live site of Ruqoom, a Dubai PR/media agency "since 2018". — [ruqoom.com](https://ruqoom.com/)
- roqom.com: live "اتقان · Itqan" language-learning app, pricing in OMR (Oman). — [roqom.com](https://roqom.com/)

### Inferences
- The live businesses on ruqum.com and ruqoom.com sit in different sectors and markets (Gulf marketing/PR) from an Iranian accounting SaaS. Confusion risk is mainly with Latin-script search results, not in the Iranian market.

### Gaps
- No trademark search was done (in IRIPO or WIPO). That is outside this scope.

## Q3. Social handles, and the leading-dot styling ".ruqom"

### Takeaway
No platform allows a handle that starts with a dot, so ".ruqom" can only be the visual logo/wordmark. Handles must be plain "ruqom" or a variant. Telegram is the most important channel in Iran, and there @ruqom is a paid Fragment collectible (min bid 120 TON, about $161 at check time). @ruqom_app / @ruqomapp / @ruqom_ir are free alternatives. On X, @ruqom is held by a dormant 2013 account. LinkedIn company/ruqom appears free. Instagram is unknown.

### Cited Findings
- Telegram usernames: "Accepted characters: a-z (case-insensitive), 0-9 and underscores. Length: 5-32 characters." No dots are allowed anywhere, so ".ruqom" and "ru.qom" are impossible. "ruqom" (5 chars) is exactly at the minimum length. — [Telegram API: account.updateUsername](https://core.telegram.org/method/account.updateUsername)
- Fragment's page for @ruqom: "Available … Minimum Bid 120 ~$160.67 … Place bid and start auction … You can buy this collectible username and use it for your personal profile, group or channel. To do so … Get Tonkeeper … create a wallet." — [Fragment @ruqom](https://fragment.com/username/ruqom)
- Instagram usernames (per third-party guides; no official Instagram page found): up to 30 characters, letters, numbers, periods and underscores. Periods cannot be consecutive or at the start or end, so ".ruqom" is not allowed. "ruqom" is. — [Outfy: Instagram character limit](https://www.outfy.com/blog/instagram-character-limit/), [RecurPost Instagram username generator](https://recurpost.com/usernames-generator/instagram/)
- X usernames: "can only contain alphanumeric characters (letters A-Z, numbers 0-9) with the exception of underscores", max 15 characters. No dots are allowed. — [X Help: username rules](https://help.x.com/en/managing-your-account/x-username-rules)
- X @ruqom is held by account "RuQom" (name "хасан джабиров", joined 2013-04-14, 1 tweet, 0 followers). Data comes via the third-party mirror fxtwitter. — [api.fxtwitter.com/ruqom](https://api.fxtwitter.com/ruqom)
- Domains: a domain label cannot begin with a dot, but none is needed because the dot styling is purely visual (ruqom.com, ruqom.ir).

### Inferences
- ".ruqom" styled with a leading dot looks like a TLD (like ".com"). Spoken or typed, users may write "ruqom" without the dot, so every asset should use plain "ruqom". The wordmark ".ruqom" will not match the handle text exactly. That is cosmetic, not blocking.
- Buying @ruqom on Fragment requires a TON wallet (Tonkeeper) and crypto funding. For an Iranian company this may be impractical or legally sensitive (crypto and sanctions on custodial exchanges). This is an inference to verify; it is not established here. A free variant such as @ruqom_app or @ruqom_ir is the low-friction option. Fragment also lets anyone start the auction first, so @ruqom could be lost to a third party at any time.
- On X, the dormant @RuQom account means the brand needs a variant such as @ruqomapp (appears available) unless X releases the inactive handle.

### Gaps
- Instagram @ruqom status is **unknown**: the profile API returned 429 (rate-limited, including for the control) and the HTML page does not differ between existing and nonexistent profiles. Checking it needs a logged-in browser or the Instagram app.
- The Telegram generic page ("Telegram: Contact @x" with no name) is consistent with "username unused". However, Telegram can show a similar page for some account types, so in-app confirmation is the definitive check (for the free variants).
- The Telegram @ruqum entry has a conflict: t.me shows a 1-subscriber channel while Fragment shows "Available". That is likely Fragment lag. It only matters defensively.

## Q4. Recommended spelling + domain combination

### Takeaway
Register **ruqom.ir** (IRNIC; needed for local trust and the enamad seal context the owner described) and **ruqom.com** now. Both appear unregistered, and the owner has already fixed the spelling as ruqom. Add ruqom.app (or ruqom.io) for an international or product look, plus the Persian IDN رقوم.ایران. For handles, use LinkedIn company/ruqom and Instagram ruqom if free. On Telegram, either bid on @ruqom via Fragment or use @ruqom_app / @ruqom_ir. On X, use @ruqomapp.

### Cited Findings
- ruqom.com has no Verisign RDAP record (404) and no DNS delegation (NXDOMAIN). — [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/ruqom.com)
- ruqom.ir and ruqom.co.ir: IRNIC `no entries found`. — [IRNIC WHOIS](https://whois.nic.ir/)
- ruqom.app: Google Registry "ruqom.app not found". ruqom.io: "Domain not found." ruqom.co: "DOMAIN NOT FOUND". — [rdap.org ruqom.app](https://rdap.org/domain/ruqom.app)
- رقوم.ایران / رقوم.ir: IRNIC `no entries found`. Unlike ایران.ایران, the name is not flagged as reserved. — [IRNIC WHOIS](https://whois.nic.ir/)

### Inferences
- Suggested priority: (1) ruqom.ir and ruqom.com, both immediately, because they are cheap and the spelling is fixed. (2) ruqom.app (an HTTPS-only TLD and a good product image) and رقوم.ایران (Persian-script trust; cheap at IRNIC). (3) Optional defensive registrations: ruqom.co.ir, ruqom.io, ruqom.co, and roghum.ir / roqum.ir / roghum.com. Roghum and roqum are the likely phonetic mistypes of «رقوم» by Persian speakers, and all appear available. roqum.com and raqum.com would cost a BrandBucket premium, and ruqum.com / ruqoom.com are taken by active businesses, so skip those.
- Registering the .ir name requires an IRNIC account and Iranian identity documents. The foreign TLDs (.com, .app) may be hard to pay for from Iran, given sanctions on many registrars. Practical registrar choice is a gap for the report writer to flag; it was not researched here.

### Gaps
- Registrar prices and premium status were not checked. Neither were IRNIC policy constraints for a Persian IDN under .ir (IRNIC uses .ایران for Persian-script names, and whether .ir itself accepts Persian-script labels was not confirmed).
- Whether ".ir is required for enamad" is the owner's premise. It was not independently verified in this research.
