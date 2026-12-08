import {access, cp, mkdir, stat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, '../..');
const source = process.argv[2] && resolve(process.argv[2]);
const binary = process.platform === 'win32' ? 'frankenphp.exe' : 'frankenphp';

if (!source) {
    process.stderr.write('npm run prepare:runtime -- /absolute/path/to/frankenphp-or-runtime-directory\n');
    process.exitCode = 2;
} else {
    const isDirectory = (await stat(source)).isDirectory();
    await access(isDirectory ? join(source, binary) : source, constants.X_OK);
    const bundle = join(here, 'src-tauri', 'bundle', 'mrasim');
    const runtime = join(bundle, 'runtime');
    await mkdir(runtime, {recursive: true});
    if (isDirectory) await cp(source, runtime, {recursive: true, dereference: true});
    else await cp(source, join(runtime, binary), {dereference: true});
    for (const directory of ['app', 'public', 'database', 'bin']) {
        await cp(join(project, directory), join(bundle, directory), {recursive: true});
    }
    await cp(join(here, 'Caddyfile'), join(bundle, 'Caddyfile'));
    process.stdout.write('Desktop runtime and shared application prepared.\n');
}
