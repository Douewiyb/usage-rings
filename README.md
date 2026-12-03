# usage-rings

A Claude Code mod that shows your usage as colored rings right above the prompt box:

| Ring | Shows |
|---|---|
| **Context** | % of the context window used, with `(tokens/max)` |
| **5h** | % of the 5-hour plan limit used |
| **Weekly** | % of the weekly plan limit used |
| **Cache hit** | % of the last request's input read from the prompt cache |
| **Cache left** | % of the prompt cache's lifetime remaining |

Rings turn green, yellow and red as usage rises (under 60%, 60–85%, over 85%); the two cache rings use the reverse scale, since higher is better. The desktop app's Code tab draws real rings; the terminal draws ○ ◔ ◑ ◕ ● glyphs. The 5h and Weekly rings need a Claude subscription plan. It does not appear in the Chat tab, which mods cannot reach.

## Install

This is a private repository: you need read access on GitHub, and a git credential for github.com on your machine (an SSH key, or `gh auth login` then `gh auth setup-git`).

At the prompt of a Claude Code terminal session:

```
/plugin install usage-rings --marketplace Douewiyb/usage-rings
```

Answer `y` to add the marketplace, then press Enter to pick the user scope.

From a shell:

```
claude plugin install usage-rings --marketplace Douewiyb/usage-rings
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `Douewiyb/usage-rings`, then **Add plugin**.
