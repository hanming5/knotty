<p align="center"><img src="public/icon-192.png" width="96" alt="" /></p>

<h1 align="center">Knotty</h1>

<p align="center">Choose a plywood furniture base, adjust it to your space and see how it goes together: 3D design, cut lists and estimated materials. Connect an expert (an LLM) when you want to request other changes.</p>

<p align="center"><a href="https://rodacato.github.io/knotty/"><strong>Meet Knotty</strong></a> · <a href="https://rodacato.github.io/knotty/catalog/#catalog"><strong>Explore the catalog</strong></a></p>

![Knotty: a bookcase from the catalog, opened in the Studio, widened to 120 cm and reviewed before buying](design/brand/demo/main.gif)

The proposal, the decisions and the state live in [docs/PROPUESTA.md](docs/PROPUESTA.md) (in Spanish). The app itself is in Mexican Spanish.

## See it in action

| Find any piece | Catch what would fail | Try it in a room |
|---|---|---|
| ![The spotlight: the magnifier, «zapatera», and the Studio swaps to that piece](design/brand/demo/spotlight.gif) | ![A 2 m wide bookcase: its shelves would sag, so it stays a proposal until a centre support is applied](design/brand/demo/structure.gif) | ![«Ver en tu espacio»: the bookcase in an example room, next to a TV stand, then the floor plan](design/brand/demo/room.gif) |
| `⌘K` or the magnifier searches the catalog by name, room, style or code and opens the piece in the Studio. | A change that leaves critical findings stays a proposal; Knotty offers the fix. | Combine pieces in an example room before building one. |

The clips are recorded from the app. `npm run brand:demo` remakes them ([design/brand/README.md](design/brand/README.md)).

## Development

```bash
npm install
npm run dev        # landing at /; catalog and app at /catalog/
npm test           # domain, use cases and adapters
npm run typecheck
npm run build      # dist/, ready for GitHub Pages
npm run compare    # the bench against real experts; costs tokens, by hand only
```

Before opening a PR, [CONTRIBUTING.md](CONTRIBUTING.md) says how to check that a change works, and [docs/workflows.md](docs/workflows.md) what to do and where each thing goes.

Install it from the browser as a PWA. Let the first online visit finish caching the app before going offline. Remote experts need a connection.

The Studio starts in **Sin experto**. You can open a ficha and ask for changes to measures, quantities and options locally. Choose **Simulado** for fixed test responses.

**Bring your own key (BYOK).** In **Conectar experto**, use your Anthropic API key for Claude or your OpenAI API key for GPT models. For [SheLLM](https://rodacato.github.io/SheLLM/), enter your instance’s HTTPS API address, with or without `/v1`, and its own key if required. Local instances can also use HTTP on `localhost` or `127.0.0.1` with your chosen port. The browser sends requests, attached photos and the corresponding key directly to the selected service.

Knotty stores keys in memory, in the current tab or encrypted in the browser with a passphrase. Re-enter your optional SheLLM key when changing its address or upgrading from a version that saved keys without an address. Use the final API URL because provider requests do not follow redirects.

## Architecture

- `src/domain/`: the furniture model, operations, validation, structural rules. Pure TypeScript, in groups by intent (`materials/`, `design/`, `estimate/`, `checks/`, `editing/`, `furniture/`, `session/`).
- `src/application/`: use cases and context for the LLM.
- `bench/` holds fixed cases and module variants.
- `src/ports/`: interfaces to the outside.
- `src/adapters/`: Anthropic, OpenAI and SheLLM, the simulated expert, IndexedDB with a localStorage fallback for the open design, catalog, images and log. The prompts are in `src/adapters/llm/prompts/`.
- `src/ui/`: React and the 3D scene.
- `public/catalog/catalog.json`: materials, hardware and layout parameters; it is edited without touching code.

The Materials review states, cancellation behavior and printable guide are documented in [docs/materials.md](docs/materials.md).

`src/architecture.test.ts` checks that no layer imports what it must not.

## Brand

The brand source lives in [design/brand/](design/brand/README.md): identity, [guidelines](design/brand/guidelines.md), [marketing copy](design/brand/marketing.md) and a map of every generated runtime copy. The downloadable kit (logo, fonts and licenses, tokens, guidelines, marketing copy, product examples and social card) is generated into `public/brand/` with `npm run brand:kit` and served at [/knotty/brand/knotty-brand-kit.zip](https://rodacato.github.io/knotty/brand/knotty-brand-kit.zip).

The [root landing](index.html), [catalog and app](catalog/index.html), [legacy presentation redirect](presentacion/index.html) and [brand guide](marca/index.html) share one identity. Preview routes, fragment navigation and PWA compatibility are in [docs/brand.md](docs/brand.md). The [source mark](src/ui/system/knot.svg) generates the variants in `scripts/brand/`. Regenerating the downloadable kit, favicon, PWA icons and share image (`public/share.png`) uses Node, `rsvg-convert` and Python with the export dependencies. Setup and regeneration: [scripts/brand/README.md](scripts/brand/README.md).
