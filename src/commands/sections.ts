import { Command } from "commander";
import chalk from "chalk";
import Table from "cli-table3";
import { getCredentials } from "../lib/credentials.js";
import { SlackClient } from "../lib/slack-client.js";
import { fetchSections } from "../lib/slack-data.js";

export const sectionsCommand = new Command("sections")
  .description("List sidebar sections/groups")
  .option("--token <token>", "Manual xoxc token")
  .option("--cookie <cookie>", "Manual xoxd cookie value")
  .option("--json", "Output as JSON")
  .action(async (opts) => {
    try {
      const creds = await getCredentials(opts.token, opts.cookie);
      const client = new SlackClient(creds);
      await client.init();
      const sections = await fetchSections(client);

      if (opts.json) {
        console.log(JSON.stringify(sections, null, 2));
        return;
      }

      if (sections.length === 0) {
        console.log(chalk.yellow("No sidebar sections found."));
        return;
      }

      console.log(chalk.bold(`\n${sections.length} sidebar sections:\n`));

      const table = new Table({
        head: [
          chalk.cyan("Section"),
          chalk.cyan("ID"),
          chalk.cyan("Channels"),
          chalk.cyan("Type"),
        ],
      });

      for (const sec of sections) {
        table.push([
          sec.name || chalk.dim("(default)"),
          sec.id,
          String(sec.channel_ids?.length ?? 0),
          sec.type ?? "",
        ]);
      }

      console.log(table.toString());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (opts.json) {
        console.log(JSON.stringify({ ok: false, error: msg }));
      } else {
        console.error(chalk.red(`✗ ${msg}`));
      }
      process.exit(1);
    }
  });
