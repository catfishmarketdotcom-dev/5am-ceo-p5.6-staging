Source: https://docs.firecrawl.dev/security (markdown copy security.md), retrieved 2026-12-23 ~10:47 UTC


## Network protections

Firecrawl only fetches public web addresses on your behalf. These protections run server side on Firecrawl Cloud for every plan, including Free, on every request Firecrawl makes to fetch a URL. They are on by default, and no request option turns them off.

* **Private and reserved addresses**: Firecrawl's HTTP fetcher refuses private (RFC 1918 and IPv6 unique local), loopback, link-local, and other reserved IP addresses, including the cloud metadata address `169.254.169.254` and `localhost` names, before anything is sent. Alternate encodings such as decimal, hex, or IPv4-mapped IPv6 forms are normalized first, so they are refused too.
* **Every redirect hop**: the same check runs on the first request and again on each redirect, so a public URL can't redirect a fetch into a private address.
* **Egress outside our network**: page fetches and browser sessions, including the page's own subrequests, connect out through egress outside Firecrawl's internal network. A hostname that resolves to a private address, including through DNS rebinding, is resolved and connected outside our infrastructure, so it can't reach Firecrawl's internal services or cloud metadata.
* **Self-hosted Playwright service**: when it connects directly, the open-source Playwright service resolves each hostname once, checks the answer, and connects only to the address it checked. This DNS rebinding fix (GHSA-xmmq-vp8j-m5qf, CVE-2026-116066) was merged on October 21, 2026 and ships in v2.11.586 and later. With an upstream proxy configured, that proxy must enforce its own egress policy. Firecrawl Cloud does not route requests through this service. If you self-host, run v2.11.586 or later and leave `ALLOW_LOCAL_WEBHOOKS` unset, since setting it disables the private-address checks.

To block specific public sites or domains for your organization, use [Threat Protection](https://docs.firecrawl.dev/features/threat-protection.md).

> [accordion] Does Firecrawl block requests to private IP addresses and cloud metadata endpoints?
>
> Yes, on every plan and by default. Firecrawl's fetcher refuses private, loopback, link-local, and reserved addresses, including `169.254.169.254`, on the first request and every redirect hop, and all fetches connect out through egress outside Firecrawl's internal network, so a DNS rebinding answer can't reach our infrastructure. See [Network protections](#network-protections).

Source: https://docs.firecrawl.dev/billing (billing.md), same retrieval

## Pay-as-you-go

Pay-as-you-go lets a free account with a single team and a card on file buy credits without a subscription. You pay only for the credits you buy.

| | Pay-as-you-go |
| - | - |
| **Price** | 2 USD per 1,000 credits, prepaid |
| **Minimum purchase** | 5 USD (2,500 credits) |
| **Monthly fee** | None |
| **Free credits** | 1,000 per month, as on the free plan |
| **Concurrent browsers** | 2, the same as the free plan |
| **Rate limits** | The same as the free plan. See [Rate Limits](https://docs.firecrawl.dev/rate-limits.md) |
| **Auto top-up** | Optional |

Credits are sold in 5 USD increments of 2,500 credits, with a minimum of one increment (5 USD) per purchase. Credit costs per endpoint are the same as on every plan.

To start, add a card and buy credits in your [billing settings](https://www.firecrawl.dev/app/settings?tab=billing). Turn on auto top-up to buy credits automatically when your balance runs out, so your requests keep running.

Pay-as-you-go does not change a subscription. If you are on a paid plan, you stay on it unless you change it yourself.

## Top-ups on a paid plan
On a paid self-serve plan, you can buy more credits on top of your monthly allotment. Each plan has its own top-up rate, and every plan rate is lower than pay-as-you-go.

* **Buy credits yourself** at any time. Use **Load more credits** in your [billing settings](https://www.firecrawl.dev/app/settings?tab=billing). Enter a multiple of 5 USD, and pay with your card on file.
* **Turn on auto top-up** to add credits when your plan credits run out. When your credit balance reaches zero, we add one 5 USD increment to your account and charge your card on file. Set a **Monthly pay-as-you-go limit** to turn it on and cap it.

### Set the monthly pay-as-you-go limit

On a paid plan, set your **Monthly pay-as-you-go limit** in either of these two places:

* In your [billing settings](https://www.firecrawl.dev/app/settings?tab=billing), on the **Billing** tab.
* On the [pricing page](https://www.firecrawl.dev/pricing), when you pick a plan.

### How the limit caps your monthly spend

Your limit is the most that auto top-up can spend in one month. It rounds down to whole 5 USD increments.

For example, a limit of 25 USD allows five increments each month. A limit of 22 USD allows four increments, because 22 USD rounds down to 20 USD.

Credits that you buy manually do not count toward this limit.

## API key spend limits

A spend limit caps the credits that one API key can use. The cap applies to that key alone, whatever your team balance is. Use it to stop one key from spending the whole team balance.

You can also rename any API key. This includes the key named **Default** that Firecrawl creates with your team.

The key owner or a team admin can do both. Open the [API keys page](https://www.firecrawl.dev/app/api-keys) in the dashboard, then open the menu on the key.

* Click **Rename** to change the **Key Name**.
* Click **Set limit** to open **Set a spend limit**. Enter a **Credit limit**, pick **per day**, **per week** or **per month**, then click **Save**.

A limit is a number of credits, not an amount of money. A limit of `1` means one credit per period. Click **Remove limit** to clear the limit.

What happens when your balance reaches zero depends on your plan and on your auto top-up setting.

| Plan | Auto top-up | At zero balance |
| - | - | - |
| **Free** (no card) | Not available | Requests that consume credits return **HTTP 402 (Payment Required)** until the monthly reset. An account with a single team can add a card to use [pay-as-you-go](#pay-as-you-go). |
| **Pay-as-you-go** | Off | Requests that consume credits return **HTTP 402** until you buy more credits or your free monthly credits reset. Your card is not charged. |
| **Pay-as-you-go** | On | Firecrawl charges your card and adds credits at 2 USD per 1,000 credits. Your requests continue. |
| **Hobby, Standard, Growth, Scale** | Off (limit set to `0`) | Requests that consume credits return **HTTP 402**. Your card is not charged. |
| **Hobby, Standard, Growth, Scale** | On | Firecrawl charges your card for one 5 USD increment and adds its credits at your plan's rate. Your requests continue. This repeats each time the balance reaches zero, until your **monthly pay-as-you-go limit** is reached. Leave the limit blank for no cap. |

On a paid plan with auto top-up on, requests are not cut off at exactly zero. Your plan carries an overage allowance so that a burst of requests keeps running while a top-up settles: **100 credits on Hobby, 500 on Standard, 1,000 on Growth, and 2,500 on Scale**. Once the monthly limit is reached and the allowance is used, requests return **HTTP 402** until the next billing cycle. The allowance is headroom, not extra credits you keep.

Manually purchased credits (**Load more credits**) are spent before any of this applies and do not count toward the monthly pay-as-you-go limit.
> [accordion] How does the monthly pay-as-you-go limit work?
>
> On a paid plan, your limit caps what auto top-up spends each month. It rounds down to whole 5 USD increments. A limit of 25 USD allows five increments each month. Leave your limit blank, and auto top-up has no monthly limit. Set your limit to `0`, and auto top-up turns off.

Source: https://docs.firecrawl.dev/llms-full.txt, same retrieval

### When credits are charged

What decides the charge is whether Firecrawl returned a document and, if it did, the HTTP status code the target site answered with.

* **Firecrawl returned a document with any other status: 1 credit per page**, plus any of the option costs above. This includes pages that come back with an error status such as 404 Not Found or 500 Internal Server Error. The target responded, Firecrawl captured that response, and you get it back as a document.
* **The page was blocked (401, 403 or 429): 0 credits.** A page that comes back with 401 Unauthorized, 403 Forbidden or 429 Too Many Requests is still returned to you as a document, but neither the base credit nor any option cost above is charged. A threat protection scan that ran still costs its scan fee, listed below.
* **Firecrawl returned no document: 0 credits.** A scrape that fails outright, for example because the site never responded or every rendering attempt failed, is not charged.
* **robots.txt**: Firecrawl reads `robots.txt` before it crawls a site, and applies the rules written for the user-agent token `FirecrawlAgent` as well as the rules written for `*`. Use `FirecrawlAgent` to allow or disallow Firecrawl in `robots.txt`.
* **User agent**: `FirecrawlAgent` is the token Firecrawl matches against when it applies `robots.txt` rules. Do not assume it is also the `User-Agent` header on the fetch itself. Allow-list Firecrawl with a `robots.txt` directive rather than with a firewall or WAF rule that matches a `User-Agent` string.
3. **Inspect rendered content and redirect evidence.** `metadata.sourceURL` is the URL you requested; `metadata.url` is the URL the engine reports for the response. When the two differ, it can indicate a redirect to a different resource. Matching values do not prove that no redirect occurred.
* **Rate limits of 10 requests per minute** on `/scrape`, `/map` and `/search`, and **2 requests per minute** on `/crawl`, `/agent` and `/interact`. Batch scrape shares the scrape limit. See [Rate Limits](/rate-limits) for the full table.
