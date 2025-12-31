export interface CommandResult {
    stdout: string;
    stderr: string;
    truncated: boolean;
}
export declare function executeCommand(command: string): Promise<CommandResult>;
export interface FileContent {
    path: string;
    content: string;
    totalLines: number;
    lineStart: number;
    lineEnd: number;
    truncated: boolean;
}
export declare function readFile(filePath: string, lineStart?: number, lineEnd?: number): Promise<FileContent>;
export interface WriteResult {
    path: string;
    bytesWritten: number;
    success: boolean;
}
export declare function writeFile(filePath: string, content: string): Promise<WriteResult>;
export interface SearchAndReplaceResult {
    path: string;
    success: boolean;
    replacements: number;
    error?: string;
    lineNumber?: number;
    preview?: string;
}
export declare function searchAndReplace(filePath: string, search: string, replace: string): Promise<SearchAndReplaceResult>;
export interface FileEntry {
    path: string;
    type: 'file' | 'directory';
    size?: number;
}
export declare function listFiles(dirPath: string, maxDepth?: number): Promise<FileEntry[]>;
export interface SearchResult {
    matches: string[];
    totalFound: number;
}
export declare function fileSearch(query: string, searchPath?: string): Promise<SearchResult>;
export declare const TOOLS: readonly [{
    readonly type: "function";
    readonly function: {
        readonly name: "execute_command";
        readonly description: "Execute a shell command in the terminal. Returns stdout and stderr. Use for running builds, tests, git commands, etc.";
        readonly parameters: {
            readonly type: "object";
            readonly properties: {
                readonly command: {
                    readonly type: "string";
                    readonly description: "The shell command to execute";
                };
            };
            readonly required: readonly ["command"];
            readonly additionalProperties: false;
        };
    };
}, {
    readonly type: "function";
    readonly function: {
        readonly name: "read_file";
        readonly description: "Read the contents of a file. Returns content with line numbers. By default reads first 500 lines. Use line_start/line_end to read specific ranges for large files.";
        readonly parameters: {
            readonly type: "object";
            readonly properties: {
                readonly path: {
                    readonly type: "string";
                    readonly description: "The path to the file to read (relative or absolute)";
                };
                readonly line_start: {
                    readonly type: "integer";
                    readonly description: "Starting line number (1-indexed). Defaults to 1.";
                };
                readonly line_end: {
                    readonly type: "integer";
                    readonly description: "Ending line number (inclusive). Defaults to line_start + 499.";
                };
            };
            readonly required: readonly ["path"];
            readonly additionalProperties: false;
        };
    };
}, {
    readonly type: "function";
    readonly function: {
        readonly name: "write_file";
        readonly description: "Write content to a file. Creates the file if it does not exist, overwrites if it does.";
        readonly parameters: {
            readonly type: "object";
            readonly properties: {
                readonly path: {
                    readonly type: "string";
                    readonly description: "The path to the file to write (relative or absolute)";
                };
                readonly content: {
                    readonly type: "string";
                    readonly description: "The content to write to the file";
                };
            };
            readonly required: readonly ["path", "content"];
            readonly additionalProperties: false;
        };
    };
}, {
    readonly type: "function";
    readonly function: {
        readonly name: "list_files";
        readonly description: "List all files and directories in a path recursively. Ignores node_modules, .git, and other common non-essential directories.";
        readonly parameters: {
            readonly type: "object";
            readonly properties: {
                readonly path: {
                    readonly type: "string";
                    readonly description: "The directory path to list (relative or absolute)";
                };
            };
            readonly required: readonly ["path"];
            readonly additionalProperties: false;
        };
    };
}, {
    readonly type: "function";
    readonly function: {
        readonly name: "file_search";
        readonly description: "Search for files by name. Returns file paths that match the query string.";
        readonly parameters: {
            readonly type: "object";
            readonly properties: {
                readonly query: {
                    readonly type: "string";
                    readonly description: "The search query to match against file names";
                };
                readonly path: {
                    readonly type: "string";
                    readonly description: "The directory to search in (defaults to current directory)";
                };
            };
            readonly required: readonly ["query"];
            readonly additionalProperties: false;
        };
    };
}, {
    readonly type: "function";
    readonly function: {
        readonly name: "search_and_replace";
        readonly description: "Search for an EXACT string in a file and replace it. More token-efficient than write_file for small edits. The search string must match exactly once; if it matches 0 or multiple times, an error is returned.";
        readonly parameters: {
            readonly type: "object";
            readonly properties: {
                readonly path: {
                    readonly type: "string";
                    readonly description: "The path to the file to edit (relative or absolute)";
                };
                readonly search: {
                    readonly type: "string";
                    readonly description: "The exact string to search for (must be unique in the file)";
                };
                readonly replace: {
                    readonly type: "string";
                    readonly description: "The string to replace it with";
                };
            };
            readonly required: readonly ["path", "search", "replace"];
            readonly additionalProperties: false;
        };
    };
}];
export type ToolName = (typeof TOOLS)[number]['function']['name'];
export declare function executeTool(name: string, args: Record<string, unknown>): Promise<unknown>;
