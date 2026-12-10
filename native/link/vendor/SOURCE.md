# Vendored Ableton Link

Copied as is, not edited. Update both together, then build again with `npm run build:native`.

| Part | Source | Version | Commit | License |
|---|---|---|---|---|
| `link/include/` | https://github.com/Ableton/link | tag `Link-4.1.1` | `5ba907ae027a8c2ec8824463e37296dcefc5e9be` | GPL-2.0-or-later (`link/LICENSE.md`, `link/GNU-GPL-v2.0.md`) |
| `asio/include/` | https://github.com/chriskohlhoff/asio (Link's `modules/asio-standalone` submodule at that tag) | asio 1.38.2 | `8806a6803cde7054c3049d3666d3ec36786568c5` | Boost Software License 1.0 (`asio/LICENSE_1_0.txt`, `asio/COPYING`) |

The asio version is also in `ASIO_VERSION_NAMESPACE` in `../binding.gyp` (Link's CMake derives it the same way): change it with asio.
