import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Static evidence only. This inventory does not certify functional UI or database tests.
const repository = path.resolve(import.meta.dirname, '..');
const reference = process.argv[2] && path.resolve(process.argv[2]);
const destination = path.resolve(process.argv[3] || path.join(repository, 'reports/ui-inventory.json'));
function walk(root, prefix = '') {
  return fs.readdirSync(path.join(root, prefix), {withFileTypes:true}).flatMap(entry => {
    const relative = path.join(prefix, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic link requires review: ${relative}`);
    return entry.isDirectory() ? walk(root, relative) : [relative.replaceAll(path.sep, '/')];
  }).sort();
}
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function inventory(root) {
  return walk(root).map(file => {
    const bytes = fs.readFileSync(path.join(root,file));
    return {file, bytes:bytes.length, sha256:digest(bytes)};
  });
}
const target = inventory(path.join(repository,'src'));
const source = reference ? inventory(reference) : [];
const targetByPath = new Map(target.map(file => [file.file, file]));
const comparison = source.map(file => ({
  ...file,
  counterpart: targetByPath.has(file.file) ? file.file : null,
  comparison: !targetByPath.has(file.file) ? 'reference-only' :
    targetByPath.get(file.file).sha256 === file.sha256 ? 'identical' : 'different',
}));
const phpFiles = target.filter(file => /^app\/.*\.php$/.test(file.file));
const backend = phpFiles.map(file => fs.readFileSync(path.join(repository,'src',file.file),'utf8')).join('\n');
const literalActions = new Set([...backend.matchAll(/['"]([a-zA-Z]+\.[a-zA-Z][a-zA-Z0-9_-]*)['"]/g)].map(match => match[1]));
const authSource = fs.readFileSync(path.join(repository,'src/app/Auth.php'),'utf8');
const authDispatcher = authSource.slice(authSource.indexOf('function authAction('));
for (const match of authDispatcher.matchAll(/['"]([a-zA-Z][a-zA-Z0-9_-]*)['"]\s*(?:,\s*['"][a-zA-Z][a-zA-Z0-9_-]*['"]\s*)*=>/g)) {
  for (const name of match[0].matchAll(/['"]([^'"]+)['"]/g)) literalActions.add('auth.'+name[1]);
}
const frontendCalls = [];
for (const file of target.filter(file => /^public\/js\/.*\.js$/.test(file.file))) {
  const content = fs.readFileSync(path.join(repository,'src',file.file),'utf8');
  for (const match of content.matchAll(/\bact\(\s*['"]([^'"]+)['"]/g)) {
    frontendCalls.push({file:file.file, action:match[1],
      line:content.slice(0,match.index).split('\n').length,
      backendLiteralFound:literalActions.has(match[1])});
  }
}
const sql = target.filter(file => /database\/.*\.sql$/.test(file.file));
const tables = [...new Set(sql.flatMap(file => [...fs.readFileSync(path.join(repository,'src',file.file),'utf8')
  .matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?([a-z_]+)/gi)].map(match => match[1])))].sort();
const report = {kind:'static-source-inventory',functionalCertification:false,
  generatedAt:new Date().toISOString(),targetFiles:target.length,referenceFiles:source.length,
  target,comparison,frontendCalls,tables,
  unresolvedLiteralCalls:frontendCalls.filter(call => !call.backendLiteralFound),
  caveats:['A literal match does not prove execution, authorization, or accounting correctness.',
    'Reference-only local.js and server.js must not be copied to the MySQL application.',
    'Dynamic action names require manual review and integration tests.']};
fs.mkdirSync(path.dirname(destination),{recursive:true});
fs.writeFileSync(destination,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({report:destination,targetFiles:target.length,referenceFiles:source.length,
  identical:comparison.filter(file=>file.comparison==='identical').length,
  changed:comparison.filter(file=>file.comparison==='different').length,
  referenceOnly:comparison.filter(file=>file.comparison==='reference-only').length,
  tables:tables.length,unresolvedLiteralCalls:report.unresolvedLiteralCalls},null,2));
