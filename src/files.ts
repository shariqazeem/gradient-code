import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { dirname, join, isAbsolute } from 'path';
import chalk from 'chalk';
import { confirm } from '@inquirer/prompts';

/**
 * Direct File Operations Module
 *
 * Writes files directly using Node.js fs APIs - NOT through shell commands.
 * This is how professional CLIs like Claude Code work.
 */

// ============================================================================
// Types
// ============================================================================

export interface FileOperation {
  type: 'create' | 'edit' | 'delete';
  path: string;
  content: string;
  description?: string;
}

export interface ParsedFiles {
  files: FileOperation[];
  commands: string[];  // Non-file commands to execute
  explanation: string; // Text explanation from model
}

// ============================================================================
// File Content Parser
// ============================================================================

/**
 * Parse model response to extract file operations
 *
 * Supports formats:
 * 1. ```html:filename.html or ```path/to/file.ts (COMPLETE or INCOMPLETE)
 * 2. FILE: filename.html followed by code block
 * 3. Create `filename.html`: followed by code block
 */
export function parseFileOperations(response: string): ParsedFiles {
  const files: FileOperation[] = [];
  const commands: string[] = [];
  let explanation = response;

  // Pattern 1: COMPLETE code blocks ```language:filepath ... ```
  const fileBlockPattern = /```(\w+)?(?::|\s+)?([\w.\/\-]+\.\w+)\n([\s\S]*?)```/g;
  let match;

  while ((match = fileBlockPattern.exec(response)) !== null) {
    const filepath = match[2];
    const content = match[3].trim();

    if (filepath && content && !filepath.startsWith('bash') && !filepath.startsWith('sh')) {
      files.push({
        type: existsSync(filepath) ? 'edit' : 'create',
        path: filepath,
        content,
      });
      explanation = explanation.replace(match[0], '');
    }
  }

  // Pattern 1b: INCOMPLETE code blocks (truncated - no closing ```)
  // This catches when the model's response is cut off
  const incompletePattern = /```(\w+)?(?::|\s+)?([\w.\/\-]+\.\w+)\n([\s\S]+)$/;
  const incompleteMatch = response.match(incompletePattern);

  if (incompleteMatch && !files.some(f => f.path === incompleteMatch[2])) {
    const filepath = incompleteMatch[2];
    let content = incompleteMatch[3].trim();

    // Try to salvage - if it's HTML, try to close tags
    if (filepath.endsWith('.html') && content.includes('<html')) {
      // Find where content got cut and try to make it valid
      if (!content.includes('</html>')) {
        content = content + '\n</body>\n</html>';
      }
    }

    if (filepath && content.length > 50 && !filepath.startsWith('bash')) {
      files.push({
        type: existsSync(filepath) ? 'edit' : 'create',
        path: filepath,
        content,
        // Don't show alarming message - we auto-completed the HTML
      });
      explanation = explanation.replace(incompleteMatch[0], '');
    }
  }

  // Pattern 2: FILE: filepath followed by code block
  const fileHeaderPattern = /(?:FILE|File|file):\s*([\w.\/\-]+\.\w+)\s*\n```\w*\n([\s\S]*?)```/g;

  while ((match = fileHeaderPattern.exec(response)) !== null) {
    const filepath = match[1];
    const content = match[2].trim();

    if (filepath && content) {
      // Check if already added
      if (!files.some(f => f.path === filepath)) {
        files.push({
          type: existsSync(filepath) ? 'edit' : 'create',
          path: filepath,
          content,
        });
        explanation = explanation.replace(match[0], '');
      }
    }
  }

  // Pattern 3: Create `filepath`: or Write `filepath`:
  const createPattern = /(?:Create|Write|create|write)\s+`([\w.\/\-]+\.\w+)`[:\s]*\n```\w*\n([\s\S]*?)```/g;

  while ((match = createPattern.exec(response)) !== null) {
    const filepath = match[1];
    const content = match[2].trim();

    if (filepath && content) {
      if (!files.some(f => f.path === filepath)) {
        files.push({
          type: existsSync(filepath) ? 'edit' : 'create',
          path: filepath,
          content,
        });
        explanation = explanation.replace(match[0], '');
      }
    }
  }

  // Pattern 4: Standalone code blocks with file extension hints
  // ```html ... ``` where content starts with <!DOCTYPE or <html
  const standaloneHtmlPattern = /```html\n([\s\S]*?)```/g;

  while ((match = standaloneHtmlPattern.exec(response)) !== null) {
    const content = match[1].trim();

    // Only if no files detected yet and content looks like a full HTML file
    if (files.length === 0 && content.includes('<!DOCTYPE') || content.includes('<html')) {
      // Try to find filename in surrounding text
      const filenameHint = response.match(/(?:create|make|build|write)\s+(?:a\s+)?(?:file\s+)?(?:called\s+)?[`"']?([\w\-]+\.html)[`"']?/i);
      const filename = filenameHint ? filenameHint[1] : 'index.html';

      if (!files.some(f => f.path === filename)) {
        files.push({
          type: 'create',
          path: filename,
          content,
        });
        explanation = explanation.replace(match[0], '');
      }
    }
  }

  // Extract bash commands (non-file operations)
  const bashPattern = /```(?:bash|sh|shell)\n([\s\S]*?)```/g;

  while ((match = bashPattern.exec(response)) !== null) {
    const code = match[1].trim();

    // Skip if it's file creation commands (echo, cat, printf to files)
    if (!code.includes(' > ') && !code.includes(' >> ') && !code.includes('cat >')) {
      commands.push(code);
    }
    explanation = explanation.replace(match[0], '');
  }

  // Clean up explanation
  explanation = explanation
    .replace(/```[\s\S]*?```/g, '') // Remove remaining code blocks
    .replace(/\n{3,}/g, '\n\n')     // Collapse multiple newlines
    .trim();

  return { files, commands, explanation };
}

// ============================================================================
// Diff Display
// ============================================================================

/**
 * Generate a compact diff display for file creation/edit
 */
export function displayFileDiff(operation: FileOperation): void {
  const { type, path, content, description } = operation;
  const lines = content.split('\n');

  console.log();

  const suffix = description ? chalk.yellow(` ${description}`) : '';

  if (type === 'create') {
    console.log(chalk.green('+ ') + chalk.green.bold(path) + chalk.dim(` (${lines.length} lines)`) + suffix);
  } else {
    console.log(chalk.yellow('~ ') + chalk.yellow.bold(path) + chalk.dim(` (${lines.length} lines)`) + suffix);
  }

  console.log(chalk.dim('─'.repeat(50)));

  // Show preview (first 15 lines, last 3 lines if file is long)
  const maxPreview = 15;

  if (lines.length <= maxPreview + 5) {
    // Show all lines
    for (const line of lines) {
      console.log(chalk.green('  + ') + chalk.dim(truncateLine(line, 70)));
    }
  } else {
    // Show first lines
    for (let i = 0; i < maxPreview; i++) {
      console.log(chalk.green('  + ') + chalk.dim(truncateLine(lines[i], 70)));
    }

    console.log(chalk.dim(`    ... ${lines.length - maxPreview - 3} more lines ...`));

    // Show last 3 lines
    for (let i = lines.length - 3; i < lines.length; i++) {
      console.log(chalk.green('  + ') + chalk.dim(truncateLine(lines[i], 70)));
    }
  }

  console.log(chalk.dim('─'.repeat(50)));
}

function truncateLine(line: string, maxLen: number): string {
  if (line.length <= maxLen) return line;
  return line.slice(0, maxLen - 3) + '...';
}

// ============================================================================
// Direct File Writing
// ============================================================================

/**
 * Write a file directly using Node.js fs
 */
export async function writeFileDirect(operation: FileOperation): Promise<{ success: boolean; error?: string }> {
  try {
    const { path: filepath, content } = operation;

    // Resolve path
    const fullPath = isAbsolute(filepath) ? filepath : join(process.cwd(), filepath);

    // Create directory if needed
    const dir = dirname(fullPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    // Write file
    writeFileSync(fullPath, content, 'utf-8');

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Process multiple file operations with single confirmation
 */
export async function processFileOperations(
  files: FileOperation[],
  autoApprove: boolean = false
): Promise<{ created: string[]; failed: string[] }> {
  const created: string[] = [];
  const failed: string[] = [];

  if (files.length === 0) {
    return { created, failed };
  }

  // Display all files
  console.log();
  console.log(chalk.cyan.bold(`📁 ${files.length} file${files.length > 1 ? 's' : ''} to create:`));

  for (const file of files) {
    displayFileDiff(file);
  }

  // Single confirmation for all files
  if (!autoApprove) {
    const approved = await confirm({
      message: files.length > 1
        ? `Create these ${files.length} files?`
        : `Create ${files[0].path}?`,
      default: true,
    });

    if (!approved) {
      console.log(chalk.yellow('  Skipped'));
      return { created, failed };
    }
  }

  // Write all files
  for (const file of files) {
    const result = await writeFileDirect(file);

    if (result.success) {
      created.push(file.path);
      console.log(chalk.green('✓ ') + chalk.dim(`Created ${file.path}`));
    } else {
      failed.push(file.path);
      console.log(chalk.red('✗ ') + chalk.dim(`Failed ${file.path}: ${result.error}`));
    }
  }

  return { created, failed };
}
