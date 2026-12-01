// Entrada da função serverless /api/ranking (empacotada por scripts/build-api.mjs)
import { handle } from '../api';

const run = (req: Request) => handle('ranking', req);
export const GET = run;
