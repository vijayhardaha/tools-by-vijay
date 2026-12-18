# 🛠️ Tools by Vijay

**Tools by Vijay** is a curated collection of free online utilities for developers, writers, and web creators. Every tool is designed to be fast, lightweight, and privacy-friendly — no tracking, no fluff, no account needed.

## 🌐 Live Website

🔗 [toolsbyvijay.vercel.app](https://toolsbyvijay.vercel.app)

## ✨ Why I Built This

I often found myself switching between different online tools spread across multiple websites. So I created **Tools by Vijay** to bring them together under one clean interface. It's simple, fast, and focused on just what's needed — no ads, no distractions.

## 🧰 Tools (28 Total)

### Writing & Editing

| Tool                     | Description                                             |
| ------------------------ | ------------------------------------------------------- |
| Slugify                  | Convert strings into clean, URL-safe slugs              |
| Bulk Slugify             | Generate multiple slugs at once                         |
| Text Case Changer        | Convert text between uppercase, lowercase, title case   |
| Character Count          | Detailed text analysis with word/character/space counts |
| Shuffle Text Lines       | Randomize the order of text lines                       |
| Alphabetical Line Sorter | Sort lines alphabetically, numerically, or reverse      |
| Duplicate Line Removal   | Remove duplicate lines while preserving order           |
| Replace Quotes           | Toggle between smart curly quotes and straight quotes   |
| Text to Array            | Convert plain text into PHP/JS arrays                   |

### Developer Suite

| Tool                  | Description                                             |
| --------------------- | ------------------------------------------------------- |
| HTML Minifier         | Compress and clean HTML code                            |
| CSS Minifier          | Minify CSS files for faster page loads                  |
| JS Minifier           | Shrink JavaScript files                                 |
| CSS Inliner           | Inline CSS styles for email templates                   |
| HTML Cleaner          | Strip styles, classes, and junk from messy HTML         |
| Unminify              | Beautify minified HTML, CSS, and JS code                |
| JSON Sorter           | Sort JSON object keys alphabetically                    |
| Dropdown to Array     | Convert HTML dropdowns into PHP/JS arrays               |
| Text to PHP Variables | Wrap lines into PHP variable declarations               |
| PX to REM Converter   | Convert pixel values to REM units for responsive design |

### Web & URL

| Tool                 | Description                                  |
| -------------------- | -------------------------------------------- |
| URL Shortener        | Bulk shorten links using URLfy API           |
| URL Decoder/Encoder  | Encode or decode URL components              |
| Base64 Encode/Decode | Convert text/files to Base64 format and back |

### Security & Privacy

| Tool                      | Description                              |
| ------------------------- | ---------------------------------------- |
| Password Generator        | Create strong, random passwords          |
| Password Strength Checker | Analyze the strength of a given password |

### Creative Generators

| Tool                      | Description                                         |
| ------------------------- | --------------------------------------------------- |
| QRCode Generator          | Generate high-resolution QR codes                   |
| Barcode Generator         | Create industry-standard barcodes                   |
| Random Username Generator | Generate creative and unique usernames              |
| Country Name Generator    | Generate fictional country names for world-building |

## 🚀 Getting Started

```bash
# 1. Clone the repo
git clone https://github.com/vijayhardaha/tools-by-vijay.git
cd tools-by-vijay

# 2. Install dependencies
bun install

# 3. Start the development server
bun run dev
```

Open your browser at [http://localhost:3000](http://localhost:3000)

### 🔑 Redis (optional) — page + API rate limiting

The site proxy (`src/proxy.ts`) rate-limits public pages and `/api/*` routes with Upstash Redis sliding windows, keyed by client IP. Explicitly marked speculative page prefetches bypass the page quota; ordinary page visits, including normal RSC navigations, remain limited. Next.js strips App Router Flight headers before calling the Proxy function, so page prefetches are excluded in the proxy matcher, before the function runs. API requests always reach the proxy and remain limited even if they carry a prefetch marker. Static assets and SEO files (`_next/`, `favicon.ico`, `robots.txt`, `sitemap*.xml`, `llms.txt`, `paths.txt`, and common asset extensions) are left unthrottled.

Default limits per client IP:

- **Pages** — 60 requests / minute
- **API routes** (`/api/*`) — 30 requests / minute

To enable it, copy the example env file and fill in either credential pair, or link **Storage → KV (Upstash Redis)** in the Vercel dashboard (env vars are auto-injected, no code change needed):

```bash
cp .env.example .env.local
```

```bash
# Preferred (Upstash names)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Fallback (Vercel KV names) — used when the UPSTASH_* values are absent or empty
KV_REST_API_URL=
KV_REST_API_TOKEN=
```

Rate limiting **fails open**: requests are allowed when Redis isn't configured, when env values are empty, or when the Upstash check errors or times out (logged as a warning), so the site runs fine without a datastore — limits just aren't enforced. Blocked requests receive `429` with `Retry-After` and `Cache-Control: no-store` (JSON `{ "error": "Too many requests" }` for `/api/*`, plain text for pages); allowed responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers.

## 🛠️ Tech Stack

- [Next.js 16](https://nextjs.org/) (App Router, Turbopack)
- [TypeScript 6](https://www.typescriptlang.org/)
- [Tailwind CSS v4](https://tailwindcss.com/)
- [Bun](https://bun.sh/) (Package manager + runtime)
- [React Icons](https://react-icons.github.io/react-icons/) (Phosphor Duotone)
- [@vijayhardaha/schema-builder](https://www.npmjs.com/package/@vijayhardaha/schema-builder) (Schema.org structured data)
- [Upstash Redis](https://upstash.com/) via [Vercel KV](https://vercel.com/docs/storage/vercel-kv) (API rate limiting)

## 📄 Pages

- **Home** (`/`) — Categorized tool cards with rich SEO content
- **Tools** (`/tools`) — All 28 tools grouped by category
- **Category pages** (`/tools/{slug}`) — Tools filtered by category with about sections
- **Individual tool pages** (`/{slug}`) — Each tool with full functionality
- **About** (`/about`) — Platform story and mission
- **Contact** (`/contact`) — Social links and freelance inquiries
- **FAQ** (`/faq`) — Frequently asked questions
- **Privacy Policy** (`/privacy-policy`) — Data collection and usage
- **Terms & Conditions** (`/terms-conditions`) — Terms of service

All pages include Schema.org structured data (JSON-LD) for rich search results.

## 🧑‍💻 Author

Made with ❤️ by [Vijay Hardaha](https://x.com/vijayhardaha)

Follow for updates and feel free to reach out if you've got ideas for new tools.

## 📜 License

MIT License — free to use, fork, and improve.
