# Contributing to eArcNG

Thanks for helping. Reports from TVs and soundbars other than the field-tested setup are the most useful contribution: run `./tools/earcng.sh root@<TV-IP> report` and open an issue with the [report form](https://github.com/emoorpheus/eArcNG/issues/new?template=report.yml). The report contains no TV address; read it before posting.

## Before you open a pull request

- Every change ships with tests; a bug fix gets a test that fails without the fix. How to run them: [docs/testing.md](docs/testing.md).
- Keep the code constraints (see [AGENTS.md](AGENTS.md) for the full list):

  | Path | Constraint |
  |---|---|
  | `backend/cec_volume_bridge.py`, `backend/ipk.py` | Python 3.6+, standard library only |
  | `backend/*.sh`, `backend/95-cec-volume-bridge` | POSIX sh for BusyBox ash, no bashisms |
  | `app/` | ES5, no build step, no dependencies |
  | `tools/earcng.sh` | Bash 3.2+ (macOS stock bash) |

- The version lives in three places and must match: `VERSION` in `backend/cec_volume_bridge.py`, `version` in `app/appinfo.json`, the footer in `app/index.html`.
- Change `README.md` and `README.ru.md` together. Add user-visible changes under `## [Unreleased]` in `CHANGELOG.md`.
- Describe TV behavior only from real tests on a TV. Anything not checked there is written as untested.
- No IP addresses, SSH keys, tokens or home-directory paths in the repository; use `192.0.2.x` (RFC 5737) in tests and `<TV-IP>` in docs.
- Native mode safety is not negotiable: firmware files are never modified, the QML patch is mounted only if every replacement matched, TV and soundbar mute are never touched.

## Releases

Maintainer only; see the "Release" section of [AGENTS.md](AGENTS.md).
