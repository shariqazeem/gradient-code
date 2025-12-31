import chalk from 'chalk';

/**
 * Visual Diff Module - The Trust Layer
 *
 * Generates beautiful, colored diffs that help users understand
 * exactly what changes the agent is proposing.
 */

export interface DiffLine {
  type: 'add' | 'remove' | 'context' | 'header';
  content: string;
  oldLineNum?: number;
  newLineNum?: number;
}

export interface DiffResult {
  lines: DiffLine[];
  additions: number;
  deletions: number;
  hasChanges: boolean;
}

/**
 * Compute the diff between two strings using a simple LCS-based algorithm
 */
export function computeDiff(oldContent: string, newContent: string): DiffResult {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');

  const diffLines: DiffLine[] = [];
  let additions = 0;
  let deletions = 0;

  // Use Myers diff algorithm (simplified)
  const result = myersDiff(oldLines, newLines);

  let oldLineNum = 1;
  let newLineNum = 1;

  for (const edit of result) {
    if (edit.type === 'equal') {
      // Context line
      diffLines.push({
        type: 'context',
        content: edit.value,
        oldLineNum: oldLineNum++,
        newLineNum: newLineNum++,
      });
    } else if (edit.type === 'delete') {
      diffLines.push({
        type: 'remove',
        content: edit.value,
        oldLineNum: oldLineNum++,
      });
      deletions++;
    } else if (edit.type === 'insert') {
      diffLines.push({
        type: 'add',
        content: edit.value,
        newLineNum: newLineNum++,
      });
      additions++;
    }
  }

  return {
    lines: diffLines,
    additions,
    deletions,
    hasChanges: additions > 0 || deletions > 0,
  };
}

interface Edit {
  type: 'equal' | 'insert' | 'delete';
  value: string;
}

/**
 * Simplified Myers diff algorithm
 */
function myersDiff(oldLines: string[], newLines: string[]): Edit[] {
  const edits: Edit[] = [];

  // Build a map of old lines for quick lookup
  const oldSet = new Map<string, number[]>();
  oldLines.forEach((line, idx) => {
    const existing = oldSet.get(line) || [];
    existing.push(idx);
    oldSet.set(line, existing);
  });

  // Simple LCS-based diff
  const lcs = longestCommonSubsequence(oldLines, newLines);

  let oldIdx = 0;
  let newIdx = 0;
  let lcsIdx = 0;

  while (oldIdx < oldLines.length || newIdx < newLines.length) {
    if (lcsIdx < lcs.length && oldIdx < oldLines.length && newIdx < newLines.length) {
      // Check if current lines match the LCS
      if (oldLines[oldIdx] === lcs[lcsIdx] && newLines[newIdx] === lcs[lcsIdx]) {
        edits.push({ type: 'equal', value: oldLines[oldIdx] });
        oldIdx++;
        newIdx++;
        lcsIdx++;
      } else if (oldLines[oldIdx] !== lcs[lcsIdx]) {
        edits.push({ type: 'delete', value: oldLines[oldIdx] });
        oldIdx++;
      } else {
        edits.push({ type: 'insert', value: newLines[newIdx] });
        newIdx++;
      }
    } else if (oldIdx < oldLines.length) {
      edits.push({ type: 'delete', value: oldLines[oldIdx] });
      oldIdx++;
    } else if (newIdx < newLines.length) {
      edits.push({ type: 'insert', value: newLines[newIdx] });
      newIdx++;
    }
  }

  return edits;
}

/**
 * Compute Longest Common Subsequence
 */
function longestCommonSubsequence(a: string[], b: string[]): string[] {
  const m = a.length;
  const n = b.length;

  // DP table
  const dp: number[][] = Array(m + 1).fill(null).map(() => Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to find the LCS
  const lcs: string[] = [];
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      lcs.unshift(a[i - 1]);
      i--;
      j--;
    } else if (dp[i - 1][j] > dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  return lcs;
}

/**
 * Format diff for terminal display with beautiful colors
 */
export function formatDiff(
  diff: DiffResult,
  options: {
    fileName?: string;
    contextLines?: number;
    showLineNumbers?: boolean;
  } = {}
): string {
  const { fileName, contextLines = 3, showLineNumbers = true } = options;
  const output: string[] = [];

  // Header
  if (fileName) {
    output.push(chalk.bold.white('─'.repeat(60)));
    output.push(chalk.bold.cyan(`📄 ${fileName}`));
    output.push(
      chalk.green(`+${diff.additions} additions`) +
      chalk.dim(' | ') +
      chalk.red(`-${diff.deletions} deletions`)
    );
    output.push(chalk.bold.white('─'.repeat(60)));
  }

  // Collapse consecutive context lines if too many
  let consecutiveContext = 0;
  const collapsedLines: (DiffLine | { type: 'collapsed'; count: number })[] = [];

  for (let i = 0; i < diff.lines.length; i++) {
    const line = diff.lines[i];

    if (line.type === 'context') {
      consecutiveContext++;

      // Check if we're far from any changes
      const nearChange = diff.lines.slice(Math.max(0, i - contextLines), Math.min(diff.lines.length, i + contextLines + 1))
        .some(l => l.type === 'add' || l.type === 'remove');

      if (!nearChange && consecutiveContext > contextLines * 2) {
        // Collapse this context
        const lastItem = collapsedLines[collapsedLines.length - 1];
        if (lastItem && 'count' in lastItem) {
          lastItem.count++;
        } else {
          collapsedLines.push({ type: 'collapsed', count: 1 });
        }
        continue;
      }
    } else {
      consecutiveContext = 0;
    }

    collapsedLines.push(line);
  }

  // Render lines
  for (const item of collapsedLines) {
    if ('count' in item) {
      output.push(chalk.dim.cyan(`  ⋮ ${item.count} unchanged lines hidden`));
      continue;
    }

    const line = item;
    const lineNum = showLineNumbers
      ? chalk.dim(
          `${(line.oldLineNum || '').toString().padStart(4)} ${(line.newLineNum || '').toString().padStart(4)} │ `
        )
      : '';

    switch (line.type) {
      case 'add':
        output.push(lineNum + chalk.bgGreen.black(' + ') + chalk.green(` ${line.content}`));
        break;
      case 'remove':
        output.push(lineNum + chalk.bgRed.white(' - ') + chalk.red(` ${line.content}`));
        break;
      case 'context':
        output.push(lineNum + chalk.dim('   ') + chalk.dim(` ${line.content}`));
        break;
    }
  }

  output.push(chalk.bold.white('─'.repeat(60)));

  return output.join('\n');
}

/**
 * Generate a diff for search and replace operations
 */
export function formatSearchReplaceDiff(
  filePath: string,
  oldContent: string,
  search: string,
  replace: string
): string {
  const searchIndex = oldContent.indexOf(search);
  if (searchIndex === -1) {
    return chalk.red(`❌ Search string not found in ${filePath}`);
  }

  // Get surrounding context
  const lines = oldContent.split('\n');
  let charCount = 0;
  let startLine = 0;

  for (let i = 0; i < lines.length; i++) {
    if (charCount + lines[i].length >= searchIndex) {
      startLine = i;
      break;
    }
    charCount += lines[i].length + 1; // +1 for newline
  }

  // Create before/after versions of the affected region
  const newContent = oldContent.replace(search, replace);
  const diff = computeDiff(oldContent, newContent);

  return formatDiff(diff, { fileName: filePath, showLineNumbers: true });
}

/**
 * Generate a diff for new file creation
 */
export function formatNewFileDiff(filePath: string, content: string): string {
  const lines = content.split('\n');
  const output: string[] = [];

  output.push(chalk.bold.white('─'.repeat(60)));
  output.push(chalk.bold.green(`📄 NEW FILE: ${filePath}`));
  output.push(chalk.green(`+${lines.length} lines`));
  output.push(chalk.bold.white('─'.repeat(60)));

  // Show preview of the file (first 30 lines)
  const previewLines = lines.slice(0, 30);
  previewLines.forEach((line, idx) => {
    const lineNum = chalk.dim(`${(idx + 1).toString().padStart(4)}    │ `);
    output.push(lineNum + chalk.green(`+ ${line}`));
  });

  if (lines.length > 30) {
    output.push(chalk.dim.cyan(`  ⋮ ... and ${lines.length - 30} more lines`));
  }

  output.push(chalk.bold.white('─'.repeat(60)));

  return output.join('\n');
}

/**
 * Generate a diff for file overwrite
 */
export function formatOverwriteDiff(
  filePath: string,
  oldContent: string,
  newContent: string
): string {
  const diff = computeDiff(oldContent, newContent);

  if (!diff.hasChanges) {
    return chalk.yellow(`⚠️  No changes detected in ${filePath}`);
  }

  return formatDiff(diff, { fileName: filePath, showLineNumbers: true });
}
