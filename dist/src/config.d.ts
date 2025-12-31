import Conf from 'conf';
interface GradientConfig {
    apiKey?: string;
    model: string;
}
declare const config: Conf<GradientConfig>;
export declare function getApiKey(): string | undefined;
export declare function setApiKey(key: string): void;
export declare function getModel(): string;
export declare function setModel(model: string): void;
export declare function clearConfig(): void;
export { config };
