import { generateRegistry } from '../src/lib/registry-generator';

const result = await generateRegistry(process.cwd());
console.log(`${result.changed ? 'generated' : 'up to date'} ${result.generatedPath}`);
if (Object.keys(result.clubLocalComponents).length > 0) {
  console.log('club-local components (not injectable):', result.clubLocalComponents);
}
