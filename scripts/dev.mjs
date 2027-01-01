import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const children = [
  spawn(npmCmd, ['--prefix', 'backend', 'run', 'dev'], { stdio: 'inherit', shell: isWin }),
  spawn(npmCmd, ['--prefix', 'frontend', 'run', 'dev'], { stdio: 'inherit', shell: isWin }),
];

let exiting = false;

function killTree(child, signal) {
  if (!child || child.killed) return;
  if (isWin && child.pid) {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      return;
    } catch {
      // Fallback to direct kill below
    }
  }
  child.kill(signal);
}

function shutdown(signal) {
  if (exiting) return;
  exiting = true;
  for (const child of children) {
    killTree(child, signal);
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const child of children) {
  child.on('exit', (code) => {
    if (!exiting && code && code !== 0) {
      exiting = true;
      for (const other of children) {
        if (other !== child) {
          killTree(other, 'SIGTERM');
        }
      }
      process.exit(code);
    }
  });
}
