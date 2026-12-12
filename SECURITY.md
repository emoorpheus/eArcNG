# Security policy

eArcNG runs as root on a rooted LG webOS TV (a background bridge started from the Homebrew Channel `init.d` hook) and, in `ui native` mode, bind-mounts patched copies of system QML files. Please treat problems in these areas as security-relevant:

- anything that makes the bridge, the installer or the app execute attacker-controlled input (flags passed to `args`, files read from the TV, `luna-send` payloads);
- anything that modifies firmware files instead of mounting copies, or leaves the TV unable to start its UI;
- leaks of the TV address, keys or other private data through `report` or logs.

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please do **not** open a public issue with exploit details. Use GitHub's private vulnerability reporting (repository **Security** tab → **Report a vulnerability**) if it is available. If it is not, open an issue that says only that you have a security report, and the maintainer will arrange a private channel.

Expect an answer on a best-effort basis; this is a hobby project.

## Out of scope

The security of the rooting method, the Homebrew Channel, LG firmware, or the soundbar itself. Use root access to your TV at your own risk.
