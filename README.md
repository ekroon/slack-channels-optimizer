# slack-channels-optimizer

A CLI tool to inspect, manage, and optimize your Slack channels and sidebar sections. Works with Enterprise Grid by extracting credentials directly from the Slack Desktop app — no Slack app installation or admin approval needed.

Designed to be used by both humans and AI agents (all commands support `--json` output).

## Quick Start

```bash
npm install
npm run build
node dist/cli.js auth        # Verify credentials (approve the macOS Keychain prompt)
node dist/cli.js channels    # List all your channels with sections
```

Or link globally:

```bash
npm link
slack-opt auth
slack-opt channels --json
```

## Commands

### `slack-opt auth`

Extract and verify Slack credentials from the Desktop app.

```bash
slack-opt auth              # Verify credentials
slack-opt auth --json       # JSON output
slack-opt auth --clear      # Clear cached credentials
```

### `slack-opt channels`

List all channels you're in, with sidebar section, last read time, and purpose.

```bash
slack-opt channels                    # Pretty table
slack-opt channels --json             # JSON for AI agents
slack-opt channels --sort last_read   # Sort by last read (stale first)
slack-opt channels --sort name        # Sort alphabetically
slack-opt channels --sort section     # Sort by section (default)
slack-opt channels --members          # Include member counts (slower)
```

### `slack-opt export`

Export channel data to markdown, grouped by sidebar section.

```bash
slack-opt export                      # Print to stdout
slack-opt export -o channels.md       # Write to file
slack-opt export --json               # Export as JSON instead
```

### `slack-opt sections`

List your sidebar sections/groups.

```bash
slack-opt sections            # Pretty table
slack-opt sections --json     # JSON output
```

### `slack-opt assign`

Move channels to a sidebar section. Creates the section if it doesn't exist.

```bash
# By channel name
slack-opt assign --channel general,random --section "Core"

# By channel ID
slack-opt assign --channel C123,C456 --section "My Section"

# JSON output for AI agents
slack-opt assign --channel general --section "Archive" --json
```

## How Auth Works

The CLI extracts credentials from the Slack Desktop app:

1. **xoxc token** — read from `~/Library/Application Support/Slack/Local Storage/leveldb/`
2. **xoxd cookie** — decrypted from `~/Library/Application Support/Slack/Cookies` using the "Slack Safe Storage" key in macOS Keychain

On first run, macOS will show a Keychain access prompt. Credentials are cached to `~/.slack-optimizer/credentials.json` for 4 hours.

You can also provide credentials manually:

```bash
slack-opt channels --token xoxc-... --cookie xoxd-...
```

## AI Agent Workflow

This tool is designed to be called by AI agents. Example workflow:

```bash
# 1. Agent exports all channel data
slack-opt channels --json > channels.json

# 2. Agent analyzes the data and identifies:
#    - Stale channels (old last_read timestamps)
#    - Channels that could be grouped better
#    - Channels without clear purpose

# 3. Agent creates a new section and moves channels
slack-opt assign --channel ch1,ch2,ch3 --section "To Review" --json

# 4. User reviews "To Review" section and leaves channels manually in Slack
```

## Requirements

- macOS (credential extraction uses macOS Keychain)
- Slack Desktop app installed and logged in
- Node.js 18+

## Notes

- Sidebar section APIs are undocumented Slack internals and may break in future Slack updates
- Works with Enterprise Grid workspaces
- Credentials are treated as sensitive — cache file is created with `0600` permissions
