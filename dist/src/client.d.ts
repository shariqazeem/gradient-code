import OpenAI from 'openai';
declare const GRADIENT_BASE_URL = "https://apis.gradient.network/api/v1/ai";
export declare function createClient(): OpenAI;
export declare function fetchAvailableModels(): Promise<string[]>;
export { GRADIENT_BASE_URL };
