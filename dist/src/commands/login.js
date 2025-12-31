import { setApiKey, getApiKey } from '../config.js';
import chalk from 'chalk';
import * as readline from 'readline';
async function promptForKey() {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    return new Promise((resolve) => {
        rl.question(chalk.cyan('Enter your Gradient API key: '), (answer) => {
            rl.close();
            resolve(answer.trim());
        });
    });
}
export async function loginCommand(apiKey) {
    try {
        const key = apiKey || (await promptForKey());
        if (!key) {
            console.error(chalk.red('Error: API key cannot be empty.'));
            process.exit(1);
        }
        setApiKey(key);
        console.log(chalk.green('API key saved successfully!'));
        const existingKey = getApiKey();
        if (existingKey) {
            const masked = existingKey.slice(0, 8) + '...' + existingKey.slice(-4);
            console.log(chalk.dim(`Stored key: ${masked}`));
        }
    }
    catch (error) {
        console.error(chalk.red('Failed to save API key:'), error);
        process.exit(1);
    }
}
