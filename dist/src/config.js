import Conf from 'conf';
const config = new Conf({
    projectName: 'gradient-code',
    defaults: {
        // Default model - use /models to see available options
        model: 'deepseek/deepseek-v3.2',
    },
});
export function getApiKey() {
    return config.get('apiKey');
}
export function setApiKey(key) {
    config.set('apiKey', key);
}
export function getModel() {
    return config.get('model');
}
export function setModel(model) {
    config.set('model', model);
}
export function clearConfig() {
    config.clear();
}
export { config };
