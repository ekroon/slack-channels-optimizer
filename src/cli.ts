#!/usr/bin/env node
import { Command } from "commander";
import { authCommand } from "./commands/auth.js";
import { channelsCommand } from "./commands/channels.js";
import { exportCommand } from "./commands/export.js";
import { sectionsCommand } from "./commands/sections.js";
import { assignCommand } from "./commands/assign.js";

const program = new Command();

program
  .name("slack-opt")
  .description("Inspect, manage, and optimize your Slack channels and sidebar sections")
  .version("1.0.0");

program.addCommand(authCommand);
program.addCommand(channelsCommand);
program.addCommand(exportCommand);
program.addCommand(sectionsCommand);
program.addCommand(assignCommand);

program.parse();
