import { createClient, GRADIENT_BASE_URL, fetchAvailableModels } from '../client.js';
import { getModel, getApiKey, setModel } from '../config.js';
import { executeTool } from '../tools.js';
import { confirm, input } from '@inquirer/prompts';
import chalk from 'chalk';
import ora from 'ora';
import { marked } from 'marked';
import TerminalRenderer from 'marked-terminal';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
// Import our new modules
import { formatNewFileDiff, formatOverwriteDiff, formatSearchReplaceDiff, } from '../diff.js';
import { parseModelResponse, displayActionPreview, displayErrorForRetry, displayFinalError, } from '../ui.js';
import { scanProject, displayProjectContext, } from '../scanner.js';
import { startThinking, updateThinking, stopThinking, displayAction, displayStatusBar, displayAgentResponse, confirmAction, } from '../actions.js';
import { parseFileOperations, processFileOperations, } from '../files.js';
// ============================================================================
// Configuration
// ============================================================================
const MAX_TURNS = 10; // Reduced - most tasks should complete in 3-5 turns
const MAX_RETRIES = 3; // Self-healing retry limit
const TOKEN_WARNING_THRESHOLD = 50_000;
// ============================================================================
// Pricing (per 1M tokens) - All Gradient Cloud Models
// ============================================================================
const MODEL_PRICING = {
    // DeepSeek
    'deepseek/deepseek-v3.2': { input: 0.28, output: 0.42 },
    'deepseek/deepseek-v3.1': { input: 0.22, output: 0.80 },
    'deepseek/deepseek-r1-0528': { input: 0.56, output: 2.00 },
    // OpenAI
    'openai/gpt-5.2': { input: 1.75, output: 14.00 },
    'openai/gpt-5': { input: 1.25, output: 10.00 },
    'openai/gpt-4o-mini': { input: 0.15, output: 0.60 },
    // Anthropic
    'anthropic/claude-sonnet-4.5': { input: 3.00, output: 15.00 },
    'anthropic/claude-opus-4.5': { input: 5.00, output: 25.00 },
    // Google
    'google/gemini-3-pro-preview': { input: 1.25, output: 5.00 },
    'google/gemini-2.5-flash': { input: 0.15, output: 0.60 },
    'google/gemini-2.5-pro': { input: 1.25, output: 10.00 },
    // Moonshot/Kimi
    'moonshotai/kimi-k2-thinking': { input: 0.48, output: 2.00 },
    'moonshotai/kimi-k2-0905': { input: 0.48, output: 2.00 },
    // Qwen
    'qwen/qwen3-coder-480b-a35b-instruct': { input: 0.29, output: 1.20 },
    'qwen/qwen3-235b-a22b-instruct-2507': { input: 0.25, output: 1.00 },
    // GLM
    'zai-org/glm-4.5-air': { input: 0.20, output: 0.80 },
    'zai-org/glm-4.6': { input: 0.44, output: 1.76 },
    // MiniMax
    'minimax/minimax-m2': { input: 0.30, output: 1.20 },
    default: { input: 0.50, output: 1.50 },
};
const MODEL_CONFIGS = {
    // Thinking/Reasoning models - put everything in think tags
    'moonshotai/kimi-k2-thinking': { isThinkingModel: true, isReasoningModel: true, thinkingTagStyle: 'think' },
    'deepseek/deepseek-r1-0528': { isThinkingModel: true, isReasoningModel: true, thinkingTagStyle: 'think' },
    // Standard fast models
    'deepseek/deepseek-v3.2': { isThinkingModel: false, supportsStreaming: true },
    'deepseek/deepseek-v3.1': { isThinkingModel: false, supportsStreaming: true },
    'openai/gpt-5.2': { isThinkingModel: false, supportsStreaming: true },
    'openai/gpt-5': { isThinkingModel: false, supportsStreaming: true },
    'openai/gpt-4o-mini': { isThinkingModel: false, supportsStreaming: true },
    'anthropic/claude-sonnet-4.5': { isThinkingModel: false, supportsStreaming: true },
    'anthropic/claude-opus-4.5': { isThinkingModel: false, supportsStreaming: true },
    'google/gemini-3-pro-preview': { isThinkingModel: false, supportsStreaming: true },
    'google/gemini-2.5-flash': { isThinkingModel: false, supportsStreaming: true },
    'google/gemini-2.5-pro': { isThinkingModel: false, supportsStreaming: true },
    'moonshotai/kimi-k2-0905': { isThinkingModel: false, supportsStreaming: true },
    'qwen/qwen3-coder-480b-a35b-instruct': { isThinkingModel: false, supportsStreaming: true },
    'qwen/qwen3-235b-a22b-instruct-2507': { isThinkingModel: false, supportsStreaming: true },
    'zai-org/glm-4.5-air': { isThinkingModel: false, supportsStreaming: true },
    'zai-org/glm-4.6': { isThinkingModel: false, supportsStreaming: true },
    'minimax/minimax-m2': { isThinkingModel: false, supportsStreaming: true },
};
function getModelConfig(model) {
    const config = MODEL_CONFIGS[model] || {};
    return {
        isThinkingModel: config.isThinkingModel ?? false,
        isReasoningModel: config.isReasoningModel ?? false,
        supportsStreaming: config.supportsStreaming ?? true,
        preferredMaxTokens: config.preferredMaxTokens,
        thinkingTagStyle: config.thinkingTagStyle ?? 'none',
    };
}
function calculateCost(model, usage) {
    const pricing = MODEL_PRICING[model] || MODEL_PRICING.default;
    const inputCost = (usage.promptTokens / 1_000_000) * pricing.input;
    const outputCost = (usage.completionTokens / 1_000_000) * pricing.output;
    return inputCost + outputCost;
}
function formatCost(cost) {
    if (cost < 0.0001)
        return '<$0.0001';
    if (cost < 0.01)
        return `$${cost.toFixed(4)}`;
    return `$${cost.toFixed(4)}`;
}
// ============================================================================
// Token Estimation
// ============================================================================
function estimateTokens(text) {
    return Math.ceil(text.length / 4);
}
function estimateMessagesTokens(messages) {
    let total = 0;
    for (const msg of messages) {
        if (typeof msg.content === 'string') {
            total += estimateTokens(msg.content);
        }
        else if (Array.isArray(msg.content)) {
            for (const part of msg.content) {
                if ('text' in part && typeof part.text === 'string') {
                    total += estimateTokens(part.text);
                }
            }
        }
        total += 10;
    }
    return total;
}
function checkContextWarning(messages) {
    const estimated = estimateMessagesTokens(messages);
    if (estimated > TOKEN_WARNING_THRESHOLD) {
        const pct = Math.round((estimated / TOKEN_WARNING_THRESHOLD) * 100);
        return `Context size: ~${estimated.toLocaleString()} tokens (${pct}% of warning threshold)`;
    }
    return null;
}
/**
 * Trim conversation context to prevent token explosion
 * Keeps system message + last N messages
 */
function trimContext(messages, maxMessages = 10) {
    if (messages.length <= maxMessages + 1) {
        return messages;
    }
    // Keep system message (first) + last N messages
    const systemMessage = messages[0];
    const recentMessages = messages.slice(-(maxMessages));
    console.log(chalk.dim(`  [Context trimmed: ${messages.length} → ${maxMessages + 1} messages]`));
    return [systemMessage, ...recentMessages];
}
// ============================================================================
// Markdown Rendering
// ============================================================================
const terminalRenderer = new TerminalRenderer({
    code: chalk.bgGray.white,
    codespan: chalk.cyan,
    strong: chalk.bold,
    em: chalk.italic,
    del: chalk.strikethrough,
    heading: chalk.bold.cyan,
    firstHeading: chalk.bold.magenta,
    link: chalk.blue.underline,
    href: chalk.blue.dim,
    listitem: chalk.white,
    blockquote: chalk.gray.italic,
    hr: chalk.dim,
    paragraph: chalk.white,
    table: chalk.reset,
    emoji: true,
    width: 80,
    reflowText: true,
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
marked.setOptions({ renderer: terminalRenderer });
function renderMarkdown(text) {
    try {
        const rendered = marked.parse(text);
        return rendered.replace(/\n+$/, '');
    }
    catch {
        return text;
    }
}
function countLines(text) {
    if (!text)
        return 0;
    return text.split('\n').length;
}
function clearLines(count) {
    for (let i = 0; i < count; i++) {
        process.stdout.write('\x1b[1A');
        process.stdout.write('\x1b[2K');
    }
}
function parseCodeBlocks(content) {
    if (!content)
        return { blocks: [], hasIncompleteHeredoc: false };
    const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
    const blocks = [];
    let hasIncompleteHeredoc = false;
    let match;
    try {
        while ((match = codeBlockRegex.exec(content)) !== null) {
            const language = match[1] || '';
            const code = (match[2] || '').trim();
            if (!code)
                continue;
            // Check for heredoc syntax - ALWAYS skip heredocs, they don't work
            const hasHeredoc = code.includes("<< 'EOF'") || code.includes('<< "EOF"') ||
                code.includes('<< EOF') || code.includes("<<'EOF'") ||
                code.includes('<<EOF') || code.includes('cat >') && code.includes('<<');
            if (hasHeredoc) {
                hasIncompleteHeredoc = true;
                continue; // Skip all heredocs
            }
            blocks.push({ language, code });
        }
        // Also check for unclosed code blocks (incomplete response)
        const openBlocks = (content.match(/```/g) || []).length;
        if (openBlocks % 2 !== 0) {
            // Odd number of ``` means unclosed block
            hasIncompleteHeredoc = true;
        }
    }
    catch {
        // If parsing fails, return empty
        return { blocks: [], hasIncompleteHeredoc: true };
    }
    return { blocks, hasIncompleteHeredoc };
}
function isExecutableCodeBlock(block) {
    const executableLanguages = ['bash', 'sh', 'shell', 'zsh', 'console', 'terminal', ''];
    return executableLanguages.includes(block.language.toLowerCase());
}
/**
 * Detect if user mentions an existing file and return its content
 */
async function getFileContext(userInput) {
    // Patterns that suggest editing an existing file
    const editPatterns = [
        /(?:add|edit|update|modify|change|fix|improve)\s+.*?(\w+\.\w+)/i,
        /(?:to|in)\s+(\w+\.\w+)/i,
        /(\w+\.(?:html|css|js|ts|json|tsx|jsx))/i,
    ];
    for (const pattern of editPatterns) {
        const match = userInput.match(pattern);
        if (match && match[1]) {
            const filename = match[1];
            const filepath = join(process.cwd(), filename);
            if (existsSync(filepath)) {
                try {
                    const content = readFileSync(filepath, 'utf-8');
                    // Only include if file is not too large (< 100 lines)
                    const lines = content.split('\n');
                    if (lines.length <= 100) {
                        return { path: filename, content };
                    }
                    else {
                        // Include first 50 lines for large files
                        return {
                            path: filename,
                            content: lines.slice(0, 50).join('\n') + `\n... (${lines.length - 50} more lines)`,
                        };
                    }
                }
                catch {
                    return null;
                }
            }
        }
    }
    return null;
}
// ============================================================================
// System Prompt - Model-Aware Generation
// ============================================================================
function getSystemPrompt(projectContext, model) {
    const cwd = process.cwd();
    // Minimal, action-oriented prompt
    return `You are a coding agent. Do the BARE MINIMUM to complete tasks.

RULES:
1. DO NOT over-engineer. Simple solutions only.
2. Keep files under 80 lines. Use inline styles when possible.
3. After creating files, STOP. Don't verify, don't add extras.

EDITING FILES:
- If user says "add X to file.html" or "edit file.html", you MUST output the COMPLETE updated file.
- Preserve ALL existing content, just add the new feature.
- If you don't know what's in the file, ask: "What's currently in file.html?"

CREATE FILE:
\`\`\`html:index.html
<!DOCTYPE html><html><head><style>body{background:#111;color:#fff}</style></head><body><h1>Hi</h1></body></html>
\`\`\`

COMMANDS:
\`\`\`bash
python3 -m http.server 8000
\`\`\`

Current dir: ${cwd}

Be minimal. Create/edit file, run command if asked, done.`;
}
function createInitialState(projectContext, model) {
    return {
        messages: [
            {
                role: 'system',
                content: getSystemPrompt(projectContext, model),
            },
        ],
        totalUsage: {
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
        },
        turnCount: 0,
        projectContext,
        currentTasks: [],
        retryCount: 0,
    };
}
// ============================================================================
// Visual Diff Confirmation
// ============================================================================
async function confirmWithDiff(action, details) {
    console.log();
    if (action === 'write' && details.path && details.content) {
        // Check if file exists for diff
        const filePath = join(process.cwd(), details.path);
        if (existsSync(filePath)) {
            try {
                const oldContent = readFileSync(filePath, 'utf-8');
                const diffDisplay = formatOverwriteDiff(details.path, oldContent, details.content);
                console.log(diffDisplay);
            }
            catch {
                const diffDisplay = formatNewFileDiff(details.path, details.content);
                console.log(diffDisplay);
            }
        }
        else {
            const diffDisplay = formatNewFileDiff(details.path, details.content);
            console.log(diffDisplay);
        }
    }
    else if (action === 'edit' && details.path && details.search && details.replace) {
        const filePath = join(process.cwd(), details.path);
        if (existsSync(filePath)) {
            try {
                const oldContent = readFileSync(filePath, 'utf-8');
                const diffDisplay = formatSearchReplaceDiff(details.path, oldContent, details.search, details.replace);
                console.log(diffDisplay);
            }
            catch {
                console.log(chalk.yellow(`Cannot read ${details.path} for diff preview`));
            }
        }
    }
    else if (action === 'execute' && details.command) {
        displayActionPreview('execute', 'Execute Command', chalk.yellow(details.command), {
            Type: 'Shell Command',
        });
    }
    return confirm({
        message: 'Apply this change?',
        default: true,
    });
}
async function executeWithSelfHealing(command, state, spinner) {
    spinner.text = 'Executing...';
    spinner.start();
    try {
        const result = await executeTool('execute_command', { command });
        const resultObj = result;
        spinner.stop();
        // Check for errors
        const hasError = resultObj.stderr && resultObj.stderr.trim().length > 0;
        const hasExitCode = resultObj.exitCode !== undefined && resultObj.exitCode !== 0;
        if (hasError || hasExitCode) {
            const errorOutput = resultObj.stderr || `Exit code: ${resultObj.exitCode}`;
            // Check if we should auto-retry
            if (state.retryCount < MAX_RETRIES) {
                state.retryCount++;
                displayErrorForRetry(errorOutput, state.retryCount, MAX_RETRIES);
                return {
                    success: false,
                    output: resultObj.stdout,
                    error: errorOutput,
                };
            }
            else {
                displayFinalError(errorOutput);
                state.retryCount = 0; // Reset for next command
                return {
                    success: false,
                    output: resultObj.stdout,
                    error: errorOutput,
                };
            }
        }
        state.retryCount = 0; // Reset on success
        // Show output
        const lines = (resultObj.stdout || '').split('\n');
        const preview = lines.slice(0, 10).join('\n');
        if (preview) {
            console.log(chalk.gray(preview));
            if (lines.length > 10) {
                console.log(chalk.dim(`... (${lines.length - 10} more lines)`));
            }
        }
        console.log();
        return {
            success: true,
            output: resultObj.stdout,
        };
    }
    catch (error) {
        spinner.stop();
        const errorMessage = error instanceof Error ? error.message : String(error);
        if (state.retryCount < MAX_RETRIES) {
            state.retryCount++;
            displayErrorForRetry(errorMessage, state.retryCount, MAX_RETRIES);
            return { success: false, output: '', error: errorMessage };
        }
        displayFinalError(errorMessage);
        state.retryCount = 0;
        return { success: false, output: '', error: errorMessage };
    }
}
// ============================================================================
// Code Block Execution with Self-Healing
// ============================================================================
async function executeCodeBlock(block, state, spinner) {
    spinner.stop();
    // Show diff-style confirmation for write operations
    const isWriteOp = block.code.includes('cat >') || block.code.includes('echo >');
    const allowed = await confirmWithDiff(isWriteOp ? 'write' : 'execute', isWriteOp
        ? { path: extractFilePath(block.code), content: extractFileContent(block.code) }
        : { command: block.code });
    if (!allowed) {
        return {
            role: 'user',
            content: '[User declined this action. Please try a different approach or ask for clarification.]',
        };
    }
    const result = await executeWithSelfHealing(block.code, state, spinner);
    if (!result.success && result.error) {
        // Return error for self-healing
        return {
            role: 'user',
            content: `[Command failed with error:]\n${result.error}\n\n[Analyze this error and attempt to fix it. You have ${MAX_RETRIES - state.retryCount} retries remaining.]`,
        };
    }
    return {
        role: 'user',
        content: `[Command executed successfully. Output:]\n${result.output || '(no output)'}`,
    };
}
// Helper to extract file path from cat/echo commands
function extractFilePath(command) {
    const match = command.match(/(?:cat|echo)\s*>\s*(\S+)/);
    return match ? match[1] : 'unknown';
}
// Helper to extract content from heredoc
function extractFileContent(command) {
    const match = command.match(/<<\s*['"]?EOF['"]?\n([\s\S]*?)\nEOF/);
    return match ? match[1] : command;
}
// ============================================================================
// Agent Loop
// ============================================================================
async function runAgentLoop(client, model, state, spinner) {
    const startTurn = state.turnCount;
    const modelConfig = getModelConfig(model);
    // Track session stats
    let filesCreated = [];
    let commandsRun = 0;
    let duplicateFileAttempts = 0; // Track repeated file creation attempts
    while (state.turnCount - startTurn < MAX_TURNS) {
        state.turnCount++;
        // Trim context if growing too large (prevents token explosion)
        const estimatedTokens = estimateMessagesTokens(state.messages);
        if (estimatedTokens > 30000 || state.messages.length > 15) {
            state.messages = trimContext(state.messages, 8);
        }
        const contextWarning = checkContextWarning(state.messages);
        if (contextWarning) {
            console.log(chalk.yellow(`\n⚠ ${contextWarning}`));
        }
        // Professional thinking indicator (no raw streaming)
        startThinking();
        if (modelConfig.isThinkingModel) {
            updateThinking('Reasoning...');
        }
        try {
            // Retry logic for rate limits (429)
            let stream;
            let retryAttempt = 0;
            const maxApiRetries = 3;
            while (retryAttempt < maxApiRetries) {
                try {
                    stream = await client.chat.completions.create({
                        model,
                        messages: state.messages,
                        max_tokens: 2048, // Prevent API truncation - keep responses short
                        stream: true,
                        stream_options: { include_usage: true },
                    });
                    break;
                }
                catch (apiError) {
                    const errorMessage = apiError instanceof Error ? apiError.message : String(apiError);
                    if (errorMessage.includes('429') || errorMessage.includes('RATE_LIMIT') || errorMessage.includes('rate limit')) {
                        retryAttempt++;
                        if (retryAttempt < maxApiRetries) {
                            const waitTime = retryAttempt * 5;
                            updateThinking(`Rate limited, waiting ${waitTime}s...`);
                            await new Promise(resolve => setTimeout(resolve, waitTime * 1000));
                            updateThinking('Thinking...');
                            continue;
                        }
                    }
                    throw apiError;
                }
            }
            if (!stream) {
                throw new Error('Failed to create stream after retries');
            }
            let assistantContent = '';
            const toolCalls = new Map();
            // Buffer all content - NO raw streaming (professional UX)
            for await (const chunk of stream) {
                try {
                    if (chunk.usage) {
                        state.totalUsage.promptTokens += chunk.usage.prompt_tokens || 0;
                        state.totalUsage.completionTokens += chunk.usage.completion_tokens || 0;
                        state.totalUsage.totalTokens += chunk.usage.total_tokens || 0;
                    }
                    if (!chunk.choices || !Array.isArray(chunk.choices) || chunk.choices.length === 0) {
                        continue;
                    }
                    const choice = chunk.choices[0];
                    if (!choice)
                        continue;
                    const delta = choice.delta;
                    if (!delta)
                        continue;
                    if (delta.content) {
                        assistantContent += delta.content;
                    }
                    if (delta.tool_calls) {
                        for (const tc of delta.tool_calls) {
                            if (!tc)
                                continue;
                            const existing = toolCalls.get(tc.index);
                            if (existing) {
                                if (tc.id)
                                    existing.id = tc.id;
                                if (tc.function?.name)
                                    existing.name = tc.function.name;
                                existing.arguments += tc.function?.arguments || '';
                            }
                            else {
                                toolCalls.set(tc.index, {
                                    id: tc.id || '',
                                    name: tc.function?.name || '',
                                    arguments: tc.function?.arguments || '',
                                });
                            }
                        }
                    }
                }
                catch {
                    continue;
                }
            }
            // Stop thinking spinner
            stopThinking();
            // Parse response
            let parsed;
            let thinkingContent = null;
            let displayContent = '';
            try {
                parsed = parseModelResponse(assistantContent || '');
                thinkingContent = parsed.thinking;
                displayContent = parsed.content || '';
            }
            catch {
                displayContent = assistantContent || '';
            }
            // Show brief thinking summary (professional, not verbose)
            if (thinkingContent) {
                const summary = thinkingContent.split('\n')[0]?.slice(0, 50) || '';
                if (summary) {
                    displayAction({
                        type: 'think',
                        title: summary + '...',
                        status: 'success',
                    });
                }
            }
            // Display agent's text response (without code blocks)
            displayAgentResponse(displayContent);
            // Show status bar
            const turnCost = calculateCost(model, state.totalUsage);
            displayStatusBar({
                turn: state.turnCount,
                tokens: state.totalUsage.totalTokens,
                cost: turnCost,
                model: model.split('/')[1] || model,
            });
            // Build assistant message
            const assistantMessage = {
                role: 'assistant',
                content: assistantContent || null,
            };
            if (toolCalls.size > 0) {
                const toolCallsArray = Array.from(toolCalls.values()).map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: { name: tc.name, arguments: tc.arguments },
                }));
                assistantMessage.tool_calls = toolCallsArray;
            }
            state.messages.push(assistantMessage);
            // Handle structured tool calls
            if (toolCalls.size > 0) {
                const toolCallsArray = Array.from(toolCalls.values()).map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: { name: tc.name, arguments: tc.arguments },
                }));
                const toolResults = await handleToolCalls(toolCallsArray, spinner);
                state.messages.push(...toolResults);
                continue;
            }
            // Parse file operations and commands from response
            const fileOps = parseFileOperations(displayContent);
            // Process file operations (direct write, single confirmation)
            if (fileOps.files.length > 0) {
                // Check for duplicate file attempts (model stuck in loop)
                const newFilePaths = fileOps.files.map(f => f.path);
                const isDuplicate = newFilePaths.some(p => filesCreated.includes(p));
                if (isDuplicate) {
                    duplicateFileAttempts++;
                    if (duplicateFileAttempts >= 2) {
                        console.log(chalk.yellow('\n⚠ Detected file recreation loop. Task complete.'));
                        state.messages.push({
                            role: 'user',
                            content: '[Files already created successfully. Task is complete. Stop here.]',
                        });
                        break;
                    }
                }
                const { created, failed } = await processFileOperations(fileOps.files);
                filesCreated.push(...created);
                // IMPORTANT: Don't mention "partial" or "truncated" - this causes retry loops!
                // Tell model files are complete so it doesn't try to recreate them
                let fileResults = '';
                if (created.length > 0) {
                    fileResults = `[SUCCESS: Created ${created.join(', ')}. Files are complete and saved. DO NOT recreate these files - move on to the next step or confirm completion.]`;
                }
                else if (failed.length > 0) {
                    fileResults = `[FAILED to create: ${failed.join(', ')}. Try a different approach.]`;
                }
                else {
                    fileResults = '[No files created - user declined.]';
                }
                // Also run any commands
                if (fileOps.commands.length > 0) {
                    for (const cmd of fileOps.commands) {
                        const action = {
                            type: 'execute',
                            title: cmd.split('\n')[0]?.slice(0, 50) || cmd,
                            status: 'pending',
                        };
                        const approved = await confirmAction(action);
                        if (approved) {
                            const result = await executeCommandSilent(cmd, state);
                            commandsRun++;
                            displayAction({
                                ...action,
                                status: result.success ? 'success' : 'error',
                                output: result.output?.slice(0, 300),
                            });
                        }
                    }
                }
                state.messages.push({ role: 'user', content: fileResults });
                // If files were created successfully, likely task is done - break after a few more turns
                if (created.length > 0 && state.turnCount >= 2) {
                    // Give model one more turn to confirm/explain, then stop
                    break;
                }
                continue;
            }
            // Process bash commands only (no files)
            if (fileOps.commands.length > 0) {
                const results = [];
                for (const cmd of fileOps.commands) {
                    const action = {
                        type: 'execute',
                        title: cmd.split('\n')[0]?.slice(0, 50) || cmd,
                        status: 'pending',
                    };
                    const approved = await confirmAction(action);
                    if (!approved) {
                        results.push(`[Skipped: ${cmd.slice(0, 30)}...]`);
                        continue;
                    }
                    const result = await executeCommandSilent(cmd, state);
                    commandsRun++;
                    displayAction({
                        ...action,
                        status: result.success ? 'success' : 'error',
                        output: result.output?.slice(0, 300),
                    });
                    results.push(result.success
                        ? `[Executed: ${cmd.slice(0, 30)}... Output: ${(result.output || 'ok').slice(0, 100)}]`
                        : `[Failed: ${(result.error || 'unknown error').slice(0, 200)}]`);
                }
                state.messages.push({ role: 'user', content: results.join('\n') });
                continue;
            }
            // Fallback: check for old-style code blocks (echo/printf commands)
            const { blocks: codeBlocks, hasIncompleteHeredoc } = parseCodeBlocks(displayContent);
            const executableBlocks = codeBlocks.filter(isExecutableCodeBlock);
            if (executableBlocks.length > 0) {
                // Tell model to use direct file syntax instead
                state.messages.push({
                    role: 'user',
                    content: `[Please write files directly using code blocks with filepath, like:
\`\`\`html:filename.html
<html content here>
\`\`\`
Do NOT use echo/printf/cat commands for file creation.]`,
                });
                continue;
            }
            if (hasIncompleteHeredoc) {
                state.messages.push({
                    role: 'user',
                    content: '[Use direct file syntax instead of shell commands.]',
                });
                continue;
            }
            // Check for incomplete response
            const lastChars = displayContent.trim().slice(-20);
            const seemsIncomplete = displayContent.length > 100 &&
                (lastChars.endsWith(',') || lastChars.endsWith('{') || lastChars.endsWith(':'));
            if (seemsIncomplete && !displayContent.includes('```')) {
                state.messages.push({
                    role: 'user',
                    content: '[Continue with the task.]',
                });
                continue;
            }
            // Check for empty response
            if (!displayContent || displayContent.trim().length < 10) {
                const rawCodeBlocks = parseCodeBlocks(assistantContent);
                const rawExecutable = rawCodeBlocks.blocks.filter(isExecutableCodeBlock);
                if (rawExecutable.length > 0) {
                    for (const block of rawExecutable) {
                        const result = await executeCommandSilent(block.code, state);
                        // Cap output to prevent context explosion
                        const output = (result.output || '').slice(0, 500);
                        const error = (result.error || '').slice(0, 300);
                        state.messages.push({
                            role: 'user',
                            content: result.success ? `[Done: ${output}]` : `[Error: ${error}]`,
                        });
                    }
                    continue;
                }
                state.messages.push({
                    role: 'user',
                    content: '[Please continue with the task.]',
                });
                continue;
            }
            // Task complete
            break;
        }
        catch (error) {
            stopThinking();
            throw error;
        }
    }
    if (state.turnCount - startTurn >= MAX_TURNS) {
        console.log(chalk.yellow('\n⚠ Maximum turns reached.'));
    }
}
// Silent command execution (no prompts, for internal use)
async function executeCommandSilent(command, state) {
    try {
        const result = await executeTool('execute_command', { command });
        const resultObj = result;
        if (resultObj.stderr || (resultObj.exitCode && resultObj.exitCode !== 0)) {
            return {
                success: false,
                error: resultObj.stderr || `Exit code: ${resultObj.exitCode}`,
                output: resultObj.stdout,
            };
        }
        return { success: true, output: resultObj.stdout };
    }
    catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : String(error),
        };
    }
}
// ============================================================================
// Tool Call Handler (for structured tool calls)
// ============================================================================
async function handleToolCalls(toolCalls, spinner) {
    const toolResults = [];
    for (const { id, function: fn } of toolCalls) {
        let args;
        try {
            args = JSON.parse(fn.arguments);
        }
        catch {
            toolResults.push({
                role: 'tool',
                tool_call_id: id,
                content: JSON.stringify({ error: 'Invalid JSON arguments' }),
            });
            continue;
        }
        spinner.text = `Executing ${fn.name}...`;
        spinner.start();
        try {
            const result = await executeTool(fn.name, args);
            const resultStr = JSON.stringify(result, null, 2);
            spinner.stop();
            console.log(chalk.blue(`\n⚡ ${fn.name}`), chalk.dim(JSON.stringify(args)));
            const lines = resultStr.split('\n');
            console.log(chalk.gray(lines.slice(0, 10).join('\n')));
            if (lines.length > 10) {
                console.log(chalk.dim(`... (${lines.length - 10} more lines)`));
            }
            console.log();
            toolResults.push({ role: 'tool', tool_call_id: id, content: resultStr });
        }
        catch (error) {
            spinner.stop();
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.log(chalk.red(`Error: ${errorMessage}\n`));
            toolResults.push({
                role: 'tool',
                tool_call_id: id,
                content: JSON.stringify({ error: errorMessage }),
            });
        }
    }
    return toolResults;
}
function handleSlashCommand(command, state, model) {
    const cmd = command.trim().toLowerCase();
    switch (cmd) {
        case '/exit':
        case '/quit':
        case '/q':
            return { handled: true, exit: true };
        case '/clear':
        case '/reset':
            state.messages = [{ role: 'system', content: getSystemPrompt(state.projectContext, model) }];
            state.turnCount = 0;
            state.currentTasks = [];
            state.retryCount = 0;
            console.log(chalk.green('✓ Conversation cleared. Starting fresh.\n'));
            return { handled: true };
        case '/cost':
            const cost = calculateCost(model, state.totalUsage);
            console.log(chalk.cyan('\n┌─ Session Cost ─────────────────────────────────'));
            console.log(chalk.cyan('│ ') + `Prompt tokens:     ${state.totalUsage.promptTokens.toLocaleString()}`);
            console.log(chalk.cyan('│ ') + `Completion tokens: ${state.totalUsage.completionTokens.toLocaleString()}`);
            console.log(chalk.cyan('│ ') + `Total tokens:      ${state.totalUsage.totalTokens.toLocaleString()}`);
            console.log(chalk.cyan('│ ') + `Total cost:        ${formatCost(cost)}`);
            console.log(chalk.cyan('└────────────────────────────────────────────────\n'));
            return { handled: true };
        case '/help':
            console.log(chalk.cyan('\n┌─ Commands ─────────────────────────────────────'));
            console.log(chalk.cyan('│ ') + chalk.white('/exit, /quit, /q') + chalk.dim(' - Exit interactive mode'));
            console.log(chalk.cyan('│ ') + chalk.white('/clear, /reset') + chalk.dim('   - Clear conversation'));
            console.log(chalk.cyan('│ ') + chalk.white('/cost') + chalk.dim('            - Show session cost'));
            console.log(chalk.cyan('│ ') + chalk.white('/models') + chalk.dim('          - List available models'));
            console.log(chalk.cyan('│ ') + chalk.white('/model <name>') + chalk.dim('    - Switch model'));
            console.log(chalk.cyan('│ ') + chalk.white('/context') + chalk.dim('         - Show project context'));
            console.log(chalk.cyan('│ ') + chalk.white('/debug') + chalk.dim('           - Show debug info'));
            console.log(chalk.cyan('│ ') + chalk.white('/help') + chalk.dim('            - Show this help'));
            console.log(chalk.cyan('└────────────────────────────────────────────────\n'));
            return { handled: true };
        case '/models':
            return { handled: true, async: true };
        case '/context':
            if (state.projectContext) {
                displayProjectContext(state.projectContext);
            }
            else {
                console.log(chalk.yellow('No project context available.\n'));
            }
            return { handled: true };
        case '/debug': {
            const apiKey = getApiKey();
            const maskedKey = apiKey ? apiKey.slice(0, 8) + '...' + apiKey.slice(-4) : chalk.red('NOT SET');
            const config = getModelConfig(model);
            const modelType = config.isThinkingModel ? chalk.yellow('Thinking') : chalk.green('Standard');
            console.log(chalk.cyan('\n┌─ Debug Info ───────────────────────────────────'));
            console.log(chalk.cyan('│ ') + `API Base: ${chalk.white(GRADIENT_BASE_URL)}`);
            console.log(chalk.cyan('│ ') + `Model: ${chalk.white(model)}`);
            console.log(chalk.cyan('│ ') + `Type: ${modelType}`);
            console.log(chalk.cyan('│ ') + `API Key: ${chalk.white(maskedKey)}`);
            console.log(chalk.cyan('│ ') + `Messages: ${chalk.white(state.messages.length.toString())}`);
            console.log(chalk.cyan('│ ') + `Retries: ${chalk.white(state.retryCount.toString())}/${MAX_RETRIES}`);
            console.log(chalk.cyan('└────────────────────────────────────────────────\n'));
            return { handled: true };
        }
        default:
            if (cmd.startsWith('/model ')) {
                const newModel = command.trim().slice(7).trim();
                if (newModel) {
                    setModel(newModel);
                    const newConfig = getModelConfig(newModel);
                    const typeLabel = newConfig.isThinkingModel ? chalk.yellow('[Thinking]') : chalk.green('[Standard]');
                    console.log(chalk.green(`✓ Model switched to: ${newModel} ${typeLabel}`));
                    // Update system prompt for new model
                    state.messages[0] = { role: 'system', content: getSystemPrompt(state.projectContext, newModel) };
                    console.log(chalk.dim('  System prompt updated for model type.\n'));
                }
                else {
                    console.log(chalk.yellow('Usage: /model <model-name>'));
                    console.log(chalk.dim('  Examples:'));
                    console.log(chalk.dim('    /model deepseek/deepseek-v3.2     (fast)'));
                    console.log(chalk.dim('    /model moonshotai/kimi-k2-thinking (reasoning)'));
                    console.log(chalk.dim('    /model anthropic/claude-sonnet-4.5\n'));
                }
                return { handled: true };
            }
            if (cmd.startsWith('/')) {
                console.log(chalk.yellow(`Unknown command: ${cmd}. Type /help for help.\n`));
                return { handled: true };
            }
            return { handled: false };
    }
}
// ============================================================================
// Interactive Mode
// ============================================================================
export async function startInteractiveMode(options = {}) {
    const model = options.model || getModel();
    // Scan project context
    console.log(chalk.dim('  Scanning project...'));
    const projectContext = await scanProject(process.cwd());
    // Display banner
    console.log(`
  ${chalk.bold.cyan('╔═══════════════════════════════════════╗')}
  ${chalk.bold.cyan('║')}     ${chalk.bold.white('Gradient Code')} ${chalk.dim('v0.2.0')}           ${chalk.bold.cyan('║')}
  ${chalk.bold.cyan('║')}  ${chalk.dim('Autonomous Coding Agent')}            ${chalk.bold.cyan('║')}
  ${chalk.bold.cyan('╚═══════════════════════════════════════╝')}
`);
    // Display project context
    displayProjectContext(projectContext);
    const initConfig = getModelConfig(model);
    const modelTypeLabel = initConfig.isThinkingModel ? chalk.yellow('(Thinking)') : chalk.green('(Standard)');
    console.log(chalk.dim(`  Model: ${model} `) + modelTypeLabel);
    console.log(chalk.dim(`  Working directory: ${process.cwd()}`));
    console.log();
    console.log(chalk.dim('  Type /help for commands, /exit to quit.'));
    console.log(chalk.dim('─'.repeat(50)));
    console.log();
    const client = createClient();
    const state = createInitialState(projectContext, model);
    const spinner = ora({ spinner: 'dots' });
    // Main REPL loop
    while (true) {
        let userInput;
        try {
            userInput = await input({
                message: '>',
                theme: { prefix: '' },
            });
        }
        catch {
            break;
        }
        const trimmedInput = userInput.trim();
        if (!trimmedInput)
            continue;
        // Handle slash commands
        const currentModel = getModel();
        const cmdResult = handleSlashCommand(trimmedInput, state, currentModel);
        if (cmdResult.handled) {
            if (cmdResult.exit)
                break;
            if (cmdResult.async && trimmedInput.toLowerCase() === '/models') {
                spinner.start('Fetching available models...');
                try {
                    const models = await fetchAvailableModels();
                    spinner.stop();
                    console.log(chalk.cyan('\n┌─ Available Models ─────────────────────────────'));
                    models.forEach((m) => {
                        const marker = m === currentModel ? chalk.green(' ✓ ') : '   ';
                        const mConfig = getModelConfig(m);
                        const typeTag = mConfig.isThinkingModel ? chalk.yellow(' [T]') : '';
                        console.log(chalk.cyan('│') + marker + chalk.white(m) + typeTag);
                    });
                    console.log(chalk.cyan('│'));
                    console.log(chalk.cyan('│ ') + chalk.dim('[T] = Thinking/Reasoning model'));
                    console.log(chalk.cyan('└────────────────────────────────────────────────\n'));
                }
                catch (error) {
                    spinner.stop();
                    console.log(chalk.red(`Error fetching models: ${error}\n`));
                }
            }
            continue;
        }
        // Auto-detect file mentions and include content
        const fileContext = await getFileContext(trimmedInput);
        // Add user message with file context if available
        const userMessage = fileContext
            ? `${trimmedInput}\n\n[Current content of ${fileContext.path}:]\n\`\`\`\n${fileContext.content}\n\`\`\``
            : trimmedInput;
        state.messages.push({ role: 'user', content: userMessage });
        // Run agent loop
        try {
            await runAgentLoop(client, getModel(), state, spinner);
        }
        catch (error) {
            spinner.stop();
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.log(chalk.red(`\n❌ Error: ${errorMessage}\n`));
            // Remove failed message from history
            if (state.messages[state.messages.length - 1]?.role === 'user') {
                state.messages.pop();
            }
        }
    }
    // Goodbye
    const finalCost = calculateCost(getModel(), state.totalUsage);
    console.log(chalk.dim('\n─'.repeat(50)));
    console.log(chalk.dim(`Session complete | ${state.turnCount} turns | ${state.totalUsage.totalTokens.toLocaleString()} tokens | ${formatCost(finalCost)}`));
    console.log(chalk.cyan('Goodbye!\n'));
}
// ============================================================================
// Single Prompt Mode
// ============================================================================
export async function chatCommand(prompt, options = {}) {
    const model = options.model || getModel();
    const projectContext = await scanProject(process.cwd());
    const client = createClient();
    const state = createInitialState(projectContext, model);
    const spinner = ora({ spinner: 'dots' });
    state.messages.push({ role: 'user', content: prompt });
    try {
        await runAgentLoop(client, model, state, spinner);
    }
    catch (error) {
        spinner.stop();
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(chalk.red(`Error: ${errorMessage}`));
        process.exit(1);
    }
}
