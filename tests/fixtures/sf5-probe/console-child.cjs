const readline = require('node:readline');
process.stdout.write('READY 即時主控台\n');
process.stderr.write('diagnostic warning\n');
const lines = readline.createInterface({ input: process.stdin });
lines.on('line', command => {
    if (command === 'obsfsf5registry') process.stdout.write('BUNDLE captured\n');
    if (command === 'stop') { process.stdout.write('STOPPED\n'); lines.close(); process.stdin.destroy(); }
});
