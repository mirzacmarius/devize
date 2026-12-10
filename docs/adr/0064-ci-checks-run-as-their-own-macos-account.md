# CI checks run as their own macOS account

Builds on ADR 0053. Heavy runs each check over SSH as the account it reaches the Mac with. Until now that was Marius's own account, so the code of every PR ran with his files, SSH keys, `gh` token and browser data within reach. Agents push every PR, and a PR can change any file a check runs, `.ci/run.sh` and `package.json` included. Marius asked on 10 December 2026 to make CI better; this is the safety part of that.

## How

- **`devize-ci`**, a standard macOS account (no admin, hidden from the login window, a random password nobody keeps), runs the checks. `.ci/setup-ci-user.sh` creates it with `sudo`, lets heavy's key (`~/.ssh/heavy_ed25519`) sign in to it from this Mac only (`from="127.0.0.1,::1"`), adds it to Remote Login's allowed accounts, gives it Homebrew's rsync and Git for SSH commands, and a copy of the Bun that `.ci/setup-mac.sh` downloaded and checked.
- **Heavy's host `local` becomes `devize-ci@localhost`** (`heavy host add local devize-ci@localhost --replace`). The PR gate itself still runs as Marius: it reads GitHub and posts `ci-cd/gate` with his `gh` login, and sends each check to the host with heavy, as before. A check's copy of the tree, its `node_modules`, Turbo's cache (ADR 0067) and Node all live in `devize-ci`'s home.
- **`.ci/setup-mac.sh` keeps it.** Once the account exists, it leaves the host as it is and runs `.ci/setup-ci-user.sh` again at the end, which copies a new Bun after `packageManager` moves.
- Going back is one line: `heavy host add local localhost --replace`.

## Consequences

- A PR's code can no longer read Marius's home, keys or tokens. It can still use the network and everything `devize-ci` may read, and nothing stops it from filling the disk or using the CPU: this separates accounts, it is not a sandbox.
- The first check after the switch installs every dependency and builds Turbo's cache from nothing in the new home.
- The script needs Marius's password once (`sudo`), and Remote Login must allow `devize-ci` when it is limited to some accounts.
- macOS may show a notice that a new account was created.
- This covers the Mac only. Checks that heavy sends to the iMac still run as Marius there, until the iMac gets an account of its own the same way.
