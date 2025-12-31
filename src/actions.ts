import chalk from 'chalk';
import ora, { Ora } from 'ora';

/**
 * Actions Module - Professional Claude Code-style UI
 *
 * Displays structured action blocks instead of raw streaming:
 * - File operations with diffs
 * - Command execution with status
 * - Clean, compact output
 */

// ============================================================================
// Types
// ============================================================================

export type ActionType =
  | 'read'
  | 'write'
  | 'edit'
  | 'execute'
  | 'search'
  | 'think'
  | 'complete';

export interface ActionDisplay {
  type: ActionType;
  title: string;
  path?: string;
  content?: string;
  diff?: DiffLine[];
  output?: string;
  status: 'pending' | 'running' | 'success' | 'error';
  autoApprove?: boolean;
}

export interface DiffLine {
  type: 'add' | 'remove' | 'context';
  content: string;
  lineNum?: number;
}

// ============================================================================
// Icons & Colors
// ============================================================================

const ACTION_ICONS: Record<ActionType, string> = {
  read: '📖',
  write: '📝',
  edit: '✏️',
  execute: '⚡',
  search: '🔍',
  think: '💭',
  complete: '✅',
};

const ACTION_VERBS: Record<ActionType, string> = {
  read: 'Read',
  write: 'Write',
  edit: 'Edit',
  execute: 'Run',
  search: 'Search',
  think: 'Thinking',
  complete: 'Done',
};

// ============================================================================
// Thinking Spinner (Professional)
// ============================================================================

let thinkingSpinner: Ora | null = null;
let thinkingStartTime = 0;

export function startThinking(): void {
  thinkingStartTime = Date.now();
  thinkingSpinner = ora({
    text: chalk.dim('Thinking...'),
    spinner: 'dots',
    color: 'cyan',
  }).start();
}

export function updateThinking(status: string): void {
  if (thinkingSpinner) {
    const elapsed = ((Date.now() - thinkingStartTime) / 1000).toFixed(1);
    thinkingSpinner.text = chalk.dim(`${status} (${elapsed}s)`);
  }
}

export function stopThinking(): void {
  if (thinkingSpinner) {
    thinkingSpinner.stop();
    thinkingSpinner = null;
  }
}

// ============================================================================
// Action Block Display
// ============================================================================

/**
 * Display a professional action block
 */
export function displayAction(action: ActionDisplay): void {
  const icon = ACTION_ICONS[action.type];
  const verb = ACTION_VERBS[action.type];

  // Header line
  const headerColor = action.status === 'error' ? chalk.red :
                      action.status === 'success' ? chalk.green :
                      chalk.cyan;

  if (action.type === 'think') {
    // Thinking is shown differently
    console.log(chalk.dim(`  ${icon} ${action.title}`));
    return;
  }

  console.log();
  console.log(headerColor(`${icon} ${verb}`) + (action.path ? chalk.white(` ${action.path}`) : '') +
              (action.title && !action.path ? chalk.dim(` ${action.title}`) : ''));

  // Show diff for write/edit operations
  if (action.diff && action.diff.length > 0) {
    displayCompactDiff(action.diff);
  }

  // Show output for execute operations
  if (action.output) {
    displayCompactOutput(action.output);
  }
}

/**
 * Display a compact diff (like Claude Code)
 */
function displayCompactDiff(diff: DiffLine[], maxLines: number = 12): void {
  const additions = diff.filter(l => l.type === 'add').length;
  const removals = diff.filter(l => l.type === 'remove').length;

  // Stats line
  console.log(chalk.dim('  ') +
              chalk.green(`+${additions}`) +
              chalk.dim(' / ') +
              chalk.red(`-${removals}`));

  // Show first few and last few lines
  const showLines = diff.slice(0, maxLines);
  const remaining = diff.length - showLines.length;

  for (const line of showLines) {
    const prefix = line.type === 'add' ? chalk.green('  + ') :
                   line.type === 'remove' ? chalk.red('  - ') :
                   chalk.dim('    ');
    const content = line.type === 'add' ? chalk.green(line.content) :
                    line.type === 'remove' ? chalk.red(line.content) :
                    chalk.dim(line.content);
    console.log(prefix + content);
  }

  if (remaining > 0) {
    console.log(chalk.dim(`    ... ${remaining} more lines`));
  }
}

/**
 * Display compact command output
 */
function displayCompactOutput(output: string, maxLines: number = 8): void {
  const lines = output.split('\n').filter(l => l.trim());
  const showLines = lines.slice(0, maxLines);
  const remaining = lines.length - showLines.length;

  for (const line of showLines) {
    console.log(chalk.dim('  │ ') + chalk.gray(line));
  }

  if (remaining > 0) {
    console.log(chalk.dim(`  │ ... ${remaining} more lines`));
  }
}

// ============================================================================
// File Diff Generation
// ============================================================================

/**
 * Generate diff lines for new file creation
 */
export function generateNewFileDiff(content: string): DiffLine[] {
  const lines = content.split('\n');
  return lines.map((line, idx) => ({
    type: 'add' as const,
    content: line,
    lineNum: idx + 1,
  }));
}

/**
 * Generate diff lines for file modification
 */
export function generateEditDiff(oldContent: string, newContent: string): DiffLine[] {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  const diff: DiffLine[] = [];

  // Simple line-by-line diff (not full LCS for speed)
  const maxLen = Math.max(oldLines.length, newLines.length);

  for (let i = 0; i < maxLen; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];

    if (oldLine === newLine) {
      // Context line (only show near changes)
      diff.push({ type: 'context', content: oldLine || '', lineNum: i + 1 });
    } else {
      if (oldLine !== undefined) {
        diff.push({ type: 'remove', content: oldLine, lineNum: i + 1 });
      }
      if (newLine !== undefined) {
        diff.push({ type: 'add', content: newLine, lineNum: i + 1 });
      }
    }
  }

  // Collapse long context sections
  return collapseContext(diff);
}

/**
 * Collapse long runs of context lines
 */
function collapseContext(diff: DiffLine[], contextRadius: number = 3): DiffLine[] {
  const result: DiffLine[] = [];
  const changeIndices = new Set<number>();

  // Find indices near changes
  diff.forEach((line, idx) => {
    if (line.type !== 'context') {
      for (let i = Math.max(0, idx - contextRadius); i <= Math.min(diff.length - 1, idx + contextRadius); i++) {
        changeIndices.add(i);
      }
    }
  });

  // Keep only lines near changes
  let lastIncluded = -1;
  diff.forEach((line, idx) => {
    if (changeIndices.has(idx)) {
      if (lastIncluded >= 0 && idx - lastIncluded > 1) {
        // Gap - we skipped some lines
      }
      result.push(line);
      lastIncluded = idx;
    }
  });

  return result;
}

// ============================================================================
// Status Bar
// ============================================================================

let statusBarEnabled = true;

export function setStatusBarEnabled(enabled: boolean): void {
  statusBarEnabled = enabled;
}

export function displayStatusBar(stats: {
  turn: number;
  tokens: number;
  cost: number;
  model: string;
}): void {
  if (!statusBarEnabled) return;

  const costStr = stats.cost < 0.01 ? `$${stats.cost.toFixed(4)}` : `$${stats.cost.toFixed(2)}`;

  console.log();
  console.log(chalk.dim('─'.repeat(50)));
  console.log(
    chalk.dim('  Turn ') + chalk.white(stats.turn.toString()) +
    chalk.dim(' │ ') +
    chalk.dim('Tokens ') + chalk.white(stats.tokens.toLocaleString()) +
    chalk.dim(' │ ') +
    chalk.dim('Cost ') + chalk.green(costStr)
  );
}

// ============================================================================
// Confirmation Prompt (Professional)
// ============================================================================

import { confirm } from '@inquirer/prompts';

// Commands that are safe to auto-approve
const SAFE_COMMAND_PATTERNS = [
  /^cat\s/,
  /^ls\s/,
  /^ls$/,
  /^pwd$/,
  /^echo\s/,
  /^curl\s/,
  /^head\s/,
  /^tail\s/,
  /^wc\s/,
  /^grep\s/,
  /^find\s/,
  /^which\s/,
  /^npm\s+(install|i|ci|run|test|build)/,
  /^yarn\s+(install|add|run|test|build)/,
  /^pnpm\s+(install|add|run|test|build)/,
  /^node\s/,
  /^npx\s/,
  /^python3?\s+-m\s+http\.server/,
  /^tsc/,
  /^sleep\s/,
  /^open\s/,
  /^code\s/,
  /^git\s+(status|log|diff|branch|show)/,
  /^#/,  // Comments
];

// Commands that are DANGEROUS and always need confirmation
const DANGEROUS_PATTERNS = [
  /\brm\s+-rf?\s/,
  /\bsudo\s/,
  /\bgit\s+push/,
  /\bgit\s+reset\s+--hard/,
  /\bchmod\s/,
  /\bchown\s/,
  /\bmv\s.*\/$/,  // Moving to root-like paths
  />\s*\//, // Redirecting to root paths
];

function isSafeCommand(command: string): boolean {
  const trimmed = command.trim();

  // Check if dangerous first
  if (DANGEROUS_PATTERNS.some(p => p.test(trimmed))) {
    return false;
  }

  // Check if safe
  return SAFE_COMMAND_PATTERNS.some(p => p.test(trimmed));
}

/**
 * Smart confirmation - auto-approve safe operations
 */
export async function confirmAction(action: ActionDisplay): Promise<boolean> {
  // Auto-approve safe operations
  const safeOperations = ['read', 'search', 'think'];
  if (safeOperations.includes(action.type)) {
    return true;
  }

  // Auto-approve safe commands
  if (action.type === 'execute' && action.title) {
    if (isSafeCommand(action.title)) {
      displayAction({ ...action, status: 'running' });
      return true;
    }
  }

  // Show the action
  displayAction(action);

  // Prompt for confirmation
  const message = action.type === 'execute'
    ? 'Run this command?'
    : action.type === 'write'
    ? 'Create this file?'
    : 'Apply this change?';

  return confirm({
    message,
    default: true,
  });
}

// ============================================================================
// Summary Display
// ============================================================================

/**
 * Display a professional completion summary
 */
export function displayCompletionSummary(
  filesCreated: string[],
  filesModified: string[],
  commandsRun: number
): void {
  console.log();
  console.log(chalk.green('✓ Complete'));

  if (filesCreated.length > 0) {
    console.log(chalk.dim('  Created: ') + chalk.white(filesCreated.join(', ')));
  }
  if (filesModified.length > 0) {
    console.log(chalk.dim('  Modified: ') + chalk.white(filesModified.join(', ')));
  }
  if (commandsRun > 0) {
    console.log(chalk.dim('  Commands: ') + chalk.white(commandsRun.toString()));
  }
}

// ============================================================================
// Agent Response Display (No Streaming)
// ============================================================================

/**
 * Display agent's text response (non-code parts)
 */
export function displayAgentResponse(text: string): void {
  if (!text.trim()) return;

  // Remove ALL code blocks (complete and incomplete)
  let withoutCode = text
    .replace(/```[\s\S]*?```/g, '')  // Complete blocks
    .replace(/```\w*:?[\w.\/\-]*\n[\s\S]*$/g, '')  // Incomplete blocks at end
    .replace(/FILE:\s*[\w.\/\-]+\.\w+/gi, '')  // FILE: headers
    .trim();

  if (!withoutCode || withoutCode.length < 5) return;

  // Clean up and display (max 5 lines)
  const lines = withoutCode.split('\n').filter(l => l.trim()).slice(0, 5);
  for (const line of lines) {
    if (line.trim() && !line.startsWith('```')) {
      console.log(chalk.white('  ' + line.slice(0, 100)));
    }
  }
}
