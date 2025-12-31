/**
 * Direct File Operations Module
 *
 * Writes files directly using Node.js fs APIs - NOT through shell commands.
 * This is how professional CLIs like Claude Code work.
 */
export interface FileOperation {
    type: 'create' | 'edit' | 'delete';
    path: string;
    content: string;
    description?: string;
}
export interface ParsedFiles {
    files: FileOperation[];
    commands: string[];
    explanation: string;
}
/**
 * Parse model response to extract file operations
 *
 * Supports formats:
 * 1. ```html:filename.html or ```path/to/file.ts (COMPLETE or INCOMPLETE)
 * 2. FILE: filename.html followed by code block
 * 3. Create `filename.html`: followed by code block
 */
export declare function parseFileOperations(response: string): ParsedFiles;
/**
 * Generate a compact diff display for file creation/edit
 */
export declare function displayFileDiff(operation: FileOperation): void;
/**
 * Write a file directly using Node.js fs
 */
export declare function writeFileDirect(operation: FileOperation): Promise<{
    success: boolean;
    error?: string;
}>;
/**
 * Process multiple file operations with single confirmation
 */
export declare function processFileOperations(files: FileOperation[], autoApprove?: boolean): Promise<{
    created: string[];
    failed: string[];
}>;
