import { Command } from "commander";
import chalk from "chalk";
import Table from "cli-table3";
import { getCredentials } from "../lib/credentials.js";
import { SlackClient } from "../lib/slack-client.js";
import { buildChannelInfoList } from "../lib/slack-data.js";
import type { ChannelInfo } from "../lib/types.js";

function sortChannels(channels: ChannelInfo[], sortBy: string): ChannelInfo[] {
  switch (sortBy) {
    case "last_read":
      return channels.sort((a, b) => {
        const aTs = a.lastRead ?? "0";
        const bTs = b.lastRead ?? "0";
        return aTs.localeCompare(bTs);
      });
    case "members":
      return channels.sort((a, b) => b.memberCount - a.memberCount);
    case "section":
      return channels.sort((a, b) => {
        const aS = a.section ?? "zzz";
        const bS = b.section ?? "zzz";
        return aS.localeCompare(bS) || a.name.localeCompare(b.name);
      });
    case "name":
    default:
      return channels.sort((a, b) => a.name.localeCompare(b.name));
  }
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.substring(0, max - 1) + "…" : s;
}

export const channelsCommand = new Command("channels")
  .description("List all channels you are in, with section/group info")
  .option("--token <token>", "Manual xoxc token")
  .option("--cookie <cookie>", "Manual xoxd cookie value")
  .option("--json", "Output as JSON")
  .option("--sort <field>", "Sort by: name, last_read, members, section", "section")
  .option("--members", "Include member counts (slower, calls API per channel)")
  .action(async (opts) => {
    try {
      const creds = await getCredentials(opts.token, opts.cookie);
      const client = new SlackClient(creds);
      await client.init();
      let channels = await buildChannelInfoList(client, { includeMembers: opts.members });
      channels = sortChannels(channels, opts.sort);

      if (opts.json) {
        console.log(JSON.stringify(channels, null, 2));
        return;
      }

      console.log(chalk.bold(`\nYou are in ${channels.length} channels:\n`));

      const table = new Table({
        head: [
          chalk.cyan("Channel"),
          chalk.cyan("Section"),
          chalk.cyan("Members"),
          chalk.cyan("Last Read"),
          chalk.cyan("Purpose"),
        ],
        colWidths: [25, 18, 9, 22, 40],
        wordWrap: true,
      });

      for (const ch of channels) {
        const prefix = ch.isPrivate ? "🔒 " : "#  ";
        const lastRead = ch.lastRead
          ? new Date(parseFloat(ch.lastRead) * 1000).toISOString().slice(0, 16).replace("T", " ")
          : chalk.dim("never");

        table.push([
          prefix + ch.name,
          ch.section ?? chalk.dim("(none)"),
          String(ch.memberCount),
          lastRead,
          truncate(ch.purpose || ch.topic || "", 38),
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
