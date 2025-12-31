import { exec, spawn } from 'child_process';
import { readFile as fsReadFile, writeFile as fsWriteFile, readdir, stat } from 'fs/promises';
import { promisify } from 'util';
import path from 'path';

const execAsync = promisify(exec);

const MAX_OUTPUT_LINES = 200;

// ============================================================================
// Tool Implementations
// ============================================================================

export interface CommandResult {
  stdout: string;
  stderr: string;
  truncated: boolean;
}

function truncateOutput(output: string, maxLines: number): { text: string; truncated: boolean } {
  const lines = output.split('\n');
  if (lines.length <= maxLines) {
    return { text: output, truncated: false };
  }
  const truncated = lines.slice(0, maxLines).join('\n');
  return {
    text: `${truncated}\n\n... [truncated ${lines.length - maxLines} more lines]`,
    truncated: true,
  };
}

// Server/long-running command patterns
const SERVER_PATTERNS = [
  /http\.server/i,
  /live-server/i,
  /nodemon/i,
  /npm\s+(start|run\s+dev)/i,
  /yarn\s+(start|dev)/i,
  /python.*-m\s+http/i,
  /flask\s+run/i,
  /uvicorn/i,
  /next\s+dev/i,
  /vite/i,
  /webpack.*serve/i,
];

function isServerCommand(command: string): boolean {
  return SERVER_PATTERNS.some(pattern => pattern.test(command));
}

export async function executeCommand(command: string): Promise<CommandResult> {
  // Detect server commands and handle specially
  if (isServerCommand(command)) {
    // Run in background using spawn with detached
    try {
      const child = spawn('sh', ['-c', command], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref(); // Allow parent to exit independently

      return {
        stdout: `[Server started in background: ${command}]\nServer is running at the specified port.\nTo stop: pkill -f "${command.split(' ').slice(0, 2).join(' ')}"`,
        stderr: '',
        truncated: false,
      };
    } catch (error) {
      return {
        stdout: '',
        stderr: `Failed to start server: ${(error as Error).message}`,
        truncated: false,
      };
    }
  }

  try {
    const { stdout, stderr } = await execAsync(command, {
      maxBuffer: 5 * 1024 * 1024, // 5MB buffer (reduced)
      timeout: 30000, // 30s timeout (reduced from 60s)
    });

    const truncatedStdout = truncateOutput(stdout, MAX_OUTPUT_LINES);
    const truncatedStderr = truncateOutput(stderr, MAX_OUTPUT_LINES);

    return {
      stdout: truncatedStdout.text,
      stderr: truncatedStderr.text,
      truncated: truncatedStdout.truncated || truncatedStderr.truncated,
    };
  } catch (error) {
    const execError = error as { stdout?: string; stderr?: string; message: string; killed?: boolean };

    // Handle timeout specifically
    if (execError.killed) {
      return {
        stdout: execError.stdout || '',
        stderr: '[Command timed out after 30s. If this is a server, it will run in background.]',
        truncated: false,
      };
    }

    return {
      stdout: execError.stdout || '',
      stderr: execError.stderr || execError.message,
      truncated: false,
    };
  }
}

export interface FileContent {
  path: string;
  content: string;
  totalLines: number;
  lineStart: number;
  lineEnd: number;
  truncated: boolean;
}

const DEFAULT_MAX_LINES = 500;

export async function readFile(
  filePath: string,
  lineStart?: number,
  lineEnd?: number
): Promise<FileContent> {
  const absolutePath = path.resolve(filePath);
  const content = await fsReadFile(absolutePath, 'utf-8');
  const allLines = content.split('\n');
  const totalLines = allLines.length;

  // Determine line range
  const start = lineStart ?? 1;
  const end = lineEnd ?? Math.min(start + DEFAULT_MAX_LINES - 1, totalLines);

  // Validate and clamp range
  const clampedStart = Math.max(1, Math.min(start, totalLines));
  const clampedEnd = Math.max(clampedStart, Math.min(end, totalLines));

  // Extract requested lines (convert to 0-indexed)
  const selectedLines = allLines.slice(clampedStart - 1, clampedEnd);
  const truncated = clampedEnd < totalLines && lineEnd === undefined;

  // Add line numbers for easier reference
  const numberedContent = selectedLines
    .map((line, index) => {
      const lineNum = clampedStart + index;
      return `${String(lineNum).padStart(4, ' ')} | ${line}`;
    })
    .join('\n');

  // Add truncation notice if applicable
  const finalContent = truncated
    ? `${numberedContent}\n\n... [truncated: showing lines ${clampedStart}-${clampedEnd} of ${totalLines}. Use line_start/line_end to read more.]`
    : numberedContent;

  return {
    path: absolutePath,
    content: finalContent,
    totalLines,
    lineStart: clampedStart,
    lineEnd: clampedEnd,
    truncated,
  };
}

export interface WriteResult {
  path: string;
  bytesWritten: number;
  success: boolean;
}

export async function writeFile(filePath: string, content: string): Promise<WriteResult> {
  const absolutePath = path.resolve(filePath);
  await fsWriteFile(absolutePath, content, 'utf-8');

  return {
    path: absolutePath,
    bytesWritten: Buffer.byteLength(content, 'utf-8'),
    success: true,
  };
}

export interface SearchAndReplaceResult {
  path: string;
  success: boolean;
  replacements: number;
  error?: string;
  lineNumber?: number;
  preview?: string;
}

export async function searchAndReplace(
  filePath: string,
  search: string,
  replace: string
): Promise<SearchAndReplaceResult> {
  const absolutePath = path.resolve(filePath);

  // Read the file
  let content: string;
  try {
    content = await fsReadFile(absolutePath, 'utf-8');
  } catch (error) {
    return {
      path: absolutePath,
      success: false,
      replacements: 0,
      error: `Failed to read file: ${(error as Error).message}`,
    };
  }

  // Count occurrences
  let count = 0;
  let index = 0;
  let matchIndex = -1;

  while ((index = content.indexOf(search, index)) !== -1) {
    count++;
    if (count === 1) {
      matchIndex = index;
    }
    index += search.length;
  }

  // Handle edge cases
  if (count === 0) {
    return {
      path: absolutePath,
      success: false,
      replacements: 0,
      error: 'Search string not found in file.',
    };
  }

  if (count > 1) {
    return {
      path: absolutePath,
      success: false,
      replacements: 0,
      error: `Ambiguous match. Found ${count} occurrences. Make search string more specific.`,
    };
  }

  // Exactly one match - perform replacement
  const newContent = content.replace(search, replace);

  // Calculate line number of the match
  const linesBeforeMatch = content.slice(0, matchIndex).split('\n');
  const lineNumber = linesBeforeMatch.length;

  // Write the updated content
  await fsWriteFile(absolutePath, newContent, 'utf-8');

  // Generate preview (show a few lines around the change)
  const newLines = newContent.split('\n');
  const previewStart = Math.max(0, lineNumber - 2);
  const previewEnd = Math.min(newLines.length, lineNumber + 3);
  const preview = newLines
    .slice(previewStart, previewEnd)
    .map((line, i) => {
      const num = previewStart + i + 1;
      const marker = num === lineNumber ? '>' : ' ';
      return `${marker}${String(num).padStart(4, ' ')} | ${line}`;
    })
    .join('\n');

  return {
    path: absolutePath,
    success: true,
    replacements: 1,
    lineNumber,
    preview,
  };
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  'dist',
  'build',
  '.cache',
  'coverage',
  '.turbo',
  '__pycache__',
  '.venv',
  'venv',
]);

export interface FileEntry {
  path: string;
  type: 'file' | 'directory';
  size?: number;
}

export async function listFiles(dirPath: string, maxDepth = 5): Promise<FileEntry[]> {
  const absolutePath = path.resolve(dirPath);
  const entries: FileEntry[] = [];

  async function walk(currentPath: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;

    const items = await readdir(currentPath, { withFileTypes: true });

    for (const item of items) {
      if (IGNORED_DIRS.has(item.name)) continue;
      if (item.name.startsWith('.') && item.name !== '.env.example') continue;

      const fullPath = path.join(currentPath, item.name);
      const relativePath = path.relative(absolutePath, fullPath);

      if (item.isDirectory()) {
        entries.push({ path: relativePath, type: 'directory' });
        await walk(fullPath, depth + 1);
      } else if (item.isFile()) {
        const stats = await stat(fullPath);
        entries.push({
          path: relativePath,
          type: 'file',
          size: stats.size,
        });
      }
    }
  }

  await walk(absolutePath, 0);
  return entries;
}

export interface SearchResult {
  matches: string[];
  totalFound: number;
}

export async function fileSearch(
  query: string,
  searchPath = '.'
): Promise<SearchResult> {
  const files = await listFiles(searchPath, 10);
  const lowerQuery = query.toLowerCase();

  const matches = files
    .filter((entry) => {
      const basename = path.basename(entry.path).toLowerCase();
      const fullPath = entry.path.toLowerCase();
      return basename.includes(lowerQuery) || fullPath.includes(lowerQuery);
    })
    .map((entry) => entry.path);

  return {
    matches: matches.slice(0, 50), // Limit results
    totalFound: matches.length,
  };
}

// ============================================================================
// OpenAI Tool Definitions
// ============================================================================

export const TOOLS = [
  {
    type: 'function' as const,
    function: {
      name: 'execute_command',
      description:
        'Execute a shell command in the terminal. Returns stdout and stderr. Use for running builds, tests, git commands, etc.',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The shell command to execute',
          },
        },
        required: ['command'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'read_file',
      description:
        'Read the contents of a file. Returns content with line numbers. By default reads first 500 lines. Use line_start/line_end to read specific ranges for large files.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'The path to the file to read (relative or absolute)',
          },
          line_start: {
            type: 'integer',
            description: 'Starting line number (1-indexed). Defaults to 1.',
          },
          line_end: {
            type: 'integer',
            description: 'Ending line number (inclusive). Defaults to line_start + 499.',
          },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'write_file',
      description:
        'Write content to a file. Creates the file if it does not exist, overwrites if it does.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'The path to the file to write (relative or absolute)',
          },
          content: {
            type: 'string',
            description: 'The content to write to the file',
          },
        },
        required: ['path', 'content'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_files',
      description:
        'List all files and directories in a path recursively. Ignores node_modules, .git, and other common non-essential directories.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'The directory path to list (relative or absolute)',
          },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'file_search',
      description:
        'Search for files by name. Returns file paths that match the query string.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query to match against file names',
          },
          path: {
            type: 'string',
            description: 'The directory to search in (defaults to current directory)',
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'search_and_replace',
      description:
        'Search for an EXACT string in a file and replace it. More token-efficient than write_file for small edits. The search string must match exactly once; if it matches 0 or multiple times, an error is returned.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'The path to the file to edit (relative or absolute)',
          },
          search: {
            type: 'string',
            description: 'The exact string to search for (must be unique in the file)',
          },
          replace: {
            type: 'string',
            description: 'The string to replace it with',
          },
        },
        required: ['path', 'search', 'replace'],
        additionalProperties: false,
      },
    },
  },
] as const;

// ============================================================================
// Tool Executor (maps function names to implementations)
// ============================================================================

export type ToolName = (typeof TOOLS)[number]['function']['name'];

export async function executeTool(
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  switch (name) {
    case 'execute_command':
      return executeCommand(args.command as string);

    case 'read_file':
      return readFile(
        args.path as string,
        args.line_start as number | undefined,
        args.line_end as number | undefined
      );

    case 'write_file':
      return writeFile(args.path as string, args.content as string);

    case 'list_files':
      return listFiles(args.path as string);

    case 'file_search':
      return fileSearch(args.query as string, (args.path as string) || '.');

    case 'search_and_replace':
      return searchAndReplace(
        args.path as string,
        args.search as string,
        args.replace as string
      );

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
