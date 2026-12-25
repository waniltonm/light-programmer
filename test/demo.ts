import { newProject, type Project } from '../src/shared/types.ts';
import { demoProject } from '../src/shared/demo.ts';
export const demo = (): Project => demoProject(newProject('Demonstração'));
