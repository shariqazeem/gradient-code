#!/usr/bin/env node

import { Command } from 'commander';
import { loginCommand } from '../src/commands/login.js';
import { chatCommand, startInteractiveMode } from '../src/commands/chat.js';
import { getModel } from '../src/config.js';

const program = new Command();

program
  .name('gradient-code')
  .description('CLI for vibe coding with Gradient Cloud API')
  .version('0.1.0');

program
  .command('login')
  .description('Save your Gradient API key')
  .argument('[api-key]', 'Your Gradient API key (or enter interactively)')
  .action(loginCommand);

program
  .command('chat')
  .description('Send a prompt to the AI model')
  .argument('<prompt>', 'The prompt to send')
  .option('-m, --model <model>', 'Model to use', getModel())
  .action(chatCommand);

// Default command: treat positional argument as a prompt, or start interactive mode
program
  .argument('[prompt]', 'The prompt to send (omit for interactive mode)')
  .option('-m, --model <model>', 'Model to use', getModel())
  .option('-i, --interactive', 'Start interactive REPL mode')
  .action(async (prompt: string | undefined, options: { model?: string; interactive?: boolean }) => {
    if (prompt && !options.interactive) {
      // Single prompt mode
      await chatCommand(prompt, options);
    } else {
      // Interactive REPL mode
      await startInteractiveMode(options);
    }
  });

program.parse();
