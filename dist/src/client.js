import OpenAI from 'openai';
import { getApiKey } from './config.js';
// Gradient API base URL (OpenAI-compatible)
// Endpoints: /ai/chat/completions, /ai/completions, /ai/models
const GRADIENT_BASE_URL = 'https://apis.gradient.network/api/v1/ai';
export function createClient() {
    const apiKey = getApiKey();
    if (!apiKey) {
        throw new Error('API key not found. Run `gradient-code login` to set your API key.');
    }
    return new OpenAI({
        apiKey,
        baseURL: GRADIENT_BASE_URL,
    });
}
// Hardcoded list of available models (API doesn't have a models endpoint)
const AVAILABLE_MODELS = [
    'deepseek/deepseek-v3.2',
    'deepseek/deepseek-v3.1',
    'deepseek/deepseek-r1-0528',
    'openai/gpt-5.2',
    'openai/gpt-5',
    'openai/gpt-4o-mini',
    'anthropic/claude-sonnet-4.5',
    'anthropic/claude-opus-4.5',
    'google/gemini-3-pro-preview',
    'google/gemini-2.5-flash',
    'google/gemini-2.5-pro',
    'moonshotai/kimi-k2-thinking',
    'moonshotai/kimi-k2-0905',
    'qwen/qwen3-coder-480b-a35b-instruct',
    'qwen/qwen3-235b-a22b-instruct-2507',
    'zai-org/glm-4.5-air',
    'zai-org/glm-4.6',
    'minimax/minimax-m2',
];
// Return available models
export async function fetchAvailableModels() {
    return AVAILABLE_MODELS;
}
export { GRADIENT_BASE_URL };
