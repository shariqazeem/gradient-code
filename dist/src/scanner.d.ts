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
export type ProjectType = 'nodejs' | 'typescript' | 'python' | 'rust' | 'go' | 'java' | 'ruby' | 'php' | 'unknown';
/**
 * Scan the current directory for project context
 */
export declare function scanProject(cwd: string): Promise<ProjectContext>;
/**
 * Display the project context in the terminal
 */
export declare function displayProjectContext(context: ProjectContext): void;
/**
 * Generate context for the system prompt
 */
export declare function generateContextPrompt(context: ProjectContext): string;
