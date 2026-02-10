import { Command } from "commander";
import chalk from "chalk";
import { getCredentials } from "../lib/credentials.js";
import { SlackClient } from "../lib/slack-client.js";
import {
  fetchSections,
  createSection,
  assignChannelsToSection,
  buildChannelInfoList,
} from "../lib/slack-data.js";

export const assignCommand = new Command("assign")
  .description("Assign channels to a sidebar section/group")
  .option("--token <token>", "Manual xoxc token")
  .option("--cookie <cookie>", "Manual xoxd cookie value")
  .option("--channel <ids>", "Comma-separated channel IDs or names to move")
  .option("--section <name>", "Target section name (created if it doesn't exist)")
  .option("--json", "Output as JSON")
  .action(async (opts) => {
    try {
      if (!opts.channel || !opts.section) {
        console.error(
          chalk.red("✗ Both --channel and --section are required.\n") +
            "Usage: slack-opt assign --channel C123,C456 --section \"My Section\"\n" +
            "       slack-opt assign --channel general,random --section \"Core\""
        );
        process.exit(1);
      }

      const creds = await getCredentials(opts.token, opts.cookie);
      const client = new SlackClient(creds);
      await client.init();
      // Resolve channel names to IDs if needed
      const inputChannels: string[] = opts.channel.split(",").map((s: string) => s.trim());
      let channelIds: string[];

      const hasNonIds = inputChannels.some((c: string) => !c.startsWith("C") && !c.startsWith("G"));
      if (hasNonIds) {
        // Need to resolve names to IDs
        const allChannels = await buildChannelInfoList(client);
        const nameMap = new Map(allChannels.map((ch) => [ch.name, ch.id]));
        channelIds = inputChannels.map((input: string) => {
          if (input.startsWith("C") || input.startsWith("G")) return input;
          const id = nameMap.get(input.replace(/^#/, ""));
          if (!id) throw new Error(`Channel not found: ${input}`);
          return id;
        });
      } else {
        channelIds = inputChannels;
      }

      // Find or create section
      const sections = await fetchSections(client);
      let targetSection = sections.find(
        (s) => s.name.toLowerCase() === opts.section.toLowerCase()
      );

      if (!targetSection) {
        if (!opts.json) {
          console.log(chalk.yellow(`Section "${opts.section}" not found, creating it...`));
        }
        targetSection = await createSection(client, opts.section);
      }

      // Find current section for each channel (for removal)
      const channelCurrentSection = new Map<string, string>();
      for (const sec of sections) {
        if (sec.channel_ids) {
          for (const cid of sec.channel_ids) {
            if (channelIds.includes(cid)) {
              channelCurrentSection.set(cid, sec.id);
            }
          }
        }
      }

      // Group by current section for bulk operations
      const byCurrentSection = new Map<string | undefined, string[]>();
      for (const cid of channelIds) {
        const currentSec = channelCurrentSection.get(cid);
        if (!byCurrentSection.has(currentSec)) byCurrentSection.set(currentSec, []);
        byCurrentSection.get(currentSec)!.push(cid);
      }

      for (const [fromSectionId, cids] of byCurrentSection) {
        await assignChannelsToSection(client, targetSection.id, cids, fromSectionId);
      }

      const result = {
        ok: true,
        section: targetSection.name,
        sectionId: targetSection.id,
        channelsMoved: channelIds.length,
        channelIds,
      };

      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          chalk.green(
            `✓ Moved ${channelIds.length} channel(s) to section "${targetSection.name}"`
          )
        );
      }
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
