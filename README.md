<div align="center">

<img src="public/favicon.svg" width="72" height="72" alt="Stampede logo" />

# Stampede

**Design a system. Unleash a stampede of traffic. Watch what breaks.**

An interactive system design simulator that runs entirely in your browser.<br />
Drag in load balancers, caches, databases and queues, press play, and watch requests flow,<br />
queues fill up, latency hockey-stick and failures cascade. Then fix your design and try again.

[**▶ Try it live**](https://ganievismoil949-debug.github.io/stampede/) &nbsp;·&nbsp; [Challenges](#-challenges) &nbsp;·&nbsp; [How it works](#-how-the-simulation-works) &nbsp;·&nbsp; [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/ganievismoil949-debug/stampede/actions/workflows/ci.yml/badge.svg)](https://github.com/ganievismoil949-debug/stampede/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-5b5fe6.svg)](LICENSE)
[![No backend](https://img.shields.io/badge/backend-none%20·%20runs%20in%20your%20browser-5b5fe6.svg)](#-sharing-and-embedding)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-5b5fe6.svg)](CONTRIBUTING.md)

<img src="docs/demo.gif" width="100%" alt="A classic web app under three times its normal traffic: the App Server turns red with a Bottleneck ribbon and the error rate passes 50%. Scaling it from 8 to 24 instances brings errors back to 0% and p99 latency down to about 110 ms, while the monthly cost goes up." />

<sub>Triple the traffic → the App Server melts → scale it out → it recovers (and costs more). Real simulation, real time.</sub>

</div>

---

## Why Stampede?

Most of us learn system design from static diagrams. A diagram can never be wrong: the box labelled
"cache" always helps, the database never runs out of connections, and retries are free.

Production disagrees.

Stampede makes the diagram **executable**. Every component has a real capacity, latency, limits and a price.
Requests flow through your design as particles. Queues grow once utilization creeps past ~70%. A slow
payment provider quietly exhausts your thread pools, and a cache flush sends a thundering herd to your
database. You see **what** breaks, **why** it breaks, and **what it costs** to fix it.

- 🎯 **Preparing for system design interviews?** Practise with feedback instead of hand-waving.
- 🧑‍🏫 **Teaching?** Show what "utilization", "p99" or "circuit breaker" really mean, live, and embed it in your slides or blog.
- 🛠️ **Building something?** Sanity-check bottlenecks, failure modes and cost before you write the code.

|                                        | Diagram tools | Load-testing tools          | **Stampede**       |
| -------------------------------------- | :-----------: | :-------------------------: | :----------------: |
| Sketch an architecture in minutes      | ✅            | —                           | ✅                 |
| See how it behaves under load          | —             | ✅ once the system is built | ✅ before you build |
| Break components on purpose            | —             | with extra tooling          | ✅ one click        |
| Explains _why_ it broke                | —             | —                           | ✅                 |
| Shows what the design costs per month  | —             | —                           | ✅                 |

## ✨ Features

**Build**

- **14 building blocks:** Users, CDN, API Gateway, Load Balancer, App Server, Serverless Function, Worker, Cache, SQL Database, NoSQL Database, Object Storage, Search Index, Message Queue and Third-party API.
- **Every knob that matters:** instances, capacity, processing time, thread pools and waiting queues, autoscaling with warm-up, cache hit rates, read replicas, shards, hot keys, failover time, rate limits, cold starts, partitions, dead-letter queues and cost.
- **Connection policies:** network latency, timeouts, retries, circuit breakers, optional dependencies (graceful degradation), weighted routing, fan-out with several calls per request, and read/write routing.
- **7 templates** to start from: classic web app, e-commerce checkout, video platform, social feed, serverless API, microservices with a BFF, and search with CQRS.

**Run**

- **A real queueing model, not an animation.** Latency bends upward as utilization rises, exactly like it does in production.
- **Traffic you control:** constant, daily wave, random bursts or a ramp, a load slider from ×0.1 to ×50, and a one-click ×3 spike.
- **Live charts** for throughput, p50 / p95 / p99 latency, error rate and cost run-rate, with chaos and spikes marked on the timeline.
- **Distributed traces:** open the slowest or failed requests and read their waterfall, hop by hop.
- **Plain-English insights** on every component: what is happening right now, and why.

**Break**

- **Chaos tools:** crash a component, kill an instance, slow it down ×5, inject errors, flush a cache, or cut a network link.
- **Watch failures propagate:** health checks pull dead targets, databases fail over to replicas, retry storms build up, circuit breakers open, dead-letter queues fill.

**Learn**

- **9 challenges** based on real incidents, each scored with up to 3 stars. They come with hints, a reference solution, and a short lesson once you pass.
- **Design review:** a linter for architectures. It flags single points of failure, missing timeouts, retry-storm risks, N+1 call patterns, queues without consumers and more.
- **Find the breaking point:** Stampede re-runs your design at higher and higher traffic until it misses your SLO, then tells you how much headroom you have and which component gives out first.
- **A "Learn" tab on every component:** what it is, when to use it, the numbers to know, and common pitfalls.

**Share**

- **Share links** carry the whole design in the URL. Nothing is uploaded, because there is no server.
- **Embed** a live, read-only simulation in a blog post, docs page or slide deck with one `<iframe>`.
- **Export** a high-resolution PNG, or import and export JSON.
- Dark and light themes, autosave, undo / redo and keyboard shortcuts.

## 📸 Screenshots

| Challenges with live objectives | Stars, and what you just learned |
| :---: | :---: |
| ![Challenge 1, Front Page of the Internet, running: the single App Server is at 300% utilization with a Bottleneck ribbon, and the objectives panel shows p99 latency at 4.48 s against a 250 ms target.](docs/challenge.png) | ![Result dialog: Flawless, three stars, every objective met, followed by the lesson about horizontal scaling and headroom.](docs/result.png) |
| **Find the breaking point** | **Distributed traces** |
| ![Breaking-point sweep: the design handles ×1.25 of today's traffic and first breaks at ×1.5, with the Storefront BFF at 100% utilization.](docs/breaking-point.png) | ![Trace waterfall of a slow read: Users, Load Balancer, Web App and Redis, with the time spent in each hop.](docs/traces.png) |
| **Chaos: crash the database** | **Templates** |
| ![The PostgreSQL primary has been crashed: the node is striped red, errors spike to 10% and the charts mark the moment of the crash.](docs/chaos.png) | ![Template picker with seven architectures, including e-commerce checkout, video platform and social feed.](docs/templates.png) |

**Dark or light.** Switch with the sun / moon button in the top bar, or add `?theme=light` to any link.

![The classic web app in the light theme: the Web App server is selected, its Live tab shows utilization, response time and cost, and the charts run along the bottom.](docs/light.png)

## 🏆 Challenges

| #   | Level                      | Difficulty | You will learn                                          |
| --- | -------------------------- | ---------- | ------------------------------------------------------- |
| 1   | Front Page of the Internet | Easy       | Horizontal scaling, utilization, headroom               |
| 2   | Read All About It          | Easy       | Caching, hit rate, read-heavy workloads                 |
| 3   | Going Viral                | Medium     | Autoscaling, warm-up lag, self-healing                  |
| 4   | Thundering Herd            | Medium     | Cache stampedes, read replicas, designing for failure   |
| 5   | Order Overflow             | Medium     | Message queues, load leveling, async processing         |
| 6   | The Speed of Light         | Medium     | CDNs, edge caching, network latency                     |
| 7   | The Slow Dependency        | Hard       | Timeouts, retries, circuit breakers, bulkheads          |
| 8   | Hot Partition              | Hard       | Sharding, partitioning, hot keys                        |
| 9   | Capstone: URL Shortener    | Expert     | End-to-end design, capacity planning, resilience, cost  |

Hardware is fixed in challenges: you cannot buy a faster server, so you win with architecture.
Every run is seeded, so the same design always gets the same score.

## 🧠 How the simulation works

Stampede re-evaluates the whole system every 100 ms of simulated time, using a hybrid of two models:

1. **Fluid flow.** Request _rates_ move through the graph. Every component is a queue with a capacity
   (an M/M/c queue), and the engine tracks backlogs, rejections when a waiting queue is full, throttling,
   and thread-pool exhaustion via Little's law: a service holds a worker while it waits on its own
   dependencies, so a slow dependency fills the pool even while the CPU sits idle. On top of that come
   retries (which multiply load exactly when it hurts most), timeouts, circuit breakers, load-balancer health
   checks, autoscaling with warm-up, database failover, cache warm-up and asynchronous queues with consumer
   lag and dead letters. Because it works with rates, it handles anything from ten to millions of requests
   per second.
2. **Tracer requests.** Sampled individual requests walk the same graph using the live state of every
   component: queueing delay drawn from Erlang C, log-normal service times, cache hits and misses, routing
   and failures. They produce the latency percentiles you see, and the traces you can open.

The engine is plain TypeScript with no DOM or React dependency, and it is covered by unit tests.
Runs are deterministic: the same design and the same seed always give exactly the same result.

> **A note on the numbers.** Stampede is a learning tool, not a benchmark. The defaults are realistic
> orders of magnitude (a cache answers in about a millisecond; a cross-continent round trip takes around
> 150 ms), not measurements of a particular product. What transfers to real systems is the _shape_ of the
> behaviour: where latency bends, what fails first, and why.

## 🚀 Getting started

You need [Node.js](https://nodejs.org/) 20.19+ or 22.12+.

```bash
git clone https://github.com/ganievismoil949-debug/stampede.git
cd stampede
npm install
npm run dev
```

Then open <http://localhost:5173>.

| Command             | What it does                                           |
| ------------------- | ------------------------------------------------------ |
| `npm run dev`       | Start the dev server with hot reload                   |
| `npm run build`     | Build the production site into `dist/`                 |
| `npm run preview`   | Serve the production build locally                     |
| `npm test`          | Run the unit tests (engine, challenges, sharing)       |
| `npm run typecheck` | Type-check the whole project                           |
| `npm run check`     | Typecheck, test and build, the same steps CI runs      |

### Deploy your own copy

The build is a static site with relative paths, so `dist/` works on any static host and under any sub-path.

- **GitHub Pages:** in your repository go to **Settings → Pages** and set **Source** to **GitHub Actions**.
  Every push to `main` then runs the included [deploy workflow](.github/workflows/deploy.yml).
- **Netlify, Vercel, Cloudflare Pages and others:** build command `npm run build`, output directory `dist`.
- **Link previews:** the `og:url`, `og:image` and `twitter:image` tags in [`index.html`](index.html) hold this
  site's full address, because link previews need one. Point them at your own copy.

## 🔗 Sharing and embedding

Press **Share** in the top bar. A share link looks like `https://ganievismoil949-debug.github.io/stampede/#d=…`.
The design is compressed into the part after `#`, which browsers never send to a server. When a link is
opened, Stampede validates it and clamps every value to a sane range, so a crafted link cannot break the page.

To embed a live, read-only simulation, copy the snippet from the Share dialog. It looks like this:

```html
<iframe
  src="https://ganievismoil949-debug.github.io/stampede/?embed=1#d=…"
  width="100%" height="560" style="border:0;border-radius:12px"
  loading="lazy" title="My design — Stampede"></iframe>
```

On a light page, add `&theme=light` after `embed=1` to match it. The same `?theme=light` or `?theme=dark`
works on any link, without changing the visitor's saved choice.

## ⌨️ Keyboard shortcuts

| Keys                                  | Action                           |
| ------------------------------------- | -------------------------------- |
| <kbd>Space</kbd>                      | Run / pause                      |
| <kbd>R</kbd>                          | Reset the simulation clock       |
| <kbd>F</kbd>                          | Fit the design to the screen     |
| <kbd>Del</kbd>                        | Delete the selection             |
| <kbd>Ctrl</kbd> + <kbd>D</kbd>        | Duplicate the selected component |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd>        | Undo                             |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> | Redo                 |
| <kbd>Esc</kbd>                        | Deselect, or close a dialog      |
| <kbd>?</kbd>                          | Help                             |

## 🗂️ Project structure

```text
src/
├── engine/     The simulation: plain TypeScript, no DOM, unit-tested
│   ├── simulator.ts   Hybrid fluid + tracer model
│   ├── catalog.ts     Component kinds, parameters, defaults and the "Learn" docs
│   ├── review.ts      Design review rules
│   └── stress.ts      "Find the breaking point" sweep (runs in a Web Worker)
├── content/    Challenges and templates: plain data, easy to contribute to
├── sim/        Controller that drives the engine from the UI
├── store/      Zustand stores: design and undo history, app state, live metrics
├── ui/         React components: canvas, nodes, edges, inspector, dock and dialogs
└── lib/        Sharing, storage, formatting and PNG export
```

Built with [React](https://react.dev/), [React Flow](https://reactflow.dev/), [Zustand](https://zustand.docs.pmnd.rs/),
[Tailwind CSS](https://tailwindcss.com/), [Vite](https://vite.dev/) and [Vitest](https://vitest.dev/).

## 🗺️ Roadmap

Ideas where help is especially welcome:

- [ ] More challenges: rate limiting, multi-region failover, consistent hashing, event sourcing
- [ ] Multi-region designs with replication lag
- [ ] Custom traffic shapes ("draw your own day")
- [ ] Touch and small-screen support
- [ ] Translations

Have an idea or found a bug? [Open an issue](https://github.com/ganievismoil949-debug/stampede/issues).

## 🤝 Contributing

Contributions are very welcome, especially new challenges and templates, which are plain data in
[`src/content/`](src/content). Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

If Stampede taught you something, consider giving it a ⭐. It helps other people find it.

## 📄 License

[MIT](LICENSE)
