import Conf from 'conf';

interface GradientConfig {
  apiKey?: string;
  model: string;
}

const config = new Conf<GradientConfig>({
  projectName: 'gradient-code',
  defaults: {
    // Default model - use /models to see available options
    model: 'deepseek/deepseek-v3.2',
  },
});

export function getApiKey(): string | undefined {
  return config.get('apiKey');
}

export function setApiKey(key: string): void {
  config.set('apiKey', key);
}

export function getModel(): string {
  return config.get('model');
}

export function setModel(model: string): void {
  config.set('model', model);
}

export function clearConfig(): void {
  config.clear();
}

export { config };
