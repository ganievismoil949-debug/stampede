# Contributing to Stampede

Thanks for wanting to help! Stampede gets better with every new challenge, template, component and bug
report, and you do not need to be a distributed-systems expert to contribute.

## Ways to help

- **Report a bug.** Open an issue with steps to reproduce. A share link to the design that misbehaves
  is the most useful thing you can attach (press **Share** in the top bar).
- **Suggest or build a challenge.** Real incidents make the best levels. See [Adding a challenge](#adding-a-challenge).
- **Add a template.** A well-known architecture that people can start from.
- **Check the numbers.** If a default looks unrealistic for the component it describes, tell us,
  ideally with a source.
- **Improve the docs**, the in-app "Learn" texts, or translations.

## Development setup

You need Node.js 20.19+ or 22.12+ (an [`.nvmrc`](.nvmrc) is included).

```bash
npm install
npm run dev     # http://localhost:5173
```

Before opening a pull request, run the same checks CI runs:

```bash
npm run check   # typecheck + unit tests + production build
```

## How the code is organised

| Folder         | What lives there                                                                        |
| -------------- | --------------------------------------------------------------------------------------- |
| `src/engine/`  | The simulation. Plain TypeScript: no React, no DOM, no imports from `ui/` or `store/`. |
| `src/content/` | Challenges and templates, written as plain data.                                        |
| `src/sim/`     | The controller that runs the engine and feeds the UI.                                   |
| `src/store/`   | Zustand stores: the design and its undo history, app state, live metrics.               |
| `src/ui/`      | React components.                                                                       |
| `src/lib/`     | Sharing, storage, formatting, image export.                                             |

### Rules for the engine

1. **Stay deterministic.** Never use `Math.random()` or wall-clock time inside `src/engine/`. Use the
   simulator's seeded random generator (`this.rng`). The same design and seed must always produce the
   same result, because challenge scores depend on it.
2. **Stay headless.** The engine must run in Node (the tests do) and in a Web Worker (the breaking-point
   sweep does).
3. **Explain, don't just compute.** If you add a behaviour that can make a design fail, add an event-log
   message or an insight that says what happened in plain English.
4. **Test it.** Behaviour changes need a test in `src/engine/simulator.test.ts`.

## Adding a challenge

Challenges live in [`src/content/challenges.ts`](src/content/challenges.ts). A challenge is a plain object:

- `title`, `difficulty`, `concepts` and a one-line `teaser` for the level list
- `brief`: the situation, in two or three short paragraphs
- `start`: the design the player begins with, and `solution`: a reference design that passes
- `objectives`: what must hold during the test (p99 latency, error rate, cost, queue lag…), plus
  exactly **two** `bonus` objectives for the extra stars
- `events`: the incidents to script (traffic spikes, crashes, slow dependencies…)
- `constraints`: the "physics" the player cannot change, such as capacity per instance
- `hints` (revealed one at a time) and a `lesson` shown after passing

You do not have to prove by hand that your level is fair. The test suite plays every level twice:
**the starting design must fail, and the reference solution must earn three stars.** If `npm test`
passes, your level is solvable.

Good challenges teach **one** idea, start from a design that looks reasonable, and fail in a way the
player can see on the canvas.

## Adding a template

Templates live in [`src/content/templates.ts`](src/content/templates.ts). The tests check that every
template uses legal connections and stays healthy at its normal traffic (error rate below 1%, p99 below
800 ms), and that it survives a round trip through a share link.

## Adding a component kind

1. Describe it in [`src/engine/catalog.ts`](src/engine/catalog.ts): name, tagline, category,
   default parameters, editable parameters and its "Learn" docs.
2. Give it an icon in [`src/ui/icons.ts`](src/ui/icons.ts).
3. Teach the simulator how it routes and fails, in [`src/engine/simulator.ts`](src/engine/simulator.ts).
4. Add design-review rules for its classic mistakes in [`src/engine/review.ts`](src/engine/review.ts).
5. Add tests.

## Style

- TypeScript in strict mode. Avoid `any`.
- Keep UI text short, plain and in sentence case. Explain _why_, not only _what_.
- Use the semantic colour tokens from [`src/index.css`](src/index.css), such as `bg-panel`,
  `text-fg-muted`, `border-line`, `text-accent` and `text-bad`, never raw palette colours like
  `text-rose-400`. That keeps the dark and light themes in step. Colour always means something:
  one accent for actions, selection and traffic, and green, amber and red only for health.
- Keep pull requests focused: one feature or fix per pull request.

## Pull request checklist

- [ ] `npm run check` passes
- [ ] New behaviour is covered by a test
- [ ] UI changes include a screenshot or a short GIF in the pull request description (both themes if colours changed)

## Be kind

Be respectful and assume good intent. Everyone was a beginner at system design once, and this project
exists to help people learn.
