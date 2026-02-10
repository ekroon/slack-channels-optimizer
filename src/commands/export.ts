import { Command } from "commander";
import chalk from "chalk";
import { writeFileSync } from "node:fs";
import { getCredentials } from "../lib/credentials.js";
import { SlackClient } from "../lib/slack-client.js";
import { buildChannelInfoList, fetchSections } from "../lib/slack-data.js";
import type { ChannelInfo } from "../lib/types.js";

function formatLastRead(ts: string | null): string {
  if (!ts) return "never";
  return new Date(parseFloat(ts) * 1000).toISOString().slice(0, 16).replace("T", " ");
}

function generateMarkdown(channels: ChannelInfo[], sectionOrder?: string[]): string {
  const lines: string[] = [];
  lines.push("# Slack Channels Report");
  lines.push("");
  lines.push(`> Generated: ${new Date().toISOString().slice(0, 16).replace("T", " ")}`);
  lines.push(`> Total channels: ${channels.length}`);
  lines.push("");

  // Group by section
  const bySection = new Map<string, ChannelInfo[]>();
  for (const ch of channels) {
    const key = ch.section ?? "(Unsectioned)";
    if (!bySection.has(key)) bySection.set(key, []);
    bySection.get(key)!.push(ch);
  }

  // Use sidebar order if available, then append any remaining sections
  const orderedKeys = sectionOrder
    ? [...sectionOrder.filter((s) => bySection.has(s)), ...[...bySection.keys()].filter((k) => !sectionOrder.includes(k))]
    : [...bySection.keys()];

  for (const section of orderedKeys) {
    const chs = bySection.get(section);
    if (!chs || chs.length === 0) continue;

    lines.push(`## ${section}`);
    lines.push("");
    lines.push("| Channel | Type | Members | Last Read | Purpose |");
    lines.push("|---------|------|---------|-----------|---------|");

    for (const ch of chs.sort((a, b) => a.name.localeCompare(b.name))) {
      const type = ch.isPrivate ? "Private" : "Public";
      const purpose = (ch.purpose || ch.topic || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
      lines.push(
        `| #${ch.name} | ${type} | ${ch.memberCount} | ${formatLastRead(ch.lastRead)} | ${purpose} |`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

export const exportCommand = new Command("export")
  .description("Export channel list to markdown")
  .option("--token <token>", "Manual xoxc token")
  .option("--cookie <cookie>", "Manual xoxd cookie value")
  .option("-o, --output <file>", "Write to file instead of stdout")
  .option("--json", "Output channel data as JSON instead of markdown")
  .action(async (opts) => {
    try {
      const creds = await getCredentials(opts.token, opts.cookie);
      const client = new SlackClient(creds);
      await client.init();
      const [channels, sections] = await Promise.all([
        buildChannelInfoList(client),
        fetchSections(client),
      ]);
      const sectionOrder = sections.map((s) => s.name);

      let output: string;
      if (opts.json) {
        output = JSON.stringify(channels, null, 2);
      } else {
        output = generateMarkdown(channels, sectionOrder);
      }

      if (opts.output) {
        writeFileSync(opts.output, output, "utf-8");
        console.error(chalk.green(`✓ Exported to ${opts.output}`));
      } else {
        console.log(output);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(chalk.red(`✗ ${msg}`));
      process.exit(1);
    }
  });
