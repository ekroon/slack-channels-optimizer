import { Command } from "commander";
import chalk from "chalk";
import { getCredentials, clearCachedCredentials } from "../lib/credentials.js";
import { SlackClient } from "../lib/slack-client.js";

export const authCommand = new Command("auth")
  .description("Extract & verify Slack credentials from the Desktop app")
  .option("--token <token>", "Manual xoxc token")
  .option("--cookie <cookie>", "Manual xoxd cookie value")
  .option("--clear", "Clear cached credentials")
  .option("--json", "Output as JSON")
  .action(async (opts) => {
    if (opts.clear) {
      clearCachedCredentials();
      if (!opts.json) console.log(chalk.green("Cached credentials cleared."));
      return;
    }

    try {
      const creds = await getCredentials(opts.token, opts.cookie);
      const client = new SlackClient(creds);
      await client.init();
      const res = await client.call("auth.test");

      const info = {
        ok: true,
        user: res.user as string,
        userId: res.user_id as string,
        team: res.team as string,
        teamId: res.team_id as string,
        url: res.url as string,
        tokenPrefix: creds.token.substring(0, 15) + "...",
      };

      if (opts.json) {
        console.log(JSON.stringify(info, null, 2));
      } else {
        console.log(chalk.green("✓ Authenticated successfully"));
        console.log(`  User:      ${chalk.bold(info.user)}`);
        console.log(`  Team:      ${chalk.bold(info.team)}`);
        console.log(`  Workspace: ${info.url}`);
        console.log(`  Token:     ${chalk.dim(info.tokenPrefix)}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (opts.json) {
        console.log(JSON.stringify({ ok: false, error: msg }));
      } else {
        console.error(chalk.red(`✗ Authentication failed: ${msg}`));
      }
      process.exit(1);
    }
  });
