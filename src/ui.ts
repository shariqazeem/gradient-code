import chalk from 'chalk';
import ora, { Ora } from 'ora';

/**
 * UI Module - Beautiful terminal components
 *
 * Handles:
 * - Chain of Thought display (hidden reasoning)
 * - Task Planner UI
 * - Progress indicators
 * - Rich formatting
 */

// ============================================================================
// Chain of Thought Parser
// ============================================================================

export interface ParsedResponse {
  thinking: string | null;
  content: string;
  tasks: TaskItem[] | null;
}

export interface TaskItem {
  id: number;
  description: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
}

/**
 * Parse the model's response to extract thinking blocks and task lists
 */
export function parseModelResponse(response: string): ParsedResponse {
  let thinking: string | null = null;
  let content = response;
  let tasks: TaskItem[] | null = null;

  // Extract <thinking> block (complete)
  const thinkingMatch = response.match(/<thinking>([\s\S]*?)<\/thinking>/);
  if (thinkingMatch) {
    thinking = thinkingMatch[1].trim();
    content = response.replace(/<thinking>[\s\S]*?<\/thinking>/, '').trim();
  }

  // Also handle <think> tags (some models use this)
  const thinkMatch = content.match(/<think>([\s\S]*?)<\/think>/);
  if (thinkMatch) {
    thinking = (thinking ? thinking + '\n' : '') + thinkMatch[1].trim();
    content = content.replace(/<think>[\s\S]*?<\/think>/, '').trim();
  }

  // Handle other common thinking tag variants
  const otherThinkPatterns = [
    /<\|think\|>([\s\S]*?)<\|\/think\|>/,  // |think| style
    /<chain_of_thought>([\s\S]*?)<\/chain_of_thought>/,  // chain_of_thought
    /<reasoning>([\s\S]*?)<\/reasoning>/,  // reasoning
    /<thought>([\s\S]*?)<\/thought>/,  // thought
  ];

  for (const pattern of otherThinkPatterns) {
    const match = content.match(pattern);
    if (match) {
      thinking = (thinking ? thinking + '\n' : '') + match[1].trim();
      content = content.replace(pattern, '').trim();
    }
  }

  // Handle incomplete/unclosed thinking tags (strip them but save content)
  const incompleteThinking = content.match(/<thinking>([\s\S]*)$/);
  if (incompleteThinking) {
    thinking = (thinking ? thinking + '\n' : '') + incompleteThinking[1].trim();
    content = content.replace(/<thinking>[\s\S]*$/, '').trim();
  }

  const incompleteThink = content.match(/<think>([\s\S]*)$/);
  if (incompleteThink) {
    thinking = (thinking ? thinking + '\n' : '') + incompleteThink[1].trim();
    content = content.replace(/<think>[\s\S]*$/, '').trim();
  }

  content = content.replace(/<\/thinking>/g, '').trim();
  content = content.replace(/<\/think>/g, '').trim();

  // CRITICAL: If content is empty/very short but thinking has substantial content,
  // use the thinking content as the response (some models put everything in think tags)
  // This handles kimi-k2-thinking and similar models
  if ((!content || content.trim().length < 30) && thinking && thinking.trim().length > 50) {
    content = thinking;
    thinking = null; // Don't show thinking summary since we're using it as content
  }

  // Extract task list if present
  // Format: [ ] Task description or [x] Completed task
  try {
    const taskPattern = /\[([ x✓✗])\]\s*(\d+\.)?\s*(.+)/gi;
    const taskMatches = [...content.matchAll(taskPattern)];

    if (taskMatches.length >= 2) {
      tasks = taskMatches
        .filter(match => match[3]) // Ensure match[3] exists
        .map((match, idx) => ({
          id: idx + 1,
          description: (match[3] || '').trim(),
          status: match[1] === ' ' ? 'pending' : match[1]?.toLowerCase() === 'x' || match[1] === '✓' ? 'completed' : 'failed',
        }));
    }
  } catch {
    // Ignore task parsing errors
  }

  return { thinking, content, tasks };
}

// ============================================================================
// Thinking Display Component
// ============================================================================

let thinkingSpinner: Ora | null = null;
let thinkingStartTime: number = 0;

/**
 * Show a spinner while the agent is "thinking"
 */
export function showThinkingIndicator(): void {
  thinkingStartTime = Date.now();
  thinkingSpinner = ora({
    text: chalk.dim('🧠 Reasoning...'),
    spinner: {
      interval: 120,
      frames: ['🧠 ·', '🧠 ··', '🧠 ···', '🧠 ····', '🧠 ···', '🧠 ··'],
    },
  }).start();
}

/**
 * Update the thinking indicator with a summary
 */
export function updateThinkingIndicator(summary: string): void {
  if (thinkingSpinner) {
    const elapsed = ((Date.now() - thinkingStartTime) / 1000).toFixed(1);
    thinkingSpinner.text = chalk.dim(`🧠 ${summary} (${elapsed}s)`);
  }
}

/**
 * Stop the thinking indicator
 */
export function stopThinkingIndicator(showSummary?: string): void {
  if (thinkingSpinner) {
    const elapsed = ((Date.now() - thinkingStartTime) / 1000).toFixed(1);
    if (showSummary) {
      thinkingSpinner.succeed(chalk.dim(`🧠 ${showSummary} (${elapsed}s)`));
    } else {
      thinkingSpinner.stop();
    }
    thinkingSpinner = null;
  }
}

/**
 * Display thinking content in a collapsible format (for debug mode)
 */
export function displayThinkingBlock(thinking: string, collapsed: boolean = true): void {
  if (collapsed) {
    // Show a brief summary
    const lines = thinking.split('\n').filter(l => l.trim());
    const summary = lines[0]?.slice(0, 60) || 'Planning...';
    console.log(chalk.dim.cyan(`  💭 ${summary}${lines.length > 1 ? '...' : ''}`));
  } else {
    // Show full thinking
    console.log(chalk.dim.cyan('┌─ Agent Reasoning ─────────────────────────────────'));
    thinking.split('\n').forEach(line => {
      console.log(chalk.dim.cyan('│ ') + chalk.dim(line));
    });
    console.log(chalk.dim.cyan('└────────────────────────────────────────────────────'));
  }
}

// ============================================================================
// Task Planner UI
// ============================================================================

let currentTasks: TaskItem[] = [];

/**
 * Display a task list with visual status indicators
 */
export function displayTaskList(tasks: TaskItem[]): void {
  currentTasks = tasks;

  console.log(chalk.bold.cyan('\n📋 Task Plan:'));
  console.log(chalk.dim('─'.repeat(50)));

  tasks.forEach(task => {
    const icon = getTaskIcon(task.status);
    const style = getTaskStyle(task.status);
    console.log(`  ${icon} ${style(`${task.id}. ${task.description}`)}`);
  });

  console.log(chalk.dim('─'.repeat(50)));
  console.log();
}

/**
 * Update a specific task's status
 */
export function updateTaskStatus(taskId: number, status: TaskItem['status']): void {
  const task = currentTasks.find(t => t.id === taskId);
  if (task) {
    task.status = status;
  }
}

/**
 * Redraw the task list (for live updates)
 */
export function redrawTaskList(): void {
  if (currentTasks.length === 0) return;

  // Move cursor up and redraw
  const linesToClear = currentTasks.length + 4; // tasks + header/footer
  process.stdout.write(`\x1b[${linesToClear}A`); // Move up
  process.stdout.write('\x1b[0J'); // Clear from cursor down

  displayTaskList(currentTasks);
}

function getTaskIcon(status: TaskItem['status']): string {
  switch (status) {
    case 'pending':
      return chalk.dim('○');
    case 'in_progress':
      return chalk.yellow('◐');
    case 'completed':
      return chalk.green('✓');
    case 'failed':
      return chalk.red('✗');
  }
}

function getTaskStyle(status: TaskItem['status']): (s: string) => string {
  switch (status) {
    case 'pending':
      return chalk.dim;
    case 'in_progress':
      return chalk.yellow;
    case 'completed':
      return chalk.green;
    case 'failed':
      return chalk.red.strikethrough;
  }
}

// ============================================================================
// Action Confirmation UI
// ============================================================================

/**
 * Display a rich action preview box
 */
export function displayActionPreview(
  actionType: string,
  title: string,
  content: string,
  metadata?: Record<string, string>
): void {
  const icons: Record<string, string> = {
    execute: '⚡',
    write: '📝',
    edit: '✏️',
    read: '📖',
    delete: '🗑️',
  };

  const icon = icons[actionType] || '🔧';

  console.log();
  console.log(chalk.bold.blue(`┌─ ${icon} ${title} ─${'─'.repeat(Math.max(0, 50 - title.length))}`));

  if (metadata) {
    Object.entries(metadata).forEach(([key, value]) => {
      console.log(chalk.blue('│ ') + chalk.dim(`${key}: `) + chalk.white(value));
    });
    console.log(chalk.blue('│'));
  }

  content.split('\n').forEach(line => {
    console.log(chalk.blue('│ ') + line);
  });

  console.log(chalk.bold.blue('└' + '─'.repeat(55)));
  console.log();
}

// ============================================================================
// Progress and Status Display
// ============================================================================

/**
 * Display a summary badge
 */
export function displayBadge(
  label: string,
  value: string,
  color: 'green' | 'yellow' | 'red' | 'blue' | 'cyan' = 'cyan'
): void {
  const colorFn = chalk[color];
  console.log(colorFn(`[${label}]`) + ' ' + chalk.white(value));
}

/**
 * Display a horizontal divider
 */
export function displayDivider(char: string = '─', width: number = 60): void {
  console.log(chalk.dim(char.repeat(width)));
}

/**
 * Display a section header
 */
export function displaySectionHeader(title: string): void {
  console.log();
  console.log(chalk.bold.white(`── ${title} ──`));
  console.log();
}

// ============================================================================
// Error Display
// ============================================================================

/**
 * Display an error with context for self-healing
 */
export function displayErrorForRetry(
  error: string,
  attempt: number,
  maxAttempts: number
): void {
  console.log();
  console.log(chalk.yellow(`┌─ ⚠️  Error Detected (Attempt ${attempt}/${maxAttempts}) ─────────────`));
  error.split('\n').slice(0, 10).forEach(line => {
    console.log(chalk.yellow('│ ') + chalk.red(line));
  });
  console.log(chalk.yellow('│'));
  console.log(chalk.yellow('│ ') + chalk.dim('Agent is analyzing and attempting to fix...'));
  console.log(chalk.yellow('└' + '─'.repeat(50)));
  console.log();
}

/**
 * Display final error after all retries exhausted
 */
export function displayFinalError(error: string): void {
  console.log();
  console.log(chalk.red(`┌─ ❌ Action Failed ─────────────────────────────────`));
  error.split('\n').slice(0, 15).forEach(line => {
    console.log(chalk.red('│ ') + line);
  });
  console.log(chalk.red('│'));
  console.log(chalk.red('│ ') + chalk.white('The agent could not resolve this issue automatically.'));
  console.log(chalk.red('│ ') + chalk.white('Please review the error and provide guidance.'));
  console.log(chalk.red('└' + '─'.repeat(50)));
  console.log();
}
