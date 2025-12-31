import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { join, basename } from 'path';
import chalk from 'chalk';

/**
 * Project Scanner Module - The Context Layer
 *
 * Scans the project on startup to understand:
 * - Project type (Node.js, Python, Rust, etc.)
 * - Key configuration files
 * - Directory structure
 * - Available scripts/commands
 */

export interface ProjectContext {
  type: ProjectType;
  name: string;
  description?: string;
  mainFiles: string[];
  scripts: Record<string, string>;
  dependencies: string[];
  structure: string;
  readme?: string;
}

export type ProjectType =
  | 'nodejs'
  | 'typescript'
  | 'python'
  | 'rust'
  | 'go'
  | 'java'
  | 'ruby'
  | 'php'
  | 'unknown';

interface ProjectIndicator {
  file: string;
  type: ProjectType;
  priority: number;
}

const PROJECT_INDICATORS: ProjectIndicator[] = [
  { file: 'package.json', type: 'nodejs', priority: 10 },
  { file: 'tsconfig.json', type: 'typescript', priority: 15 },
  { file: 'pyproject.toml', type: 'python', priority: 10 },
  { file: 'requirements.txt', type: 'python', priority: 8 },
  { file: 'Pipfile', type: 'python', priority: 9 },
  { file: 'Cargo.toml', type: 'rust', priority: 10 },
  { file: 'go.mod', type: 'go', priority: 10 },
  { file: 'pom.xml', type: 'java', priority: 10 },
  { file: 'build.gradle', type: 'java', priority: 9 },
  { file: 'Gemfile', type: 'ruby', priority: 10 },
  { file: 'composer.json', type: 'php', priority: 10 },
];

/**
 * Scan the current directory for project context
 */
export async function scanProject(cwd: string): Promise<ProjectContext> {
  const context: ProjectContext = {
    type: 'unknown',
    name: basename(cwd),
    mainFiles: [],
    scripts: {},
    dependencies: [],
    structure: '',
  };

  // Detect project type
  let maxPriority = 0;
  for (const indicator of PROJECT_INDICATORS) {
    if (existsSync(join(cwd, indicator.file)) && indicator.priority > maxPriority) {
      context.type = indicator.type;
      maxPriority = indicator.priority;
    }
  }

  // Parse package.json for Node.js/TypeScript projects
  const packageJsonPath = join(cwd, 'package.json');
  if (existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
      context.name = pkg.name || context.name;
      context.description = pkg.description;
      context.scripts = pkg.scripts || {};
      context.dependencies = [
        ...Object.keys(pkg.dependencies || {}),
        ...Object.keys(pkg.devDependencies || {}),
      ].slice(0, 20); // Limit to 20 deps
      context.mainFiles.push('package.json');

      // Check if it's TypeScript
      if (pkg.devDependencies?.typescript || existsSync(join(cwd, 'tsconfig.json'))) {
        context.type = 'typescript';
      }
    } catch {
      // Ignore parse errors
    }
  }

  // Parse pyproject.toml for Python projects
  const pyprojectPath = join(cwd, 'pyproject.toml');
  if (existsSync(pyprojectPath)) {
    try {
      const content = readFileSync(pyprojectPath, 'utf-8');
      const nameMatch = content.match(/name\s*=\s*"([^"]+)"/);
      if (nameMatch) context.name = nameMatch[1];
      context.mainFiles.push('pyproject.toml');
    } catch {
      // Ignore
    }
  }

  // Read README if available
  const readmeNames = ['README.md', 'README', 'readme.md', 'Readme.md'];
  for (const name of readmeNames) {
    const readmePath = join(cwd, name);
    if (existsSync(readmePath)) {
      try {
        const content = readFileSync(readmePath, 'utf-8');
        // Get first 500 chars
        context.readme = content.slice(0, 500);
        if (content.length > 500) context.readme += '...';
        context.mainFiles.push(name);
        break;
      } catch {
        // Ignore
      }
    }
  }

  // Generate directory structure
  context.structure = generateStructure(cwd, 2);

  // Find main entry files
  const entryFiles = ['index.ts', 'index.js', 'main.ts', 'main.js', 'app.ts', 'app.js', 'src/index.ts', 'src/main.ts'];
  for (const entry of entryFiles) {
    if (existsSync(join(cwd, entry))) {
      context.mainFiles.push(entry);
    }
  }

  return context;
}

/**
 * Generate a tree-like directory structure
 */
function generateStructure(dir: string, maxDepth: number, currentDepth: number = 0, prefix: string = ''): string {
  if (currentDepth >= maxDepth) return '';

  const lines: string[] = [];
  const items = readdirSync(dir).filter(item =>
    !item.startsWith('.') &&
    item !== 'node_modules' &&
    item !== '__pycache__' &&
    item !== 'target' &&
    item !== 'dist' &&
    item !== 'build' &&
    item !== 'vendor' &&
    item !== '.git'
  );

  items.slice(0, 15).forEach((item, index) => {
    const isLast = index === items.length - 1 || index === 14;
    const itemPath = join(dir, item);
    const isDir = statSync(itemPath).isDirectory();

    const connector = isLast ? '└── ' : '├── ';
    const icon = isDir ? '📁' : '📄';
    lines.push(`${prefix}${connector}${icon} ${item}`);

    if (isDir && currentDepth < maxDepth - 1) {
      const newPrefix = prefix + (isLast ? '    ' : '│   ');
      const subStructure = generateStructure(itemPath, maxDepth, currentDepth + 1, newPrefix);
      if (subStructure) lines.push(subStructure);
    }
  });

  if (items.length > 15) {
    lines.push(`${prefix}└── ... and ${items.length - 15} more items`);
  }

  return lines.join('\n');
}

/**
 * Display the project context in the terminal
 */
export function displayProjectContext(context: ProjectContext): void {
  const typeLabels: Record<ProjectType, { label: string; color: (s: string) => string }> = {
    nodejs: { label: 'Node.js', color: chalk.green },
    typescript: { label: 'TypeScript', color: chalk.blue },
    python: { label: 'Python', color: chalk.yellow },
    rust: { label: 'Rust', color: chalk.red },
    go: { label: 'Go', color: chalk.cyan },
    java: { label: 'Java', color: chalk.magenta },
    ruby: { label: 'Ruby', color: chalk.red },
    php: { label: 'PHP', color: chalk.magenta },
    unknown: { label: 'Unknown', color: chalk.gray },
  };

  const typeInfo = typeLabels[context.type];

  console.log();
  console.log(chalk.bold.white('  🔍 Project Detected'));
  console.log(chalk.dim('  ' + '─'.repeat(40)));

  // Project badge
  console.log(
    '  ' +
    typeInfo.color(`[${typeInfo.label}]`) +
    ' ' +
    chalk.bold.white(context.name)
  );

  if (context.description) {
    console.log('  ' + chalk.dim(context.description.slice(0, 60)));
  }

  // Available scripts
  if (Object.keys(context.scripts).length > 0) {
    const scriptList = Object.keys(context.scripts).slice(0, 5).join(', ');
    console.log('  ' + chalk.dim('Scripts: ') + chalk.cyan(scriptList));
  }

  // Key dependencies
  if (context.dependencies.length > 0) {
    const depList = context.dependencies.slice(0, 5).join(', ');
    console.log('  ' + chalk.dim('Deps: ') + chalk.gray(depList));
  }

  console.log(chalk.dim('  ' + '─'.repeat(40)));
  console.log();
}

/**
 * Generate context for the system prompt
 */
export function generateContextPrompt(context: ProjectContext): string {
  const lines: string[] = [
    `PROJECT CONTEXT:`,
    `- Name: ${context.name}`,
    `- Type: ${context.type}`,
  ];

  if (context.description) {
    lines.push(`- Description: ${context.description}`);
  }

  if (Object.keys(context.scripts).length > 0) {
    lines.push(`- Available scripts: ${Object.keys(context.scripts).join(', ')}`);
  }

  if (context.mainFiles.length > 0) {
    lines.push(`- Key files: ${context.mainFiles.join(', ')}`);
  }

  lines.push('', 'DIRECTORY STRUCTURE:', context.structure || '(empty)');

  if (context.readme) {
    lines.push('', 'README EXCERPT:', context.readme);
  }

  return lines.join('\n');
}
