// Rewrites public/tasks.json, the saved copy of the Gunsmith tasks the app shows when tarkov.dev cannot be reached: `npm run update:tasks`.
import { writeFileSync } from 'node:fs';
import { fetchGunsmithTasksFromJsonApi } from '../src/solver/gunsmithTasks.ts';

const tasks = await fetchGunsmithTasksFromJsonApi('en', 'regular');
writeFileSync(new URL('../public/tasks.json', import.meta.url), `${JSON.stringify(tasks, null, 2)}\n`);
console.log(`Saved ${tasks.length} Gunsmith tasks`);
